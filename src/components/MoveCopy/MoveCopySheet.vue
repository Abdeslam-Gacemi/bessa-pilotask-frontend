<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import PtButton from "@/components/ui/PtButton.vue";
import PtField from "@/components/ui/PtField.vue";
import PtSwitch from "@/components/ui/PtSwitch.vue";
import PtSheet from "@/components/ui/PtSheet.vue";
import { boardsApi, tasksApi } from "@/api/endpoints";
import { closeAllOverlays } from "@/composables/useOverlay";
import { useApiError } from "@/composables/useApiError";
import { useToast } from "@/composables/useToast";
import { useProjectsStore } from "@/stores/projects";
import type { Board, Task } from "@/types/models";

/** Move or copy a task/table (or several tasks) to another table/project. */
const props = defineProps<{ kind: "task" | "board"; mode: "move" | "copy"; id?: number; name?: string; ids?: number[] }>();
const open = defineModel<boolean>({ required: true });
const emit = defineEmits<{ done: [result: Task | Board]; bulk: [count: number] }>();
const { t } = useI18n();
const router = useRouter();
const toast = useToast();
const errors = useApiError();
const projects = useProjectsStore();

const projectId = ref<number | null>(null);
const boardId = ref<number | null>(null);
const newName = ref("");
const opts = ref({ dates: true, labels: true, assignees: true, observers: true, tasks: true });
const goTo = ref(false);
const saving = ref(false);

const isBulk = computed(() => (props.ids?.length ?? 0) > 0);
const isCopy = computed(() => props.mode === "copy");
const isTask = computed(() => props.kind === "task");
// Past tense for the success toast: "move" → "moved", "copy" → "copied".
const verb = computed(() => (isCopy.value ? "copied" : "moved"));
const needsBoard = computed(() => isTask.value || isBulk.value);
const title = computed(() =>
  isBulk.value
    ? t(`moveCopy.${props.mode}NTasks`, props.ids!.length)
    : t(`moveCopy.${props.mode}${isTask.value ? "Task" : "Table"}`),
);
const boards = computed(() => projects.projects.find((p) => p.id === projectId.value)?.boards ?? []);
const valid = computed(() => (needsBoard.value ? !!boardId.value : !!projectId.value) && (isBulk.value || !isCopy.value || !!newName.value.trim()));

watch(open, (v) => {
  if (!v) return;
  projectId.value = null;
  boardId.value = null;
  newName.value = isBulk.value ? t("moveCopy.copyPrefixDefault") : (props.name ?? "");
  opts.value = { dates: true, labels: true, assignees: true, observers: true, tasks: true };
  goTo.value = false;
  void projects.load().catch(() => undefined);
});
watch(projectId, () => (boardId.value = null));

/** After a move/copy, optionally open the destination the user chose. */
function openDestination(): void {
  if (!goTo.value) return;
  const dest = needsBoard.value ? `/boards/${boardId.value}` : `/projects/${projectId.value}`;
  // Close this sheet (and any task drawer) WITHOUT the history back() useOverlay
  // normally does on close — that back() would otherwise undo the push below.
  closeAllOverlays();
  void router.push(dest);
}

