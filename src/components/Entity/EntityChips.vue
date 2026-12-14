<script setup lang="ts">
import { computed, ref } from "vue";
import PtPopover from "@/components/ui/PtPopover.vue";
import EntityBadge from "./EntityBadge.vue";
import type { Entity } from "@/types/models";

/**
 * A user's entities on one tidy line: the first few as chips, the rest behind a
 * "+n" chip that opens the full list. `onInk` styles them for the dark profile card.
 */
const props = withDefaults(
  defineProps<{ entities: Pick<Entity, "id" | "name" | "color">[]; max?: number; onInk?: boolean; align?: "start" | "end"; nowrap?: boolean }>(),
  { max: 2, onInk: false, align: "start" },
);

const open = ref(false);
// Wrapping lists never hide a single entity behind "+1"; one-line lists keep to `max`.
const shown = computed(() =>
  props.entities.length <= props.max + (props.nowrap ? 0 : 1) ? props.entities : props.entities.slice(0, props.max),
);
const hidden = computed(() => props.entities.length - shown.value.length);
</script>

<template>
  <span class="inline-flex min-w-0 items-center gap-1" :class="[align === 'end' && 'justify-end', nowrap ? 'flex-nowrap' : 'flex-wrap']">
    <template v-for="entity in shown" :key="entity.id">
      <span v-if="onInk" class="inline-block max-w-48 truncate rounded-full bg-on-ink/12 px-2.5 py-0.5 text-[11px] font-bold">{{ entity.name }}</span>
      <EntityBadge v-else :entity="entity" />
    </template>

    <PtPopover v-if="hidden > 0" v-model="open" :align="align" width="18rem">
      <template #trigger="{ toggle }">
        <button
          type="button"
          class="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums transition"
          :class="onInk ? 'bg-on-ink/20 hover:bg-on-ink/30' : 'bg-surface-3 py-1 text-fg hover:bg-line'"
          :aria-label="$t('entities.showAll', { n: entities.length })"
          :aria-expanded="open"
          @click.stop="toggle"
        >
          +{{ hidden }}
        </button>
      </template>
      <p class="pt-label px-2 pt-1 pb-2">{{ $t("entities.title") }} · {{ entities.length }}</p>
      <div class="flex max-h-72 flex-wrap gap-1.5 overflow-y-auto px-1.5 pb-1.5">
        <EntityBadge v-for="entity in entities" :key="entity.id" :entity="entity" class="max-w-full" />
      </div>
    </PtPopover>
  </span>
</template>
