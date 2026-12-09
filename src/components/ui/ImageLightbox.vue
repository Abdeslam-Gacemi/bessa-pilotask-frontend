<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { onKeyStroke, useSwipe } from "@vueuse/core";
import { ArrowLeft01Icon, ArrowRight01Icon, Cancel01Icon, LinkSquare02Icon } from "@hugeicons/core-free-icons";
import PtIcon from "@/components/ui/PtIcon.vue";
import { useOverlay } from "@/composables/useOverlay";
import { useImageLightbox } from "@/composables/useImageLightbox";

/**
 * App-wide viewer for inline pictures in rendered descriptions and comments:
 * click an image to enlarge it, swipe / arrows to move between the images in
 * the same block, Esc or Back to close. Attachments use AttachmentViewer.
 */
const { t } = useI18n();
const { state, setIndex, close } = useImageLightbox();

// A local ref mirrors the shared flag so the overlay stack (z-index, Back, Esc) tracks it.
const open = ref(state.open);
watch(() => state.open, (value) => (open.value = value));
const { zIndex } = useOverlay(open, close);

const current = computed(() => state.items[state.index]);
const many = computed(() => state.items.length > 1);
const loaded = ref(false);
watch(current, () => (loaded.value = false));

const rtl = () => document.documentElement.dir === "rtl";
function go(step: number): void {
  if (!many.value) return;
  setIndex((state.index + step + state.items.length) % state.items.length);
}

onKeyStroke("Escape", () => state.open && close());
onKeyStroke("ArrowRight", () => state.open && go(rtl() ? -1 : 1));
onKeyStroke("ArrowLeft", () => state.open && go(rtl() ? 1 : -1));

const stage = ref<HTMLElement | null>(null);
const { direction, lengthX } = useSwipe(stage, {
  threshold: 40,
  onSwipeEnd: () => {
    if (Math.abs(lengthX.value) < 60) return;
    const forward = direction.value === "left";
    go(forward !== rtl() ? 1 : -1);
  },
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="state.open && current"
      class="fixed inset-0 flex flex-col bg-black/92 text-white backdrop-blur-sm"
      :style="{ zIndex: zIndex + 1 }"
      role="dialog"
      aria-modal="true"
      :aria-label="current.alt || t('attachments.preview')"
    >
      <header class="flex items-center gap-2 px-3 pt-[max(.75rem,env(safe-area-inset-top))] pb-2">
        <button type="button" class="grid size-11 place-items-center rounded-full hover:bg-white/10" :aria-label="t('attachments.close')" @click="close">
          <PtIcon :icon="Cancel01Icon" :size="22" />
        </button>
        <div class="min-w-0 flex-1">
          <p v-if="current.alt" class="truncate text-sm font-bold">{{ current.alt }}</p>
          <p v-if="many" class="text-xs text-white/60 tabular-nums">{{ t("attachments.of", { index: state.index + 1, total: state.items.length }) }}</p>
        </div>
        <a
          :href="current.src"
          target="_blank"
          rel="noopener noreferrer"
          class="grid size-11 place-items-center rounded-full hover:bg-white/10"
          :aria-label="t('attachments.open')"
          :title="t('attachments.open')"
        >
          <PtIcon :icon="LinkSquare02Icon" :size="20" />
        </a>
      </header>

      <div ref="stage" class="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <img
          :key="current.src"
          :src="current.src"
          :alt="current.alt"
          class="max-h-full max-w-full select-none object-contain transition-opacity duration-200"
          :class="loaded ? 'opacity-100' : 'opacity-0'"
          draggable="false"
          @load="loaded = true"
        />
        <span v-if="!loaded" class="absolute size-10 animate-spin rounded-full border-4 border-white/25 border-t-white" />

        <template v-if="many">
          <button
            type="button"
            class="absolute start-3 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 hover:bg-white/20 md:grid"
            :aria-label="t('attachments.previous')"
            @click="go(-1)"
          >
            <PtIcon :icon="ArrowLeft01Icon" :size="24" class="rtl:-scale-x-100" />
          </button>
          <button
            type="button"
            class="absolute end-3 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 hover:bg-white/20 md:grid"
            :aria-label="t('attachments.next')"
            @click="go(1)"
          >
            <PtIcon :icon="ArrowRight01Icon" :size="24" class="rtl:-scale-x-100" />
          </button>
        </template>
      </div>
    </div>
  </Teleport>
</template>