async function submit(): Promise<void> {
  if (!valid.value || saving.value) return;
  saving.value = true;
  try {
    if (isBulk.value) {
      if (props.mode === "move") {
        await tasksApi.bulkTransfer(props.ids!, boardId.value!);
      } else {
        await tasksApi.bulkCopy(props.ids!, {
          board_id: boardId.value!,
          prefix: newName.value.trim() || undefined,
          dates: opts.value.dates,
          labels: opts.value.labels,
          assignees: opts.value.assignees,
          observers: opts.value.observers,
        });
      }
      toast.success(t(`moveCopy.${verb.value}N`, props.ids!.length));
      emit("bulk", props.ids!.length);
      openDestination();
      open.value = false;
      return;
    }

    let result: Task | Board;
    if (isTask.value && props.mode === "move") {
      result = await tasksApi.transfer(props.id!, boardId.value!);
    } else if (isTask.value) {
      result = await tasksApi.copy(props.id!, {
        board_id: boardId.value!,
        title: newName.value.trim(),
        dates: opts.value.dates,
        labels: opts.value.labels,
        assignees: opts.value.assignees,
        observers: opts.value.observers,
      });
    } else if (props.mode === "move") {
      result = await boardsApi.transfer(props.id!, projectId.value!);
    } else {
      result = await boardsApi.copy(props.id!, {
        project_id: projectId.value!,
        name: newName.value.trim(),
        tasks: opts.value.tasks,
        dates: opts.value.dates,
        assignees: opts.value.assignees,
        observers: opts.value.observers,
      });
    }
    toast.success(t(`moveCopy.${verb.value}${isTask.value ? "Task" : "Table"}`));
    emit("done", result);
    openDestination();
    open.value = false;
  } catch (error) {
    errors.report(error);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <PtSheet v-model="open" :title="title" width="32rem">
    <div class="flex flex-col gap-4 pt-2">
      <PtField :label="$t('moveCopy.destinationProject')">
        <select v-model="projectId" class="pt-field">
          <option :value="null" disabled>{{ $t("boards.pickProject") }}</option>
          <option v-for="p in projects.projects" :key="p.id" :value="p.id">{{ p.name }}</option>
        </select>
      </PtField>
      <PtField v-if="needsBoard" :label="$t('moveCopy.destinationTable')">
        <select v-model="boardId" class="pt-field" :disabled="!projectId">
          <option :value="null" disabled>{{ $t("tasks.pickTable") }}</option>
          <option v-for="b in boards" :key="b.id" :value="b.id">{{ b.name }}</option>
        </select>
      </PtField>
      <PtField v-if="isCopy && !isBulk" :label="$t('moveCopy.newName')">
        <input v-model="newName" class="pt-field" maxlength="160" />
      </PtField>
      <PtField v-if="isCopy && isBulk" :label="$t('moveCopy.prefix')" :hint="$t('moveCopy.prefixHint')" optional>
        <input v-model="newName" class="pt-field" maxlength="40" />
      </PtField>

      <div v-if="isCopy && (isTask || isBulk)" class="flex flex-col gap-2 rounded-2xl bg-surface-2 p-3">
        <PtSwitch v-model="opts.dates" :label="$t('moveCopy.includeDates')" />
        <PtSwitch v-model="opts.labels" :label="$t('moveCopy.includeLabels')" />
        <PtSwitch v-model="opts.assignees" :label="$t('moveCopy.includeAssignees')" />
        <PtSwitch v-model="opts.observers" :label="$t('moveCopy.includeObservers')" />
      </div>

      <div v-if="isCopy && !isTask && !isBulk" class="flex flex-col gap-2 rounded-2xl bg-surface-2 p-3">
        <PtSwitch v-model="opts.tasks" :label="$t('moveCopy.copyTasks')" />
        <template v-if="opts.tasks">
          <PtSwitch v-model="opts.dates" :label="$t('moveCopy.includeDates')" class="ms-4" />
          <PtSwitch v-model="opts.assignees" :label="$t('moveCopy.includeAssignees')" class="ms-4" />
          <PtSwitch v-model="opts.observers" :label="$t('moveCopy.includeObservers')" class="ms-4" />
        </template>
      </div>

      <PtSwitch v-model="goTo" :label="needsBoard ? $t('moveCopy.goToTable') : $t('moveCopy.goToProject')" />
    </div>
    <template #footer>
      <PtButton variant="ghost" @click="open = false">{{ $t("common.cancel") }}</PtButton>
      <PtButton :loading="saving" :disabled="!valid" @click="submit">{{ $t(`moveCopy.${mode}`) }}</PtButton>
    </template>
  </PtSheet>
</template>
