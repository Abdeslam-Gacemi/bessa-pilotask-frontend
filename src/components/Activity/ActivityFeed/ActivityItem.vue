<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import {
  Add01Icon,
  CheckmarkCircle02Icon,
  Comment01Icon,
  Delete02Icon,
  Login03Icon,
  Logout01Icon,
  PencilEdit02Icon,
  ArrowDataTransferHorizontalIcon,
  UserAdd01Icon,
  UserRemove01Icon,
  ViewIcon,
  AlertCircleIcon,
  RotateClockwiseIcon,
} from "@hugeicons/core-free-icons";
import PtAvatar from "@/components/ui/PtAvatar.vue";
import PtIcon from "@/components/ui/PtIcon.vue";
import { useDates } from "@/composables/useDates";
import { flowArrow } from "@/plugins/i18n";
import { statusName } from "@/domain/statusName";
import type { Icon } from "@/plugins/icons";
import type { ActivityEvent, ActivityLog, StatusCategory } from "@/types/models";
import { RouterLink } from "vue-router";

/**
 * One entry in the activity timeline: an event node on the rail, then a human
 * sentence with the status move, the quoted comment, or the changed fields.
 */
const props = defineProps<{ log: ActivityLog; showContext?: boolean; hideSubject?: boolean; linkable?: boolean }>();
const { t, te } = useI18n();
const { fmt } = useDates();

const ICONS: Record<ActivityEvent, { icon: Icon; tone: string }> = {
  login: { icon: Login03Icon, tone: "bg-success-soft text-success" },
  logout: { icon: Logout01Icon, tone: "bg-surface-3 text-muted" },
  login_failed: { icon: AlertCircleIcon, tone: "bg-danger-soft text-danger" },
  created: { icon: Add01Icon, tone: "bg-primary-soft text-primary" },
  updated: { icon: PencilEdit02Icon, tone: "bg-surface-3 text-fg" },
  deleted: { icon: Delete02Icon, tone: "bg-danger-soft text-danger" },
  viewed: { icon: ViewIcon, tone: "bg-surface-3 text-muted" },
  status_changed: { icon: ArrowDataTransferHorizontalIcon, tone: "bg-warning-soft text-warning" },
  moved: { icon: ArrowDataTransferHorizontalIcon, tone: "bg-warning-soft text-warning" },
  assigned: { icon: UserAdd01Icon, tone: "bg-primary-soft text-primary" },
  unassigned: { icon: UserRemove01Icon, tone: "bg-surface-3 text-muted" },
  commented: { icon: Comment01Icon, tone: "bg-primary-soft text-primary" },
  completed: { icon: CheckmarkCircle02Icon, tone: "bg-success-soft text-success" },
  reopened: { icon: RotateClockwiseIcon, tone: "bg-warning-soft text-warning" },
  observer_added: { icon: ViewIcon, tone: "bg-primary-soft text-primary" },
  observer_removed: { icon: ViewIcon, tone: "bg-surface-3 text-muted" },
};

// Soft chip colours for a status pill, by its category (custom statuses fall back).
const CATEGORY_TONE: Record<StatusCategory, string> = {
  todo: "bg-surface-3 text-muted",
  in_progress: "bg-primary-soft text-primary",
  done: "bg-success-soft text-success",
  canceled: "bg-danger-soft text-danger",
};
const tone = (category?: StatusCategory | null) => (category ? CATEGORY_TONE[category] : "bg-surface-3 text-muted");

/**
 * Where the entry leads: the task, else its table, else its project. A deleted
 * subject has no page left, so its parent opens instead.
 */
const target = computed(() => {
  if (!props.linkable) return null;
  const log = props.log;
  const own = (type: string, parent: number | null) =>
    log.subject_type === type ? (log.event === "deleted" ? null : log.subject_id) : parent;
  const task = own("task", log.task_id);
  if (task) return `/tasks/${task}`;
  const board = own("board", log.board_id);
  if (board) return `/boards/${board}`;
  const project = own("project", log.project_id);
  return project ? `/projects/${project}` : null;
});

const visual = computed(() => ICONS[props.log.event] ?? ICONS.updated);
const actor = computed(() => props.log.user?.name ?? props.log.properties.email ?? t("activity.someone"));
const verb = computed(() => t(`activity.events.${props.log.event}`, { name: props.log.properties.user?.name ?? "" }));
const subject = computed(() =>
  props.hideSubject || !props.log.subject_type || !te(`activity.subjects.${props.log.subject_type}`)
    ? ""
    : t(`activity.subjects.${props.log.subject_type}`),
);
const label = computed(() => (props.hideSubject ? undefined : (props.log.properties.label as string | undefined)));

