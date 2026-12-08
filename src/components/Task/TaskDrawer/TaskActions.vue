<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import {
  Add01Icon,
  Call02Icon,
  Cancel01Icon,
  CheckmarkSquare03Icon,
  Delete02Icon,
  Loading03Icon,
  Mail01Icon,
  PencilEdit02Icon,
  Tick02Icon,
  UserMultipleIcon,
} from "@hugeicons/core-free-icons";
import PtButton from "@/components/ui/PtButton.vue";
import PtIcon from "@/components/ui/PtIcon.vue";
import PtIconButton from "@/components/ui/PtIconButton.vue";
import PtSkeleton from "@/components/ui/PtSkeleton.vue";
import { actionTypesApi, actionsApi } from "@/api/endpoints";
import { ApiError } from "@/api/client";
import { useApiError } from "@/composables/useApiError";
import { useConfirm } from "@/composables/useConfirm";
import { useDates } from "@/composables/useDates";
import { useToast } from "@/composables/useToast";
import { haptics } from "@/services/haptics";
import { useSessionStore } from "@/stores/session";
import type { ManipulateType } from "dayjs";
import type { Icon } from "@/plugins/icons";
import type { ActionType, Task, TaskAction, TaskActionInput } from "@/types/models";

/**
 * A task's scheduled "actions" (Odoo `mail.activity`): personal reminders an
 * assignee gives themselves — a call to make, an e-mail to send, a to-do —
 * each with a type and a due day. The person is reminded on the day. Shows
 * only the signed-in person's own actions, grouped Overdue / Today / Planned.
 */
const props = defineProps<{ task: Task }>();
const emit = defineEmits<{ count: [n: number] }>();

const { t } = useI18n();
const { dayjs } = useDates();
const { confirm } = useConfirm();
const toast = useToast();
const errors = useApiError();
const session = useSessionStore();

const types = ref<ActionType[]>([]);
const actions = ref<TaskAction[]>([]);
const loading = ref(true);
const busyId = ref<number | null>(null);
// Odoo deletes an activity when it is marked done, so it won't come back on a
// reload. We keep it on screen for the rest of the session — ticked and tagged
// "Done" — rather than making it vanish under the person.
const doneIds = ref(new Set<number>());
const isDone = (action: TaskAction) => doneIds.value.has(action.id);

/* ---------- loading ---------- */

// Activity types rarely change within a session: fetch once and share.
let typesPromise: Promise<ActionType[]> | null = null;
const loadTypes = () => (typesPromise ??= actionTypesApi.list());

onMounted(async () => {
  try {
    const [typeList, list] = await Promise.all([loadTypes(), actionsApi.list(props.task.id)]);
    types.value = typeList;
    actions.value = list;
    emitCount();
  } catch (error) {
    errors.report(error);
  } finally {
    loading.value = false;
  }
});

/* ---------- only my actions, grouped by urgency ---------- */

const mine = computed(() => actions.value.filter((a) => a.user_id === session.user?.id));

// Only a task's assignees (and admins / super-admins) may schedule actions on it.
const canCreate = computed(
  () => session.canManage || (props.task.assignees ?? []).some((u) => u.id === session.user?.id),
);

