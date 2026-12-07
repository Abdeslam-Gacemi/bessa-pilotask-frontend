import { onScopeDispose, ref } from "vue";
import { createEventHook, useIntervalFn } from "@vueuse/core";
import { Capacitor } from "@capacitor/core";
import { changesApi } from "@/api/endpoints";
import { useProjectsStore } from "@/stores/projects";
import type { Changes, OpenType } from "@/types/models";

/**
 * Live data sync. One poller for the whole app: it asks `/changes` what has
 * moved since the last call for the screen that is currently open, applies
 * project (sidebar) changes itself, and hands the rest to whichever view
 * subscribed. The timestamp it sends back is always the server's own clock
 * (`meta.server_time`), never the phone's, so clock skew can't drop changes.
 *
 * Odoo replays the last ~2 s before the timestamp, so a row can arrive twice:
 * every consumer merges by id, which makes that harmless.
 */

const FOREGROUND_MS = 10_000;
const BACKGROUND_MS = 45_000;

type OpenRef = { type: OpenType; id: number };

// Screens register their open target with a stable key; the most specific one
// wins (task over board over project) so the drawer-over-board case is scoped
// to the task while it is open, then falls back to the board when it closes.
const PRIORITY: Record<OpenType, number> = { project: 1, board: 2, task: 3 };
const openStack = new Map<symbol, OpenRef>();

const current = ref<OpenRef | null>(null);
const intervalMs = ref(FOREGROUND_MS);
const changed = createEventHook<Changes>();

let lastCall: string | null = null;
let inFlight = false;

function recomputeCurrent(): void {
  let top: OpenRef | null = null;
  for (const entry of openStack.values()) {
    if (!top || PRIORITY[entry.type] >= PRIORITY[top.type]) top = entry;
  }
  const changedTarget = top?.type !== current.value?.type || top?.id !== current.value?.id;
  current.value = top;
  if (top && changedTarget) void poll(); // poll the new screen at once
}

function applyProjects(changes: Changes): void {
  const projects = useProjectsStore();
  changes.projects?.forEach((project) => projects.upsert(project));
  changes.removed?.projects?.forEach((id) => projects.remove(id));
}

async function poll(): Promise<void> {
  if (!current.value || inFlight) return;
  inFlight = true;
  // The endpoint requires a timestamp even on the first call; seed it with the
  // phone's clock just this once (the screen already holds fresh data, so we
  // only want what moves after now). Every later call echoes the server clock.
  const since = lastCall ?? new Date().toISOString();
  try {
    const { changes, serverTime } = await changesApi.poll({
      open_type: current.value.type,
      open_id: current.value.id,
      last_call_timestamp: since,
    });
    lastCall = serverTime ?? since;
    applyProjects(changes);
    changed.trigger(changes);
  } catch {
    // Network blips are expected on mobile; the next tick retries.
  } finally {
    inFlight = false;
  }
}

const poller = useIntervalFn(() => void poll(), intervalMs, { immediate: false });

/** Switch cadence and poll immediately when the app returns to the foreground. */
function setActive(active: boolean): void {
  intervalMs.value = active ? FOREGROUND_MS : BACKGROUND_MS;
  if (active) void poll();
}

let lifecycleBound = false;
function bindLifecycle(): void {
  if (lifecycleBound) return;
  lifecycleBound = true;
  if (Capacitor.isNativePlatform()) {
    void import("@capacitor/app").then(({ App }) => App.addListener("appStateChange", ({ isActive }) => setActive(isActive)));
  } else if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => setActive(document.visibilityState === "visible"));
  }
}

/** Begin polling (call once the person is signed in). */
export function startLiveSync(): void {
  bindLifecycle();
  poller.resume();
  void poll();
}

/** Stop and forget everything (sign-out). */
export function stopLiveSync(): void {
  poller.pause();
  openStack.clear();
  current.value = null;
  lastCall = null;
}

/**
 * Subscribe a screen to live changes and declare what it has open. The open
 * target and the subscription are released automatically when the component
 * unmounts. Call `setOpen` whenever the screen's id changes.
 */
export function useLiveSync(onChanges: (changes: Changes) => void): {
  setOpen: (type: OpenType, id: number) => void;
  release: () => void;
} {
  const key = Symbol("liveSync");
  const handle = changed.on(onChanges);

  function setOpen(type: OpenType, id: number): void {
    openStack.set(key, { type, id });
    recomputeCurrent();
  }
  function release(): void {
    if (openStack.delete(key)) recomputeCurrent();
  }

  onScopeDispose(() => {
    handle.off();
    release();
  });

  return { setOpen, release };
}
