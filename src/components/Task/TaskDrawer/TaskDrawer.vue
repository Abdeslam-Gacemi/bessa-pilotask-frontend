<script setup lang="ts">
import { whileTaskBusy } from "@/composables/useTaskBusy";
import { statusName } from "@/domain/statusName";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import {
  Archive01Icon,
  ArrowRight02Icon,
  BadgePercentIcon,
  Calendar03Icon,
  Copy01Icon,
  Flag02Icon,
  MoreHorizontalIcon,
  PencilEdit02Icon,
  Tag01Icon,
  UserMultipleIcon,
  Clock01Icon,
  DashboardSquare01Icon,
  ViewIcon,
} from "@hugeicons/core-free-icons";
import PtAvatar from "@/components/ui/PtAvatar.vue";
import PtUserPicker from "@/components/ui/PtUserPicker.vue";
import PtIcon from "@/components/ui/PtIcon.vue";
import PtIconButton from "@/components/ui/PtIconButton.vue";
import PtMenuItem from "@/components/ui/PtMenuItem.vue";
import PtPopover from "@/components/ui/PtPopover.vue";
import PtSegmented from "@/components/ui/PtSegmented.vue";
import PtSheet from "@/components/ui/PtSheet.vue";
import PtSkeleton from "@/components/ui/PtSkeleton.vue";
import ActivityFeed from "@/components/Activity/ActivityFeed/ActivityFeed.vue";
import CommentThread from "./CommentThread.vue";
import TaskActions from "./TaskActions.vue";
import PriorityChip from "../PriorityChip.vue";
import TaskProgress from "../TaskProgress.vue";
import TaskFormSheet from "../TaskFormSheet.vue";
import MoveCopySheet from "@/components/MoveCopy/MoveCopySheet.vue";
import { tasksApi } from "@/api/endpoints";
import { useApiError } from "@/composables/useApiError";
import { useConfirm } from "@/composables/useConfirm";
import { useDates } from "@/composables/useDates";
import { useRequest } from "@/composables/useRequest";
import { useToast } from "@/composables/useToast";
import { useLiveSync } from "@/services/liveSync";
import { taskAccent } from "@/domain/tasks";
import { labelChipStyle } from "@/domain/labels";
import { useSessionStore } from "@/stores/session";
import type { Board, Changes, Task, User } from "@/types/models";

/** Task details: fields, status, comments and history. Opening it is logged as a view. */
const props = defineProps<{ taskId: number | null; initialTab?: "comments" | "actions" | "activity" | null }>();
const open = defineModel<boolean>({ required: true });
const emit = defineEmits<{ updated: [task: Task]; deleted: [id: number] }>();

// Overflow actions (edit / move / copy / archive) live in a kebab menu to keep the header roomy.
const menu = ref(false);
// Move / copy this task to another table.
const moveCopySheet = ref(false);
const moveCopyMode = ref<"move" | "copy">("move");
function openMoveCopy(mode: "move" | "copy"): void {
  moveCopyMode.value = mode;
  moveCopySheet.value = true;
  menu.value = false;
}
function onMoveCopy(result: Task | Board): void {
  emit("updated", result as Task);
  // A moved task has left this board; close the drawer.
  if (moveCopyMode.value === "move") open.value = false;
}

const { t } = useI18n();
const { fmt, dueLabel } = useDates();
const { confirmAction } = useConfirm();
const toast = useToast();
const session = useSessionStore();
const errors = useApiError();

const request = useRequest();
const task = ref<Task | null>(null);
const tab = ref<"comments" | "actions" | "activity">("comments");
const actionsCount = ref(0);
const editing = ref(false);
const commentThread = ref<InstanceType<typeof CommentThread> | null>(null);
const activityFeed = ref<InstanceType<typeof ActivityFeed> | null>(null);
const activityLoader = computed(() => {
  const id = task.value?.id;
  return (params: object, signal?: AbortSignal) => tasksApi.activity(id ?? 0, params, { signal });
});

// ─── Live sync: auto-apply changes, but never overwrite an open edit ──────────
// A change that lands while the edit form is open is buffered and offered as a
// "refresh" banner instead, so the person's in-progress input is not clobbered.
const pendingTask = ref<Task | null>(null);

function onLiveChanges(changes: Changes): void {
  const id = props.taskId;
  if (!open.value || !id) return;

  if (changes.removed?.tasks?.includes(id)) {
    emit("deleted", id);
    open.value = false;
    return;
  }

  const fresh = changes.tasks?.find((t) => t.id === id);
  if (fresh) {
    if (editing.value) pendingTask.value = fresh;
    else task.value = merge(fresh);
  }
  if (changes.comments?.length) commentThread.value?.applyComments(changes.comments);
  if (changes.removed?.comments?.length) commentThread.value?.removeComments(changes.removed.comments);
  // A non-null activity list means the task's history moved: reload the feed if it's showing.
  if (changes.activities !== null && changes.activities !== undefined && tab.value === "activity") activityFeed.value?.reload();
}

