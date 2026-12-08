<script setup lang="ts">
import { computed } from "vue";
import { Comment01Icon, Loading03Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { isTaskBusy } from "@/composables/useTaskBusy";
import PtAvatarStack from "@/components/ui/PtAvatarStack.vue";
import PtIcon from "@/components/ui/PtIcon.vue";
import PtProgress from "@/components/ui/PtProgress.vue";
import DueChip from "./DueChip.vue";
import PriorityChip from "./PriorityChip.vue";
import { isClosed, taskAccent, taskProgress } from "@/domain/tasks";
import type { Task } from "@/types/models";

/** The task card of the kanban board. */
const props = defineProps<{ task: Task; showBoard?: boolean; selectMode?: boolean; selected?: boolean }>();
defineEmits<{ open: [task: Task]; select: [task: Task] }>();

const closed = computed(() => isClosed(props.task.status?.category));
const progress = computed(() => taskProgress(props.task));
// Progress only makes sense while work is underway — hide it for to-do, done and canceled.
const showProgress = computed(() => progress.value !== null && props.task.status?.category === "in_progress");
const busy = computed(() => isTaskBusy(props.task.id));
</script>

<template>
  <article
    class="pt-task-card group relative overflow-hidden rounded-2xl border bg-surface p-3.5 shadow-soft transition-shadow duration-200 select-none [-webkit-touch-callout:none] hover:shadow-float"
    :class="[
      busy && 'pt-card-busy',
      selectMode ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing',
      selected ? 'border-primary ring-2 ring-primary' : 'border-line',
    ]"
    :aria-busy="busy"
    tabindex="0"
    @click="selectMode ? $emit('select', task) : $emit('open', task)"
    @keydown.enter="selectMode ? $emit('select', task) : $emit('open', task)"
  >
    <span class="absolute inset-y-3 start-0 w-1 rounded-e-full" :style="{ background: taskAccent(task) }" />
    <!-- Selection tick, shown only while picking tasks for a bulk move/copy. -->
    <span
      v-if="selectMode"
      class="absolute end-2.5 top-2.5 z-10 grid size-6 place-items-center rounded-full border-2 transition"
      :class="selected ? 'border-primary bg-primary text-white' : 'border-line bg-surface text-transparent'"
    >
      <PtIcon :icon="Tick02Icon" :size="13" :stroke="3" />
    </span>
    <!-- Saving a status change: a running bar on top and a small spinner; the card stays readable. -->
    <template v-if="busy">
      <span class="pt-bar-loading absolute inset-x-0 top-0 h-0.5" />
      <span class="absolute end-2.5 top-2.5 grid size-6 place-items-center rounded-full bg-surface text-primary shadow-soft">
        <PtIcon :icon="Loading03Icon" :size="14" class="animate-spin" />
      </span>
    </template>
    <div class="flex flex-wrap items-center gap-1.5 ps-1.5">
      <PriorityChip :priority="task.priority" compact />
      <span
        v-for="label in task.labels"
        :key="label.id"
        class="rounded-full px-2 py-0.5 text-[11px] font-semibold"
        :style="{ background: `color-mix(in oklab, ${label.color} 15%, transparent)`, color: label.color }"
      >
        {{ label.name }}
      </span>
    </div>
    <h3 class="mt-2 ps-1.5 text-sm leading-snug font-semibold" :class="closed && 'text-muted'">
      {{ task.title }}
    </h3>
    <p v-if="showBoard && task.board" class="mt-1 ps-1.5 text-xs text-muted">{{ task.board.name }}</p>
    <div v-if="showProgress" class="mt-2.5 flex items-center gap-2 ps-1.5">
      <PtProgress :value="progress ?? 0" :color="taskAccent(task)" :height="4" />
      <span class="shrink-0 text-[11px] font-bold tabular-nums text-muted">{{ progress }}%</span>
    </div>
    <footer class="mt-3 flex items-center gap-2 ps-1.5">
      <DueChip :due="task.due_at" :overdue="task.is_overdue" :done="closed" />
      <span v-if="task.comments_count" class="inline-flex items-center gap-1 text-[11px] font-semibold text-muted">
        <PtIcon :icon="Comment01Icon" :size="14" />
        {{ task.comments_count }}
      </span>
      <PtAvatarStack class="ms-auto" :users="task.assignees ?? []" :size="24" />
    </footer>
  </article>
</template>
