<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useBreakpoints, breakpointsTailwind } from "@vueuse/core";
import { ArrowLeft01Icon, ArrowRight01Icon, Add01Icon, Call02Icon, CheckmarkSquare03Icon, Mail01Icon, UserMultipleIcon } from "@hugeicons/core-free-icons";
import PtIcon from "@/components/ui/PtIcon.vue";
import PtIconButton from "@/components/ui/PtIconButton.vue";
import PtSegmented from "@/components/ui/PtSegmented.vue";
import TaskRow from "@/components/Task/TaskRow.vue";
import TaskRowSkeleton from "@/components/Task/TaskRowSkeleton.vue";
import PtSkeleton from "@/components/ui/PtSkeleton.vue";
import FilterButton from "@/components/Filter/FilterButton.vue";
import TaskFilterSheet from "@/components/Filter/TaskFilterSheet.vue";
import { useTaskFilters } from "@/composables/useTaskFilters";
import { useAccess } from "@/composables/useAccess";
import { calendarApi, tasksApi } from "@/api/endpoints";
import { useApiError } from "@/composables/useApiError";
import { useRequest } from "@/composables/useRequest";
import { useTaskUi } from "@/composables/useTaskUi";
import { activitiesOnDay, monthGrid, tasksOnDay, weekDays } from "@/domain/calendar";
import { taskAccent } from "@/domain/tasks";
import { dayjs } from "@/plugins/dayjs";
import { useSessionStore } from "@/stores/session";
import type { ActionType, CalendarItem, Task } from "@/types/models";
import type { Icon } from "@/plugins/icons";

/**
 * Calendar of every task the person can see (or only theirs). Month grid on
 * large screens; on phones a week strip with the selected day's agenda.
 */
const session = useSessionStore();
const taskUi = useTaskUi();
const router = useRouter();
const errors = useApiError();
const isDesktop = useBreakpoints(breakpointsTailwind).greaterOrEqual("md");

const mode = ref<"month" | "week">("month");
const show = ref<"both" | "tasks" | "activities">("both");
const showTasks = computed(() => show.value !== "activities");
const showActivities = computed(() => show.value !== "tasks");
const anchor = ref(dayjs().startOf("day"));
const selected = ref(dayjs().startOf("day"));
const onlyMine = ref(false);
const request = useRequest();
const loading = request.loading;
const loaded = ref<Task[]>([]);
const activities = ref<CalendarItem[]>([]);
const taskFilters = useTaskFilters(loaded);
const access = useAccess();
// Others' tasks reach managers, and users in tables with team visibility on: offer "mine" / people only then.
const seesTeam = computed(() => access.canManage.value || onlyMine.value || loaded.value.some((task) => !task.assignees?.some((u) => u.id === session.user?.id)));
const HIDE_PEOPLE = computed(() => !seesTeam.value);
const tasks = taskFilters.filtered;

const effectiveMode = computed(() => (isDesktop.value ? mode.value : "week"));
const days = computed(() => (effectiveMode.value === "month" ? monthGrid(anchor.value) : weekDays(anchor.value)));
const weekdayNames = computed(() => weekDays(dayjs()).map((d) => d.format("ddd")));
const selectedTasks = computed(() => tasksOnDay(tasks.value, selected.value));
const selectedActivities = computed(() => activitiesOnDay(activities.value, selected.value));

/** Pick an icon for a scheduled activity from its type (call / e-mail / meeting / to-do). */
function activityIcon(type?: ActionType): Icon {
  const hint = `${type?.kind ?? ""} ${type?.category ?? ""} ${type?.icon ?? ""}`.toLowerCase();
  if (/phone|call/.test(hint)) return Call02Icon;
  if (/mail|envelope|email/.test(hint)) return Mail01Icon;
  if (/meeting|calendar|users/.test(hint)) return UserMultipleIcon;
  return CheckmarkSquare03Icon;
}

/** Open an activity: its task's Actions tab, or the activities screen when it belongs to another document. */
function openActivity(item: CalendarItem): void {
  const taskId = item.activity?.task_id;
  if (taskId) taskUi.openTask(taskId, "actions");
  else void router.push("/activities");
}

async function load(): Promise<void> {
  const first = days.value[0]!;
  const last = days.value[days.value.length - 1]!;
  const from = first.format("YYYY-MM-DD");
  const to = last.format("YYYY-MM-DD");
  const assignee_id = onlyMine.value ? ("me" as const) : undefined;
  try {
    const result = await request.run((signal) =>
      Promise.all([
        tasksApi.list({ from, to, assignee_id, sort: "due_at" }, { signal }),
        // Activities only (tasks=0); the task layer above keeps its full objects for filtering.
        calendarApi.list({ from, to, tasks: 0, assignee_id }, { signal }).catch(() => [] as CalendarItem[]),
      ]),
    );
    if (result) [loaded.value, activities.value] = result;
  } catch (error) {
    errors.report(error);
  }
}