/** Apply the buffered update after the person chooses to refresh. */
function applyPending(): void {
  if (!pendingTask.value) return;
  task.value = merge(pendingTask.value);
  emit("updated", task.value);
  pendingTask.value = null;
}

const live = useLiveSync(onLiveChanges);

watch(
  () => [open.value, props.taskId] as const,
  async ([isOpen, id]) => {
    if (!isOpen || !id) {
      live.release();
      return;
    }
    task.value = null;
    pendingTask.value = null;
    tab.value = props.initialTab ?? "comments";
    actionsCount.value = 0;
    try {
      const result = await request.run((signal) => tasksApi.get(id, { signal }));
      if (result) task.value = result;
      live.setOpen("task", id); // scope the live poller to this task while it is open
    } catch (error) {
      errors.report(error);
      open.value = false;
    }
  },
  { immediate: true },
);

/**
 * Applies a fresh copy of the task from the API. Card-shaped responses (move,
 * list) carry the table without its statuses: keep the ones we already have,
 * or the status menu and pill would vanish.
 */
function merge(next: Task): Task {
  const current = task.value;
  const statuses = next.board?.statuses ?? current?.board?.statuses;
  return {
    ...current,
    ...next,
    status: next.status ?? current?.status,
    board: next.board || current?.board ? ({ ...current?.board, ...next.board, statuses } as Task["board"]) : undefined,
  } as Task;
}

async function changeStatus(event: Event): Promise<void> {
  if (!task.value) return;
  const statusId = Number((event.target as HTMLSelectElement).value);
  try {
    const id = task.value.id;
    const moved = await whileTaskBusy(id, () => tasksApi.move(id, statusId));
    task.value = merge(moved);
    emit("updated", task.value);
    toast.success(t("tasks.moved", { status: statusName(moved.status) }));
  } catch (error) {
    errors.report(error);
  }
}

function onSaved(saved: Task): void {
  task.value = merge(saved);
  pendingTask.value = null; // the person's own save supersedes any buffered live update
  emit("updated", task.value);
  toast.success(t("common.saved"));
}

/**
 * Progress is the assignee's own report, like moving the card: editors and
 * anyone who may move the task set it. The assignee check covers an API that
 * leaves `can.move` out.
 */
const canReportProgress = computed(() => {
  const t = task.value;
  if (!t) return false;
  const me = session.user?.id;
  return !!(t.can?.update || t.can?.move || (me != null && t.assignees?.some((u) => Number(u.id) === Number(me))));
});

function onProgress(next: Task): void {
  task.value = merge(next);
  emit("updated", task.value);
}

// Observers: read-only access to this one task, for anyone. Saved as soon as it changes.
const savingObservers = ref(false);
const observers = computed<User[]>({
  get: () => task.value?.observers ?? [],
  set: (next) => void saveObservers(next),
});

async function saveObservers(next: User[]): Promise<void> {
  const current = task.value;
  if (!current) return;
  const before = current.observers ?? [];
  current.observers = next;
  savingObservers.value = true;
  try {
    current.observers = await tasksApi.setObservers(current.id, next.map((u) => u.id));
    toast.success(t("tasks.observersSaved"));
  } catch (error) {
    current.observers = before;
    errors.report(error);
  } finally {
    savingObservers.value = false;
  }
}

/** Archiving (or restoring) keeps the task — its history, comments and authors — instead of deleting it. */
async function archive(): Promise<void> {
  if (!task.value) return;
  const current = task.value;
  const archived = !!current.archived_at;
  const ok = await confirmAction(archived ? "unarchive" : "archive", "task", current.title, () =>
    tasksApi.update(current.id, { archived: !archived }),
  );
  if (!ok) return;
  // Either way the task leaves the list it was shown in (the live board, or the archived list).
  emit("deleted", current.id);
  toast.success(t(archived ? "tasks.unarchived" : "tasks.archived"));
  open.value = false;
}
</script>