function display(value: unknown): string {
  if (value === null || value === undefined || value === "") return "∅";
  if (typeof value === "boolean") return value ? t("common.yes") : t("common.no");
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return fmt.value.dateTime(value);
  const text = typeof value === "string" ? value.replace(/<[^>]+>/g, " ") : JSON.stringify(value);
  return text.length > 60 ? `${text.slice(0, 60)}…` : text;
}

const changes = computed(() => {
  const { old = {}, new: next = {} } = props.log.properties as { old?: Record<string, unknown>; new?: Record<string, unknown> };
  return Object.keys(next).map((field) => ({
    field: te(`activity.fields.${field}`) ? t(`activity.fields.${field}`) : field,
    from: display(old[field]),
    to: display(next[field]),
  }));
});

const transition = computed(() => {
  const p = props.log.properties as { from?: { name: string; category?: StatusCategory | null }; to?: { name: string; category?: StatusCategory | null } };
  return p.from && p.to ? p : null;
});
const statusDeleted = computed(() => props.log.properties.reason === "status_deleted");
</script>

<template>
  <li class="relative flex gap-3 pb-5 last:pb-0">
    <!-- Event node: sits on the rail; the ring punches a clean hole through the line. -->
    <div class="relative z-10 grid size-8 shrink-0 place-items-center rounded-full ring-4 ring-surface" :class="visual.tone">
      <PtIcon :icon="visual.icon" :size="15" :stroke="2.2" />
    </div>

    <!-- Opens the task, table or project it is about; hover marks it as a link. -->
    <component
      :is="target ? RouterLink : 'div'"
      :to="target ?? undefined"
      class="min-w-0 flex-1 pt-1"
      :class="target && 'group -mx-2 -my-1 block rounded-xl px-2 py-1 transition hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none'"
    >
      <p class="text-sm leading-snug">
        <PtAvatar v-if="log.user" :name="log.user.name" :src="log.user.avatar_url" :size="18" class="me-1 -mt-0.5 inline-block align-middle" />
        <span class="font-semibold">{{ actor }}</span>
        {{ " " }}<span class="text-muted">{{ verb }}</span>
        <template v-if="subject">{{ " " + subject }}</template>
        <span v-if="label" class="font-semibold decoration-line underline-offset-2 group-hover:underline"> « {{ label }} »</span>
      </p>

      <!-- Status move: two category-coloured pills with an arrow. -->
      <div v-if="transition" class="mt-2 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
        <span class="rounded-full px-2 py-0.5" :class="tone(transition.from!.category)">{{ statusName(transition.from) }}</span>
        <span class="text-subtle">{{ flowArrow() }}</span>
        <span class="rounded-full px-2 py-0.5" :class="tone(transition.to!.category)">{{ statusName(transition.to) }}</span>
        <span v-if="statusDeleted" class="rounded-full bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning">{{ $t("activity.reasons.status_deleted") }}</span>
      </div>

      <!-- Quoted comment excerpt. -->
      <p v-if="log.properties.excerpt" class="mt-2 border-s-2 border-line ps-2.5 text-xs leading-relaxed text-muted italic">
        {{ log.properties.excerpt }}
      </p>

      <!-- Field-by-field diff: old (struck through) → new (highlighted). -->
      <ul v-if="changes.length" class="mt-2 flex flex-col gap-1.5">
        <li v-for="change in changes" :key="change.field" class="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
          <span class="font-semibold text-fg">{{ change.field }}</span>
          <span class="text-subtle line-through decoration-line">{{ change.from }}</span>
          <span class="text-subtle">{{ flowArrow() }}</span>
          <span class="rounded-md bg-surface-2 px-1.5 py-0.5 font-medium text-fg">{{ change.to }}</span>
        </li>
      </ul>

      <p class="mt-1.5 flex flex-wrap items-center gap-x-2 text-[11px] text-subtle">
        <time :datetime="log.created_at" :title="fmt.dateTime(log.created_at)">{{ fmt.relative(log.created_at) }}</time>
        <span v-if="showContext && log.ip_address">· {{ log.ip_address }}</span>
      </p>
    </component>
  </li>
</template>