const groups = computed(() => {
  const order: TaskAction["state"][] = ["overdue", "today", "planned"];
  return order
    .map((state) => ({
      state,
      items: mine.value
        .filter((a) => a.state === state)
        // Pending first, done sink to the bottom of their group, then by due date.
        .sort((a, b) => Number(isDone(a)) - Number(isDone(b)) || (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999")),
    }))
    .filter((group) => group.items.length);
});

// The tab badge counts what is still pending, not the ones just completed.
const emitCount = () => emit("count", mine.value.filter((a) => !isDone(a)).length);

/* ---------- type presentation ---------- */

/** Map an Odoo activity type to a local icon via its category / fa-icon hint. */
function typeIcon(type?: ActionType): Icon {
  const hint = `${type?.category ?? ""} ${type?.icon ?? ""}`.toLowerCase();
  if (/phone|call/.test(hint)) return Call02Icon;
  if (/mail|envelope|email/.test(hint)) return Mail01Icon;
  if (/meeting|calendar|users/.test(hint)) return UserMultipleIcon;
  return CheckmarkSquare03Icon;
}

const STATE = {
  overdue: { dot: "bg-danger", chip: "bg-danger-soft text-danger", ring: "border-danger/40" },
  today: { dot: "bg-warning", chip: "bg-warning-soft text-warning", ring: "border-warning/50" },
  planned: { dot: "bg-primary", chip: "bg-primary-soft text-primary", ring: "border-line" },
} as const;

/** Due-date wording for a chip: Today / Tomorrow / a date. */
function dueText(action: TaskAction): string {
  if (!action.due_on) return t("actions.noDue");
  const due = dayjs(action.due_on);
  if (due.isSame(dayjs(), "day")) return t("dates.dueToday");
  if (due.isSame(dayjs().add(1, "day"), "day")) return t("dates.dueTomorrow");
  return due.format(due.isSame(dayjs(), "year") ? "D MMM" : "D MMM YYYY");
}

const hasNote = (html: string | null | undefined) => !!html && html.replace(/<[^>]*>|&nbsp;/g, "").trim() !== "";

/* ---------- composer (shared by add + edit) ---------- */

const composerOpen = ref(false);
const editingId = ref<number | null>(null);
const saving = ref(false);
const summaryTouched = ref(false);
const form = ref({ type_id: null as number | null, summary: "", due_on: "" as string, note: "", phone: "", email: "" });
/** Field-level messages, from client validation or a 422 from the server. */
const fieldErrors = ref<{ phone?: string; email?: string }>({});

const selectedType = computed(() => types.value.find((type) => type.id === form.value.type_id));

/**
 * Which contact fields a type collects. Prefer the explicit `fields`, fall
 * back to `kind`, and as a last resort read the name / icon — so a "Call" or
 * "E-mail" type still shows its field even if the API omits `fields`/`kind`.
 */
function contactFields(type?: ActionType): string[] {
  if (!type) return [];
  const raw = type.fields as unknown;
  const explicit = Array.isArray(raw) ? raw.map(String) : typeof raw === "string" ? raw.split(/[,\s]+/).filter(Boolean) : [];
  if (explicit.length) return explicit;
  if (type.kind === "phone") return ["phone"];
  if (type.kind === "email") return ["email"];
  const hint = `${type.category ?? ""} ${type.name ?? ""} ${type.icon ?? ""}`.toLowerCase();
  const out: string[] = [];
  if (/phone|call|appel|téléph|telef|fa-phone/.test(hint)) out.push("phone");
  if (/mail|email|courriel|fa-envelope/.test(hint)) out.push("email");
  return out;
}

const needsPhone = computed(() => contactFields(selectedType.value).includes("phone"));
const needsEmail = computed(() => contactFields(selectedType.value).includes("email"));

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** A plausible phone: a leading +/digit then 6–14 more digits, spaces and separators allowed. */
const PHONE_RE = /^\+?[\d][\d\s().-]{5,}$/;

/** Keep only phone-legal characters as the person types (no letters). */
function onPhoneInput(event: Event): void {
  const el = event.target as HTMLInputElement;
  const cleaned = el.value.replace(/[^\d+\s().-]/g, "").replace(/(?!^)\+/g, "");
  if (cleaned !== el.value) {
    const caret = el.selectionStart ?? el.value.length;
    const pos = Math.max(0, caret - (el.value.length - cleaned.length));
    form.value.phone = cleaned;
    el.value = cleaned;
    el.setSelectionRange(pos, pos);
  }
  fieldErrors.value.phone = undefined;
}

/** Local check before hitting the server; the server has the final say (422). */
function validate(): boolean {
  const next: { phone?: string; email?: string } = {};
  if (needsPhone.value && form.value.phone.trim() && !PHONE_RE.test(form.value.phone.trim())) next.phone = t("actions.invalidPhone");
  if (needsEmail.value && form.value.email.trim() && !EMAIL_RE.test(form.value.email.trim())) next.email = t("actions.invalidEmail");
  fieldErrors.value = next;
  return !next.phone && !next.email;
}

const canSave = computed(() => !saving.value && !!form.value.type_id && form.value.summary.trim().length > 0);

/** Default due date from a type's configured delay (e.g. "3 days"). */
function delayDue(type: ActionType): string {
  const unit = (type.delay_unit ?? "days") as ManipulateType;
  return dayjs().add(type.delay_count ?? 0, unit).format("YYYY-MM-DD");
}

function pickType(type: ActionType): void {
  form.value.type_id = type.id;
  // In add mode, borrow the type's suggested summary and lead time — like Odoo.
  if (editingId.value === null) {
    if (!summaryTouched.value) form.value.summary = type.summary || "";
    if (!form.value.due_on) form.value.due_on = delayDue(type);
  }
  haptics.tap();
}

function openAdd(): void {
  editingId.value = null;
  summaryTouched.value = false;
  fieldErrors.value = {};
  const first = types.value[0];
  form.value = {
    type_id: first?.id ?? null,
    summary: first?.summary ?? "",
    due_on: first ? delayDue(first) : dayjs().format("YYYY-MM-DD"),
    note: "",
    phone: "",
    email: "",
  };
  composerOpen.value = true;
}

function openEdit(action: TaskAction): void {
  editingId.value = action.id;
  summaryTouched.value = true;
  fieldErrors.value = {};
  form.value = {
    type_id: action.type_id ?? action.type?.id ?? null,
    summary: action.summary ?? "",
    due_on: action.due_on ?? "",
    note: hasNote(action.note) ? stripTags(action.note!) : "",
    phone: action.phone ?? "",
    email: action.email ?? "",
  };
  composerOpen.value = true;
}

function closeComposer(): void {
  composerOpen.value = false;
  editingId.value = null;
  fieldErrors.value = {};
}

/** Quick due-date chips in the composer. */
function setDue(preset: "today" | "tomorrow" | "week" | null): void {
  form.value.due_on = !preset
    ? ""
    : dayjs()
        .add(preset === "tomorrow" ? 1 : preset === "week" ? 7 : 0, "day")
        .format("YYYY-MM-DD");
}

const stripTags = (html: string) => html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();

async function submit(): Promise<void> {
  if (!canSave.value || !form.value.type_id || !validate()) return;
  saving.value = true;
  // Send a contact field only when the type uses it and it was filled; an empty
  // one lets the server propose a value from the task's contact.
  const payload: TaskActionInput = {
    type_id: form.value.type_id,
    summary: form.value.summary.trim(),
    note: form.value.note.trim() || null,
    due_on: form.value.due_on || null,
    ...(needsPhone.value && form.value.phone.trim() ? { phone: form.value.phone.trim() } : {}),
    ...(needsEmail.value && form.value.email.trim() ? { email: form.value.email.trim() } : {}),
  };
  try {
    if (editingId.value !== null) {
      const updated = await actionsApi.update(editingId.value, payload);
      actions.value = actions.value.map((a) => (a.id === updated.id ? updated : a));
    } else {
      const created = await actionsApi.create(props.task.id, payload);
      actions.value.unshift(created);
      emitCount();
    }
    haptics.success();
    closeComposer();
  } catch (error) {
    // Surface field-level validation (phone/email) inline; report the rest.
    if (error instanceof ApiError && error.status === 422 && (error.fields.phone || error.fields.email)) {
      fieldErrors.value = { phone: error.fields.phone?.[0], email: error.fields.email?.[0] };
      haptics.warning();
    } else {
      errors.report(error);
    }
  } finally {
    saving.value = false;
  }
}

/* ---------- row actions ---------- */

async function markDone(action: TaskAction): Promise<void> {
  if (busyId.value || isDone(action)) return;
  busyId.value = action.id;
  try {
    await actionsApi.done(action.id);
    doneIds.value.add(action.id); // keep it listed as done rather than removing it
    emitCount();
    haptics.success();
    toast.success(t("actions.markedDone"));
  } catch (error) {
    errors.report(error);
  } finally {
    busyId.value = null;
  }
}

/**
 * Put a done action back to to-do. Odoo has no "reopen" — a done activity is
 * deleted — so we re-create it from the kept copy (it comes back with a new id).
 */
async function undo(action: TaskAction): Promise<void> {
  if (busyId.value) return;
  const typeId = action.type_id ?? action.type?.id;
  if (!typeId) return;
  busyId.value = action.id;
  try {
    const recreated = await actionsApi.create(props.task.id, {
      type_id: typeId,
      summary: action.summary ?? undefined,
      note: action.note ?? null,
      due_on: action.due_on ?? null,
      ...(action.phone ? { phone: action.phone } : {}),
      ...(action.email ? { email: action.email } : {}),
    });
    doneIds.value.delete(action.id);
    actions.value = actions.value.map((a) => (a.id === action.id ? recreated : a));
    emitCount();
    haptics.tap();
    toast.success(t("actions.restored"));
  } catch (error) {
    errors.report(error);
  } finally {
    busyId.value = null;
  }
}

async function cancel(action: TaskAction): Promise<void> {
  const ok = await confirm({
    title: t("actions.cancelConfirm.title"),
    message: t("actions.cancelConfirm.message"),
    confirmLabel: t("actions.cancelConfirm.button"),
    danger: true,
    action: "delete",
    run: () => actionsApi.remove(action.id),
  });
  if (!ok) return;
  actions.value = actions.value.filter((a) => a.id !== action.id);
  emitCount();
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <!-- Composer: only assignees / admins may schedule actions -->
    <Transition
      v-if="canCreate"
      mode="out-in"
      enter-active-class="transition duration-150"
      enter-from-class="opacity-0"
      leave-active-class="transition duration-100"
      leave-to-class="opacity-0"
    >
      <form v-if="composerOpen" class="flex flex-col gap-3 rounded-(--radius-card) border border-line bg-surface-2/60 p-3.5" @submit.prevent="submit">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-bold">{{ editingId === null ? $t("actions.schedule") : $t("actions.edit") }}</h3>
          <PtIconButton :icon="Cancel01Icon" :size="18" :label="$t('common.cancel')" @click="closeComposer" />
        </div>

        <!-- type picker: wraps so every type stays visible (no hidden scroll) -->
        <div class="flex flex-col gap-1.5">
          <span class="pt-label">{{ $t("actions.type") }}</span>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="type in types"
              :key="type.id"
              type="button"
              class="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition active:scale-95"
              :class="form.type_id === type.id ? 'bg-primary-soft text-primary ring-primary/30' : 'bg-surface text-muted ring-line hover:bg-surface-2 hover:text-fg'"
              :aria-pressed="form.type_id === type.id"
              @click="pickType(type)"
            >
              <PtIcon :icon="typeIcon(type)" :size="15" />{{ type.name }}
            </button>
          </div>
        </div>

        <input v-model="form.summary" class="pt-field" :placeholder="$t('actions.summaryPlaceholder')" @input="summaryTouched = true" />

        <!-- Contact fields, only for types that use them (call / e-mail) -->
        <div v-if="needsPhone">
          <div class="relative">
            <PtIcon :icon="Call02Icon" :size="16" class="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <input
              v-model="form.phone"
              type="tel"
              inputmode="tel"
              autocomplete="tel"
              dir="ltr"
              class="pt-field ps-10"
              :class="fieldErrors.phone && 'border-danger! ring-danger/15! focus:border-danger!'"
              :placeholder="$t('actions.phonePlaceholder')"
              @input="onPhoneInput"
            />
          </div>
          <p class="mt-1 ps-1 text-xs" :class="fieldErrors.phone ? 'font-semibold text-danger' : 'text-subtle'">
            {{ fieldErrors.phone || $t("actions.phoneHint") }}
          </p>
        </div>

        <div v-if="needsEmail">
          <div class="relative">
            <PtIcon :icon="Mail01Icon" :size="16" class="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <input
              v-model="form.email"
              type="email"
              inputmode="email"
              autocomplete="email"
              class="pt-field ps-10"
              :class="fieldErrors.email && 'border-danger! ring-danger/15! focus:border-danger!'"
              :placeholder="$t('actions.emailPlaceholder')"
              @input="fieldErrors.email = undefined"
            />
          </div>
          <p v-if="fieldErrors.email" class="mt-1 ps-1 text-xs font-semibold text-danger">{{ fieldErrors.email }}</p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <input v-model="form.due_on" type="date" class="pt-field max-w-44" />
          <div class="flex flex-wrap gap-1.5">
            <button type="button" class="pt-chip hover:bg-surface-2 active:scale-95" @click="setDue('today')">{{ $t("dates.dueToday") }}</button>
            <button type="button" class="pt-chip hover:bg-surface-2 active:scale-95" @click="setDue('tomorrow')">{{ $t("dates.dueTomorrow") }}</button>
            <button type="button" class="pt-chip hover:bg-surface-2 active:scale-95" @click="setDue('week')">{{ $t("actions.inAWeek") }}</button>
          </div>
        </div>

        <textarea v-model="form.note" rows="2" class="pt-field resize-none" :placeholder="$t('actions.notePlaceholder')" />

        <div class="flex items-center justify-end gap-2">
          <PtButton size="sm" variant="ghost" @click="closeComposer">{{ $t("common.cancel") }}</PtButton>
          <PtButton size="sm" :icon="editingId === null ? Add01Icon : undefined" :loading="saving" :disabled="!canSave" @click="submit">
            {{ editingId === null ? $t("actions.add") : $t("common.save") }}
          </PtButton>
        </div>
      </form>

      <button
        v-else
        type="button"
        class="flex w-full items-center justify-center gap-2 rounded-(--radius-card) border border-dashed border-line py-3 text-sm font-semibold text-muted transition hover:border-primary hover:bg-primary-soft/40 hover:text-primary active:scale-[0.99]"
        @click="openAdd"
      >
        <PtIcon :icon="Add01Icon" :size="18" />{{ $t("actions.schedule") }}
      </button>
    </Transition>

    <!-- loading -->
    <div v-if="loading" class="flex flex-col gap-2">
      <PtSkeleton class="h-16" />
      <PtSkeleton class="h-16" />
    </div>

    <!-- empty -->
    <div v-else-if="!mine.length && !composerOpen" class="flex flex-col items-center gap-2 py-8 text-center">
      <span class="grid size-12 place-items-center rounded-full bg-surface-2 text-muted"><PtIcon :icon="CheckmarkSquare03Icon" :size="24" /></span>
      <p class="text-sm font-semibold">{{ $t("actions.emptyTitle") }}</p>
      <p class="max-w-64 text-xs text-muted">{{ canCreate ? $t("actions.emptyHint") : $t("actions.emptyReadonly") }}</p>
    </div>

    <!-- grouped list -->
    <section v-for="group in groups" :key="group.state" class="flex flex-col gap-2">
      <h4 class="flex items-center gap-2 text-xs font-bold tracking-wide text-muted uppercase">
        <span class="size-1.5 rounded-full" :class="STATE[group.state].dot" />
        {{ $t(`actions.states.${group.state}`) }}
        <span class="text-subtle">{{ group.items.length }}</span>
      </h4>

      <TransitionGroup
        tag="ul"
        class="flex flex-col gap-2"
        enter-active-class="transition duration-200 ease-out"
        enter-from-class="opacity-0 -translate-y-1"
        leave-active-class="transition duration-200 ease-in absolute w-full"
        leave-to-class="opacity-0 translate-x-3"
        move-class="transition-transform duration-300 ease-out"
      >
        <li
          v-for="action in group.items"
          :key="action.id"
          class="group/row flex items-start gap-3 rounded-2xl p-3 transition"
          :class="isDone(action) ? 'bg-surface-2/50' : 'bg-surface-2 hover:bg-surface-3'"
        >
          <!-- checkbox-style toggle: tick to complete, tick again to put back to to-do -->
          <button
            type="button"
            class="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border-2 transition disabled:cursor-default"
            :class="isDone(action) ? 'border-success bg-success text-white hover:border-success/70 hover:bg-success/80' : `bg-surface hover:border-primary hover:bg-primary-soft disabled:opacity-50 ${STATE[action.state].ring}`"
            :disabled="busyId === action.id || (!isDone(action) && action.can && !action.can.done)"
            :title="isDone(action) ? $t('actions.undo') : $t('actions.markDone')"
            @click="isDone(action) ? undo(action) : markDone(action)"
          >
            <PtIcon
              :icon="busyId === action.id ? Loading03Icon : Tick02Icon"
              :size="14"
              class="transition"
              :class="isDone(action) ? 'text-white opacity-100' : busyId === action.id ? 'animate-spin text-primary opacity-100' : 'text-primary opacity-0 group-hover/row:opacity-100'"
            />
          </button>

          <div class="min-w-0 flex-1">
            <div class="flex items-start gap-2">
              <PtIcon :icon="typeIcon(action.type)" :size="16" class="mt-0.5 shrink-0 text-muted" :class="isDone(action) && 'opacity-60'" />
              <span class="min-w-0 flex-1 text-sm font-semibold break-words" :class="isDone(action) && 'text-muted line-through'">{{ action.summary || action.type?.name }}</span>
              <div v-if="!isDone(action)" class="flex shrink-0 opacity-0 transition group-hover/row:opacity-100 focus-within:opacity-100 max-md:opacity-100">
                <PtIconButton v-if="!action.can || action.can.update" :icon="PencilEdit02Icon" :size="15" :label="$t('common.edit')" @click="openEdit(action)" />
                <PtIconButton v-if="!action.can || action.can.delete" :icon="Delete02Icon" :size="15" :label="$t('actions.cancelAction')" @click="cancel(action)" />
              </div>
            </div>
            <div class="mt-1.5 flex flex-wrap items-center gap-2">
              <span
                v-if="isDone(action)"
                class="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-success"
              >
                <PtIcon :icon="Tick02Icon" :size="12" />{{ $t("actions.done") }}
              </span>
              <span v-else class="rounded-full px-2 py-0.5 text-[11px] font-semibold" :class="STATE[action.state].chip">{{ dueText(action) }}</span>
              <span v-if="action.type?.name && action.summary" class="text-xs text-subtle">{{ action.type.name }}</span>
            </div>
            <div v-if="hasNote(action.note)" v-media class="pt-prose mt-2 text-sm text-muted" :class="isDone(action) && 'opacity-60'" v-html="action.note" />

            <!-- Call-to-action: dial the number / open an e-mail, straight from the reminder -->
            <div v-if="!isDone(action) && (action.phone_url || action.email_url)" class="mt-2.5 flex flex-wrap gap-2">
              <a
                v-if="action.phone_url"
                :href="action.phone_url"
                class="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-xs font-semibold text-fg ring-1 ring-line transition hover:bg-primary-soft hover:text-primary hover:ring-primary/25 active:scale-95"
              >
                <PtIcon :icon="Call02Icon" :size="15" />{{ action.phone || $t("actions.call") }}
              </a>
              <a
                v-if="action.email_url"
                :href="action.email_url"
                class="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-xs font-semibold text-fg ring-1 ring-line transition hover:bg-primary-soft hover:text-primary hover:ring-primary/25 active:scale-95"
              >
                <PtIcon :icon="Mail01Icon" :size="15" />{{ action.email || $t("actions.sendEmail") }}
              </a>
            </div>
          </div>
        </li>
      </TransitionGroup>
    </section>
  </div>
</template>
