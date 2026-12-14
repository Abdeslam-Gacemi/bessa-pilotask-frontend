<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { Activity01Icon } from "@hugeicons/core-free-icons";
import ActivityItem from "./ActivityItem.vue";
import PtButton from "@/components/ui/PtButton.vue";
import PtEmpty from "@/components/ui/PtEmpty.vue";
import PtSkeleton from "@/components/ui/PtSkeleton.vue";
import type { ActivityQuery } from "@/api/endpoints";
import { useDates } from "@/composables/useDates";
import { useRequest } from "@/composables/useRequest";
import type { ActivityLog, Paginated } from "@/types/models";

/**
 * A cursor-paginated activity timeline grouped by day. The loader decides which
 * feed it shows; `context` tweaks the entries — a task feed hides the redundant
 * "task «title»" subject, since every entry is about that one task.
 */
const props = defineProps<{
  loader: (params: ActivityQuery, signal?: AbortSignal) => Promise<Paginated<ActivityLog>>;
  filters?: ActivityQuery;
  context?: "task" | "board" | "global";
  /** Rows open the task, table or project they are about. */
  linkable?: boolean;
}>();

const { t: $t } = useI18n();
const { fmt, dayjs } = useDates();
const logs = ref<ActivityLog[]>([]);
const cursor = ref<string | null>(null);
const request = useRequest();
const loading = request.loading;

async function fetch(reset: boolean): Promise<void> {
  const page = await request.run((signal) => props.loader({ ...props.filters, cursor: reset ? undefined : (cursor.value ?? undefined) }, signal));
  if (!page) return;
  logs.value = reset ? page.data : [...logs.value, ...page.data];
  cursor.value = page.meta?.next_cursor ?? null;
}

function dayLabel(value: string): string {
  const d = dayjs(value);
  if (d.isSame(dayjs(), "day")) return $t("activity.today");
  if (d.isSame(dayjs().subtract(1, "day"), "day")) return $t("activity.yesterday");
  return fmt.value.dayLong(value);
}

// Entries arrive newest-first; keep that order within each day group.
const groups = computed(() => {
  const out: { key: string; label: string; items: ActivityLog[] }[] = [];
  for (const log of logs.value) {
    const key = dayjs(log.created_at).format("YYYY-MM-DD");
    let group = out[out.length - 1];
    if (!group || group.key !== key) {
      group = { key, label: dayLabel(log.created_at), items: [] };
      out.push(group);
    }
    group.items.push(log);
  }
  return out;
});

watch(() => [props.loader, props.filters], () => void fetch(true), { immediate: true, deep: true });

defineExpose({ reload: () => fetch(true) });
</script>

<template>
  <div>
    <div v-if="loading && !logs.length" class="flex flex-col gap-4 py-3">
      <div v-for="i in 4" :key="i" class="flex gap-3">
        <PtSkeleton class="size-8 shrink-0 rounded-full" />
        <div class="flex-1 space-y-1.5 pt-1"><PtSkeleton class="h-3.5 w-2/3" /><PtSkeleton class="h-3 w-24" /></div>
      </div>
    </div>

    <PtEmpty v-else-if="!logs.length" :icon="Activity01Icon" :title="$t('activity.empty')" />

    <div v-else class="flex flex-col gap-5">
      <section v-for="group in groups" :key="group.key">
        <h3 class="mb-3 flex items-center gap-2 text-[11px] font-bold tracking-wide text-subtle uppercase">
          {{ group.label }}
          <span class="h-px flex-1 bg-line/70" />
        </h3>
        <!-- The rail runs behind the nodes; each node's ring masks it into separate dots. -->
        <ul class="relative">
          <span class="pointer-events-none absolute top-3 bottom-3 start-4 w-px -translate-x-1/2 bg-line rtl:translate-x-1/2" aria-hidden="true" />
          <ActivityItem
            v-for="(log, i) in group.items"
            :key="log.id"
            v-stagger="i"
            :log="log"
            :show-context="context !== 'task'"
            :hide-subject="context === 'task'"
            :linkable="linkable"
          />
        </ul>
      </section>

      <div v-if="cursor" class="flex justify-center pt-1">
        <PtButton variant="secondary" size="sm" :loading="loading" @click="fetch(false)">{{ $t("activity.loadMore") }}</PtButton>
      </div>
    </div>
  </div>
</template>
