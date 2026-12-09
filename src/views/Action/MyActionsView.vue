<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { Call02Icon, CheckmarkSquare03Icon, Loading03Icon, Mail01Icon, TaskDone01Icon, Tick02Icon, UserMultipleIcon } from "@hugeicons/core-free-icons";
import PtButton from "@/components/ui/PtButton.vue";
import PtEmpty from "@/components/ui/PtEmpty.vue";
import PtIcon from "@/components/ui/PtIcon.vue";
import PtSegmented from "@/components/ui/PtSegmented.vue";
import PtSkeleton from "@/components/ui/PtSkeleton.vue";
import { actionsApi } from "@/api/endpoints";
import { useApiError } from "@/composables/useApiError";
import { useDates } from "@/composables/useDates";
import { useToast } from "@/composables/useToast";
import { useTaskUi } from "@/composables/useTaskUi";
import { haptics } from "@/services/haptics";
import type { ActionType, TaskAction } from "@/types/models";
import type { Icon } from "@/plugins/icons";
import type { ActivitiesMineQuery, ActivityCounts } from "@/api/endpoints";
import { useI18n } from "vue-i18n";

/** "My actions": every Odoo activity assigned to me, across tasks and other documents. */
const { t } = useI18n();
const { dayjs } = useDates();
const taskUi = useTaskUi();
const toast = useToast();
const errors = useApiError();

type Filter = "all" | "overdue" | "today" | "planned";
const filter = ref<Filter>("all");
const items = ref<TaskAction[]>([]);
const counts = ref<ActivityCounts>({ overdue: 0, today: 0, planned: 0, total: 0 });
const page = ref(1);
const lastPage = ref(1);
const loading = ref(false);
const busyId = ref<number | null>(null);

const options = computed(() => [
  { value: "all", label: `${t("actions.mine.tabsAll")}${counts.value.total ? ` · ${counts.value.total}` : ""}` },
  { value: "overdue", label: `${t("actions.states.overdue")}${counts.value.overdue ? ` · ${counts.value.overdue}` : ""}` },
  { value: "today", label: `${t("actions.states.today")}${counts.value.today ? ` · ${counts.value.today}` : ""}` },
  { value: "planned", label: `${t("actions.states.planned")}${counts.value.planned ? ` · ${counts.value.planned}` : ""}` },
]);

const STATE = {
  overdue: "bg-danger-soft text-danger",
  today: "bg-warning-soft text-warning",
  planned: "bg-primary-soft text-primary",
} as const;

function typeIcon(type?: ActionType): Icon {
  const hint = `${type?.kind ?? ""} ${type?.category ?? ""} ${type?.icon ?? ""}`.toLowerCase();
  if (/phone|call/.test(hint)) return Call02Icon;
  if (/mail|envelope|email/.test(hint)) return Mail01Icon;
  if (/meeting|calendar|users/.test(hint)) return UserMultipleIcon;
  return CheckmarkSquare03Icon;
}

function dueText(action: TaskAction): string {
  if (!action.due_on) return t("actions.noDue");
  const due = dayjs(action.due_on);
  if (due.isSame(dayjs(), "day")) return t("dates.dueToday");
  if (due.isSame(dayjs().add(1, "day"), "day")) return t("dates.dueTomorrow");
  return due.format(due.isSame(dayjs(), "year") ? "D MMM" : "D MMM YYYY");
}

async function loadCounts(): Promise<void> {
  try {
    counts.value = await actionsApi.mineCount();
  } catch {
    // Non-critical: the tabs just show no numbers.
  }
}

async function load(reset = false): Promise<void> {
  if (loading.value) return;
  loading.value = true;
  if (reset) page.value = 1;
  const params: ActivitiesMineQuery = { page: page.value, per_page: 30 };
  if (filter.value !== "all") params.state = filter.value;
  try {
    const result = await actionsApi.mine(params);
    items.value = reset ? result.data : [...items.value, ...result.data];
    lastPage.value = result.meta?.last_page ?? page.value;
  } catch (error) {
    errors.report(error);
  } finally {
    loading.value = false;
  }
}

function loadMore(): void {
  if (page.value >= lastPage.value) return;
  page.value += 1;
  void load();
}

function open(action: TaskAction): void {
  if (action.task_id) taskUi.openTask(action.task_id, "actions");
}

async function markDone(action: TaskAction): Promise<void> {
  if (busyId.value) return;
  busyId.value = action.id;
  try {
    await actionsApi.done(action.id);
    items.value = items.value.filter((a) => a.id !== action.id);
    haptics.success();
    toast.success(t("actions.markedDone"));
    void loadCounts();
  } catch (error) {
    errors.report(error);
  } finally {
    busyId.value = null;
  }
}

watch(filter, () => void load(true));
onMounted(() => {
  void loadCounts();
  void load(true);
});
</script>

<template>
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-5">
    <header>
      <h1 class="text-3xl font-bold">{{ $t("actions.mine.title") }}</h1>
      <p class="mt-1 text-sm text-muted">{{ $t("actions.mine.subtitle") }}</p>
    </header>

    <PtSegmented v-model="filter" size="sm" :options="options" />

    <div v-if="loading && !items.length" class="flex flex-col gap-2"><PtSkeleton v-for="i in 5" :key="i" class="h-16" /></div>
    <PtEmpty v-else-if="!items.length" :icon="TaskDone01Icon" :title="$t('actions.mine.empty')" />

    <ul v-else class="flex flex-col gap-2">
      <li
        v-for="(action, i) in items"
        :key="action.id"
        v-stagger="i"
        class="group/row flex items-start gap-3 rounded-2xl bg-surface-2 p-3 transition"
        :class="action.task_id ? 'cursor-pointer hover:bg-surface-3' : ''"
        @click="open(action)"
      >
        <button
          type="button"
          class="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border-2 bg-surface transition hover:border-primary hover:bg-primary-soft disabled:opacity-50"
          :disabled="(action.can && !action.can.done) || busyId === action.id"
          :title="$t('actions.markDone')"
          @click.stop="markDone(action)"
        >
          <PtIcon
            :icon="busyId === action.id ? Loading03Icon : Tick02Icon"
            :size="14"
            class="text-primary transition"
            :class="busyId === action.id ? 'animate-spin opacity-100' : 'opacity-0 group-hover/row:opacity-100'"
          />
        </button>

        <div class="min-w-0 flex-1">
          <div class="flex items-start gap-2">
            <PtIcon :icon="typeIcon(action.type)" :size="16" class="mt-0.5 shrink-0 text-muted" />
            <span class="min-w-0 flex-1 text-sm font-semibold break-words">{{ action.summary || action.type?.name }}</span>
          </div>
          <div class="mt-1.5 flex flex-wrap items-center gap-2">
            <span class="rounded-full px-2 py-0.5 text-[11px] font-semibold" :class="STATE[action.state]">{{ dueText(action) }}</span>
            <span v-if="action.res_name" class="min-w-0 truncate text-xs text-subtle">{{ action.res_name }}</span>
          </div>
        </div>
      </li>
    </ul>

    <PtButton v-if="page < lastPage" variant="secondary" class="self-center" :loading="loading" @click="loadMore">{{ $t("activity.loadMore") }}</PtButton>
  </div>
</template>
