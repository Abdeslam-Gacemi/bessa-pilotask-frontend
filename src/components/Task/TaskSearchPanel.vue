<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { refDebounced } from "@vueuse/core";
import PtButton from "@/components/ui/PtButton.vue";
import TaskRowSkeleton from "./TaskRowSkeleton.vue";
import TaskRow from "./TaskRow.vue";
import FilterButton from "@/components/Filter/FilterButton.vue";
import SortButton from "@/components/Filter/SortButton.vue";
import SortSheet from "@/components/Filter/SortSheet.vue";
import TaskFilterSheet from "@/components/Filter/TaskFilterSheet.vue";
import { useTaskFilters } from "@/composables/useTaskFilters";
import { useTaskSort } from "@/composables/useTaskSort";
import { useAccess } from "@/composables/useAccess";
import { useApiError } from "@/composables/useApiError";
import { useRequest } from "@/composables/useRequest";
import { useTaskUi } from "@/composables/useTaskUi";
import { isTaskBusy, whileTaskBusy } from "@/composables/useTaskBusy";
import { sortTasks } from "@/domain/sort";
import { tasksApi } from "@/api/endpoints";
import type { Task } from "@/types/models";

/**
 * The "Tasks" group of a screen's search results: tasks matching `query`
 * across every project I can see, or across the tables of one project
 * (`projectId`). Text search runs on the server; task filters and order apply
 * to the rows found. `count` reports the number shown (null while loading), so
 * the screen can show one empty state for all its groups.
 */
/** `large`: the group heading matches a screen section title (project screen). */
const props = defineProps<{ query: string; projectId?: number; large?: boolean }>();
const count = defineModel<number | null>("count", { default: null });

const taskUi = useTaskUi();
const errors = useApiError();
const access = useAccess();
const request = useRequest();
const loading = request.loading;

const loaded = ref<Task[]>([]);
const taskFilters = useTaskFilters(loaded);
const { sort: order, pick: pickOrder } = useTaskSort(props.projectId ? "project-search" : "projects-search");
const showOrder = ref(false);
const text = refDebounced(computed(() => props.query.trim()), 250);

// Keep only this project's tasks even if the server ignored `project_id`.
const tasks = computed(() =>
  sortTasks(
    taskFilters.filtered.value.filter((task) => !props.projectId || task.board?.project_id === props.projectId),
    order.value,
  ),
);
const shown = computed(() => tasks.value.slice(0, 100));

async function load(): Promise<void> {
  if (!text.value) {
    loaded.value = [];
    return;
  }
  try {
    const result = await request.run((signal) =>
      tasksApi.list({ project_id: props.projectId, search: text.value, sort: "updated_at" }, { signal }),
    );
    if (result) loaded.value = result;
  } catch (error) {
    errors.report(error);
  }
}

async function toggle(task: Task): Promise<void> {
  if (isTaskBusy(task.id)) return;
  try {
    const moved = await whileTaskBusy(task.id, async () => {
      const statuses = (await tasksApi.get(task.id)).board?.statuses ?? [];
      const target = statuses.find((s) => s.category === (task.status?.category === "done" ? "todo" : "done"));
      return target ? tasksApi.move(task.id, target.id) : null;
    });
    if (moved) loaded.value = loaded.value.map((x) => (x.id === moved.id ? { ...x, ...moved } : x));
  } catch (error) {
    errors.report(error);
  }
}

// Typing shows the loading state at once; the request leaves after the debounce.
const pending = computed(() => loading.value || props.query.trim() !== text.value);
watch([pending, () => tasks.value.length], () => (count.value = pending.value ? null : tasks.value.length), { immediate: true });

watch([text, () => props.projectId], load, { immediate: true });
taskUi.onChanged(() => void load());
</script>

<template>
  <!-- Hidden when nothing matches (the screen shows one empty state), unless task filters hide the matches. -->
  <section v-if="pending || tasks.length || (loaded.length && taskFilters.count.value)" aria-live="polite">
    <div class="mb-2 flex items-center gap-2">
      <h2 class="flex-1" :class="large ? 'text-xl font-bold' : 'text-sm font-bold text-muted'">
        {{ $t("nav.tasks") }}
        <span v-if="!pending" class="font-semibold text-subtle tabular-nums" :class="large && 'text-base'">· {{ tasks.length }}</span>
      </h2>
      <FilterButton class="h-9 shrink-0" :count="taskFilters.count.value" @click="taskFilters.open.value = true" />
      <SortButton class="h-9 shrink-0" :sort="order" @click="showOrder = true" />
    </div>

    <div v-if="pending && !loaded.length" class="pt-card p-2"><TaskRowSkeleton :rows="4" /></div>
    <div v-else-if="!tasks.length" class="pt-card flex flex-col items-center gap-3 px-4 py-6 text-center">
      <p class="text-sm text-muted">{{ $t("filters.empty") }}</p>
      <PtButton size="sm" variant="secondary" @click="taskFilters.reset">{{ $t("filters.clearAll") }}</PtButton>
    </div>
    <div v-else class="pt-card relative overflow-hidden p-2">
      <span v-if="pending" class="pt-bar-loading absolute inset-x-0 top-0 h-0.5" />
      <div class="divide-y divide-line/60">
        <TaskRow v-for="(task, i) in shown" :key="task.id" v-stagger="i" :task="task" show-board @open="taskUi.openTask(task.id)" @toggle="toggle" />
      </div>
      <p v-if="tasks.length > shown.length" class="px-3 pt-2 pb-1 text-xs text-muted">{{ $t("search.refine", { shown: shown.length, total: tasks.length }) }}</p>
    </div>

    <SortSheet v-model="showOrder" :sort="order" @pick="pickOrder" @direction="(desc) => (order = { ...order, desc })" />
    <TaskFilterSheet
      v-model="taskFilters.open.value"
      :filters="taskFilters.filters"
      :users="taskFilters.people.value"
      :labels="taskFilters.labels.value"
      :projects="projectId ? undefined : taskFilters.projects.value"
      :entities="!projectId && access.filtersByEntity.value ? access.entities.entities : []"
      :results="tasks.length"
      @reset="taskFilters.reset"
    />
  </section>
</template>