function shift(direction: 1 | -1): void {
  anchor.value = anchor.value.add(direction, effectiveMode.value === "month" ? "month" : "week");
  if (effectiveMode.value === "week") selected.value = selected.value.add(direction, "week");
}

function today(): void {
  anchor.value = dayjs().startOf("day");
  selected.value = anchor.value;
}

function addOn(day: ReturnType<typeof dayjs>): void {
  taskUi.createTask({ due: day.hour(17).toISOString() });
}

watch([days, onlyMine], load, { immediate: false });
onMounted(load);
taskUi.onChanged(() => void load());
</script>

<template>
  <div class="flex flex-col gap-5">
    <header class="flex flex-wrap items-center gap-2">
      <h1 class="me-auto text-3xl font-bold capitalize">{{ anchor.format("MMMM YYYY") }}</h1>
      <PtSegmented
        v-if="isDesktop"
        v-model="mode"
        size="sm"
        :options="[
          { value: 'month', label: $t('calendar.month') },
          { value: 'week', label: $t('calendar.week') },
        ]"
      />
      <button
        v-if="seesTeam"
        type="button"
        class="h-9 rounded-full border px-3.5 text-xs font-semibold transition"
        :class="onlyMine ? 'border-ink bg-ink text-on-ink' : 'border-line bg-surface hover:bg-surface-2'"
        :aria-pressed="onlyMine"
        @click="onlyMine = !onlyMine"
      >
        {{ $t("tasks.onlyMine") }}
      </button>
      <PtSegmented
        v-model="show"
        size="sm"
        :options="[
          { value: 'both', label: $t('calendar.show.both') },
          { value: 'tasks', label: $t('calendar.show.tasks') },
          { value: 'activities', label: $t('calendar.show.activities') },
        ]"
      />
      <FilterButton :count="taskFilters.count.value" @click="taskFilters.open.value = true" />
      <button type="button" class="pt-chip" @click="today">{{ $t("calendar.today") }}</button>
      <PtIconButton :icon="ArrowLeft01Icon" class="rtl:rotate-180" :label="$t('common.back')" variant="surface" @click="shift(-1)" />
      <PtIconButton :icon="ArrowRight01Icon" class="rtl:rotate-180" :label="$t('common.more')" variant="surface" @click="shift(1)" />
    </header>

    <!-- Month / week grid (desktop) -->
    <section v-if="isDesktop" class="pt-card relative overflow-hidden p-0" :aria-busy="loading">
      <span v-if="loading" class="pt-bar-loading absolute inset-x-0 top-0 z-10 h-0.5" />
      <div class="grid grid-cols-7 border-b border-line">
        <div v-for="name in weekdayNames" :key="name" class="py-2.5 text-center text-xs font-bold text-muted uppercase">{{ name }}</div>
      </div>
      <div class="grid grid-cols-7">
        <div
          v-for="day in days"
          :key="day.valueOf()"
          class="group relative flex flex-col gap-1 border-e border-b border-line/70 p-1.5 transition hover:bg-surface-2"
          :class="[effectiveMode === 'month' ? 'min-h-32' : 'min-h-[28rem]', !day.isSame(anchor, 'month') && effectiveMode === 'month' && 'bg-surface-2/60 text-subtle']"
        >
          <div class="flex items-center justify-between px-1">
            <span
              class="grid size-7 place-items-center rounded-full text-sm font-bold"
              :class="day.isSame(dayjs(), 'day') && 'bg-ink text-on-ink'"
            >
              {{ day.format("D") }}
            </span>
            <PtIconButton
              v-if="session.canCreate"
              :icon="Add01Icon"
              :size="14"
              :label="$t('tasks.new')"
              class="!size-7 opacity-0 transition group-hover:opacity-100 focus:opacity-100"
              @click="addOn(day)"
            />
          </div>
          <!-- First load: placeholder chips; later loads (prev / next) keep the old ones, dimmed. -->
          <template v-if="showTasks">
            <template v-if="loading && !tasks.length">
              <PtSkeleton v-for="n in (day.date() + day.month()) % 3" :key="n" class="h-6 rounded-lg" :class="n % 2 ? 'w-full' : 'w-3/4'" />
            </template>
            <button
              v-for="task in tasksOnDay(tasks, day).slice(0, effectiveMode === 'month' ? 3 : 12)"
              :key="task.id"
              type="button"
              class="truncate rounded-lg px-2 py-1 text-start text-[11px] font-semibold transition hover:brightness-95"
              :class="[task.completed_at && 'opacity-60', loading && 'opacity-40']"
              :style="{ background: `color-mix(in oklab, ${taskAccent(task)} 18%, var(--pt-surface))`, color: 'var(--pt-text)', borderInlineStart: `3px solid ${taskAccent(task)}` }"
              :title="task.title"
              @click="taskUi.openTask(task.id)"
            >
              {{ task.title }}
            </button>
            <span v-if="effectiveMode === 'month' && tasksOnDay(tasks, day).length > 3" class="px-2 text-[11px] font-semibold text-muted">
              {{ $t("calendar.more", { n: tasksOnDay(tasks, day).length - 3 }) }}
            </span>
          </template>

          <!-- Scheduled activities (actions): coloured by state, pill-shaped to tell them from tasks. -->
          <button
            v-for="item in showActivities ? activitiesOnDay(activities, day).slice(0, effectiveMode === 'month' ? 2 : 10) : []"
            :key="item.key"
            type="button"
            class="flex items-center gap-1 truncate rounded-full px-2 py-1 text-start text-[11px] font-semibold transition hover:brightness-95"
            :class="loading && 'opacity-40'"
            :style="{ background: `color-mix(in oklab, ${item.color} 16%, var(--pt-surface))`, color: 'var(--pt-text)', boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${item.color} 45%, transparent)` }"
            :title="item.title"
            @click="openActivity(item)"
          >
            <PtIcon :icon="activityIcon(item.activity?.type)" :size="12" class="shrink-0" :style="{ color: item.color }" />
            <span class="truncate">{{ item.title }}</span>
          </button>
        </div>
      </div>
    </section>

    <!-- Week strip + agenda (phones) -->
    <template v-else>
      <div class="grid grid-cols-7 gap-1.5">
        <button
          v-for="day in days"
          :key="day.valueOf()"
          type="button"
          class="flex flex-col items-center gap-1 rounded-2xl py-2.5 transition"
          :class="day.isSame(selected, 'day') ? 'bg-ink text-on-ink shadow-soft' : 'bg-surface'"
          @click="selected = day"
        >
          <span class="text-[10px] font-semibold uppercase opacity-70">{{ day.format("dd") }}</span>
          <span class="text-base font-bold">{{ day.format("D") }}</span>
          <span v-if="loading" class="size-1 animate-pulse rounded-full bg-current opacity-30" />
          <span v-else class="size-1 rounded-full" :class="(showTasks && tasksOnDay(tasks, day).length) || (showActivities && activitiesOnDay(activities, day).length) ? 'bg-sky' : 'bg-transparent'" />
        </button>
      </div>
      <section class="pt-card p-2">
        <h2 class="px-3 pt-2 pb-1 text-sm font-bold capitalize">{{ selected.format("dddd D MMMM") }}</h2>
        <TaskRowSkeleton v-if="loading" :rows="3" />
        <template v-else>
          <!-- Scheduled activities for the day -->
          <div v-if="showActivities && selectedActivities.length" class="flex flex-col gap-2 p-2">
            <button
              v-for="item in selectedActivities"
              :key="item.key"
              type="button"
              class="flex items-center gap-3 rounded-2xl bg-surface-2 p-3 text-start transition hover:bg-surface-3"
              @click="openActivity(item)"
            >
              <span class="grid size-9 shrink-0 place-items-center rounded-full" :style="{ background: `color-mix(in oklab, ${item.color} 18%, transparent)`, color: item.color }">
                <PtIcon :icon="activityIcon(item.activity?.type)" :size="18" />
              </span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-semibold">{{ item.title }}</span>
                <span v-if="item.activity?.res_name" class="block truncate text-xs text-muted">{{ item.activity.res_name }}</span>
              </span>
            </button>
          </div>
          <div v-if="showTasks && selectedTasks.length" class="divide-y divide-line/60">
            <TaskRow v-for="(task, i) in selectedTasks" :key="task.id" v-stagger="i" :task="task" show-board @open="taskUi.openTask(task.id)" />
          </div>
          <p
            v-if="!(showTasks && selectedTasks.length) && !(showActivities && selectedActivities.length)"
            class="px-3 py-8 text-center text-sm text-muted"
          >
            {{ $t("calendar.noTasks") }}
          </p>
        </template>
      </section>
    </template>
    <TaskFilterSheet
      v-model="taskFilters.open.value"
      :filters="taskFilters.filters"
      :users="taskFilters.people.value"
      :labels="taskFilters.labels.value"
      :projects="taskFilters.projects.value"
      :entities="access.filtersByEntity.value ? access.entities.entities : []"
      :hide-people="HIDE_PEOPLE"
      :results="tasks.length"
      @reset="taskFilters.reset"
    />
  </div>
</template>
