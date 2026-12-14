<script setup lang="ts">
import { ref } from "vue";
import { Cancel01Icon, Search01Icon } from "@hugeicons/core-free-icons";
import PtIcon from "./PtIcon.vue";

/** Rounded search input with a clear button; Escape clears it too. */
defineProps<{ placeholder?: string; size?: "sm" | "md" }>();
const model = defineModel<string>({ required: true });
const input = ref<HTMLInputElement | null>(null);

function clear(): void {
  model.value = "";
  input.value?.focus();
}
</script>

<template>
  <div class="relative">
    <PtIcon :icon="Search01Icon" :size="16" class="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-subtle" />
    <input
      ref="input"
      v-model="model"
      type="search"
      enterkeyhint="search"
      autocomplete="off"
      class="pt-field w-full rounded-full bg-surface py-2 ps-10 pe-10 [&::-webkit-search-cancel-button]:hidden"
      :class="size === 'sm' ? 'h-9' : 'h-10'"
      :placeholder="placeholder"
      :aria-label="placeholder"
      @keydown.esc="model && (clear(), $event.stopPropagation())"
    />
    <Transition enter-active-class="transition duration-150" enter-from-class="opacity-0 scale-75" leave-active-class="transition duration-100" leave-to-class="opacity-0 scale-75">
      <button
        v-if="model"
        type="button"
        class="absolute end-1.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-muted transition hover:bg-surface-3 hover:text-fg"
        :aria-label="$t('common.clear')"
        @click="clear"
      >
        <PtIcon :icon="Cancel01Icon" :size="15" />
      </button>
    </Transition>
  </div>
</template>