<template>
  <PtSheet v-model="open" side="end" width="40rem">
    <template #header>
      <div class="flex min-w-0 flex-1 items-center gap-2">
        <span v-if="task" class="size-3 shrink-0 rounded-full" :style="{ background: taskAccent(task) }" />
        <div class="min-w-0">
          <p v-if="task?.board?.project?.name" class="truncate text-[11px] font-semibold leading-tight text-subtle">{{ task.board.project.name }}</p>
          <p class="truncate text-sm font-semibold leading-tight text-muted">{{ task?.board?.name }}</p>
        </div>
      </div>
      <PtPopover v-if="task && (task.can?.update || task.can?.delete)" v-model="menu" align="end" width="14rem">
        <template #trigger="{ toggle }">
          <PtIconButton :icon="MoreHorizontalIcon" :label="$t('common.more')" variant="surface" @click="toggle" />
        </template>
        <PtMenuItem v-if="task.can?.update" :icon="PencilEdit02Icon" @click="(editing = true), (menu = false)">{{ $t("common.edit") }}</PtMenuItem>
        <PtMenuItem v-if="task.can?.update" :icon="Copy01Icon" @click="openMoveCopy('copy')">{{ $t("moveCopy.copyTask") }}</PtMenuItem>
        <PtMenuItem v-if="task.can?.update" :icon="ArrowRight02Icon" @click="openMoveCopy('move')">{{ $t("moveCopy.moveTask") }}</PtMenuItem>
        <PtMenuItem v-if="task.can?.delete" :icon="Archive01Icon" :danger="!task.archived_at" @click="(archive()), (menu = false)">
          {{ task.archived_at ? $t("common.unarchive") : $t("common.archive") }}
        </PtMenuItem>
      </PtPopover>
    </template>

    <div v-if="!task" class="flex flex-col gap-4 py-4">
      <PtSkeleton class="h-8 w-3/4" />
      <PtSkeleton class="h-24" />
      <PtSkeleton class="h-40" />
    </div>

    <article v-else class="flex flex-col gap-6 pb-4">
      <button
        v-if="pendingTask"
        type="button"
        class="flex items-center gap-2 rounded-(--radius-card) bg-primary-soft px-4 py-2.5 text-start text-sm font-semibold text-primary transition hover:brightness-95"
        @click="applyPending"
      >
        <PtIcon :icon="Clock01Icon" :size="18" class="shrink-0" />
        <span class="flex-1">{{ $t("sync.updateAvailable") }}</span>
        <span class="shrink-0 underline">{{ $t("sync.refresh") }}</span>
      </button>

      <h1 class="text-2xl leading-tight font-bold break-words">{{ task.title }}</h1>

      <div v-if="task.archived_at" class="flex items-center gap-2 rounded-(--radius-card) bg-warning-soft p-3 text-sm font-semibold text-warning">
        <PtIcon :icon="Archive01Icon" :size="18" />{{ $t("tasks.archivedBanner") }}
      </div>

      <div v-if="task.is_observer" class="flex flex-wrap items-center gap-3 rounded-(--radius-card) bg-primary-soft p-3.5">
        <PtIcon :icon="ViewIcon" :size="20" class="shrink-0 text-primary" />
        <div class="min-w-0 flex-1">
          <p class="text-sm font-semibold text-primary">{{ $t("tasks.sharedBanner") }}</p>
          <p class="mt-0.5 text-xs text-muted">{{ $t("tasks.sharedBannerHint") }}</p>
        </div>
      </div>

      <dl class="grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-3.5 text-sm">
        <dt class="flex items-center gap-2 text-muted"><PtIcon :icon="DashboardSquare01Icon" :size="17" />{{ $t("tasks.status") }}</dt>
        <dd>
          <select
            class="rounded-full border-0 px-3 py-1.5 text-xs font-bold outline-none"
            :style="{ background: `color-mix(in oklab, ${task.status?.color} 16%, transparent)`, color: task.status?.color }"
            :value="task.status_id"
            :disabled="!task.can?.move"
            @change="changeStatus"
          >
            <option v-for="status in task.board?.statuses" :key="status.id" :value="status.id">{{ statusName(status) }}</option>
          </select>
        </dd>

        <dt class="flex items-center gap-2 text-muted"><PtIcon :icon="Flag02Icon" :size="17" />{{ $t("priority.label") }}</dt>
        <dd><PriorityChip :priority="task.priority" /></dd>

        <dt class="flex items-center gap-2 self-start pt-1 text-muted"><PtIcon :icon="BadgePercentIcon" :size="17" />{{ $t("tasks.progress") }}</dt>
        <dd><TaskProgress :task="task" :editable="canReportProgress" @updated="onProgress" /></dd>

        <dt class="flex items-center gap-2 text-muted"><PtIcon :icon="Clock01Icon" :size="17" />{{ $t("tasks.start") }}</dt>
        <dd class="font-semibold">{{ task.start_at ? fmt.dateTime(task.start_at) : "—" }}</dd>

        <dt class="flex items-center gap-2 text-muted"><PtIcon :icon="Calendar03Icon" :size="17" />{{ $t("tasks.due") }}</dt>
        <dd class="font-semibold" :class="task.is_overdue && 'text-danger'">
          {{ task.due_at ? fmt.dateTime(task.due_at) : $t("tasks.noDue") }}
          <span v-if="task.is_overdue" class="ms-1 rounded-full bg-danger-soft px-2 py-0.5 text-[11px]">{{ $t("tasks.overdue") }}</span>
          <span v-else-if="task.due_at && !task.completed_at" class="ms-1 text-xs font-normal text-muted">· {{ dueLabel(task.due_at) }}</span>
        </dd>

        <dt class="flex items-center gap-2 self-start pt-1 text-muted"><PtIcon :icon="UserMultipleIcon" :size="17" />{{ $t("tasks.assignees") }}</dt>
        <dd class="flex flex-wrap gap-2">
          <span v-for="user in task.assignees" :key="user.id" class="pt-chip ps-1" :class="user.deleted && 'opacity-60'">
            <PtAvatar :name="user.name" :src="user.avatar_url" :size="22" />{{ user.name }}
            <span v-if="user.deleted" class="text-xs font-normal text-muted">· {{ $t("common.deletedUser") }}</span>
          </span>
          <span v-if="!task.assignees?.length" class="text-muted">{{ $t("tasks.unassigned") }}</span>
        </dd>

        <template v-if="task.can?.observers || task.observers?.length">
          <dt class="flex items-center gap-2 self-start pt-1.5 text-muted"><PtIcon :icon="ViewIcon" :size="17" />{{ $t("tasks.observers") }}</dt>
          <dd :aria-busy="savingObservers">
            <template v-if="task.can?.observers">
              <PtUserPicker v-model="observers" everyone />
              <p class="mt-1.5 text-xs text-muted">{{ $t("tasks.observersHint") }}</p>
            </template>
            <div v-else class="flex flex-wrap gap-2">
              <span v-for="user in task.observers" :key="user.id" class="pt-chip ps-1">
                <PtAvatar :name="user.name" :src="user.avatar_url" :size="22" />{{ user.name }}
              </span>
            </div>
          </dd>
        </template>

        <template v-if="task.labels?.length">
          <dt class="flex items-center gap-2 text-muted"><PtIcon :icon="Tag01Icon" :size="17" />{{ $t("tasks.labels") }}</dt>
          <dd class="flex flex-wrap gap-1.5">
            <span
              v-for="label in task.labels"
              :key="label.id"
              class="rounded-full px-2.5 py-1 text-xs font-semibold"
              :style="labelChipStyle(label)"
            >
              {{ label.name }}
            </span>
          </dd>
        </template>
      </dl>

      <section v-if="task.description" class="rounded-(--radius-card) bg-surface-2 p-4">
        <h2 class="pt-label mb-1">{{ $t("tasks.description") }}</h2>
        <!-- Sanitised server-side (HTMLPurifier) before storage. -->
        <div v-media class="pt-prose" v-html="task.description" />
      </section>

      <p class="text-xs text-subtle">
        {{ $t("tasks.createdBy", { name: task.creator?.name ?? "—" }) }}<span v-if="task.creator?.deleted"> · {{ $t("common.deletedUser") }}</span> · {{ fmt.dateTime(task.created_at) }}
      </p>

      <section>
        <PtSegmented
          v-model="tab"
          size="sm"
          class="mb-4"
          :options="[
            { value: 'comments', label: `${$t('tasks.comments')}${task.comments_count ? ` · ${task.comments_count}` : ''}` },
            { value: 'actions', label: `${$t('actions.tab')}${actionsCount ? ` · ${actionsCount}` : ''}` },
            { value: 'activity', label: $t('tasks.activity') },
          ]"
        />
        <CommentThread v-if="tab === 'comments'" :key="task.id" ref="commentThread" :task="task" @changed="(n) => task && (task.comments_count = n)" />
        <TaskActions v-else-if="tab === 'actions'" :task="task" @count="(n) => (actionsCount = n)" />
        <ActivityFeed v-else ref="activityFeed" :loader="activityLoader" context="task" />
      </section>
    </article>

    <TaskFormSheet v-if="task" v-model="editing" :task="task" :board="task.board ?? null" @saved="onSaved" />
    <MoveCopySheet v-if="task" v-model="moveCopySheet" kind="task" :mode="moveCopyMode" :id="task.id" :name="task.title" @done="onMoveCopy" />
  </PtSheet>
</template>
