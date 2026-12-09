import { reactive, readonly } from "vue";

/** A picture shown full-screen: just a source and its description. */
export interface LightboxImage {
  src: string;
  alt?: string;
}

const state = reactive({
  open: false,
  items: [] as LightboxImage[],
  index: 0,
});

/** Open the full-screen viewer on a set of pictures, starting at `index`. */
export function openImageLightbox(items: LightboxImage[], index = 0): void {
  if (!items.length) return;
  state.items = items;
  state.index = Math.min(Math.max(index, 0), items.length - 1);
  state.open = true;
}

export function closeImageLightbox(): void {
  state.open = false;
}

/** Shared lightbox state for the single <ImageLightbox> mounted in the app shell. */
export function useImageLightbox() {
  return {
    state: readonly(state),
    setIndex: (i: number) => (state.index = i),
    close: closeImageLightbox,
  };
}
