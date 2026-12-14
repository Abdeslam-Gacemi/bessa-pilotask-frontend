import { onMounted, ref, type Ref } from "vue";
import { useEventListener, useResizeObserver } from "@vueuse/core";

/**
 * Minimum height that lets `target` reach the bottom of the viewport (above
 * the page's bottom padding, which clears the phone's floating nav bar), so a
 * short element such as a kanban strip still fills the screen. Recomputed
 * when the window or the content above it changes size.
 */
export function useFillHeight(target: Ref<HTMLElement | null>) {
  const minHeight = ref<string | undefined>(undefined);

  function measure(): void {
    const el = target.value;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const main = el.closest("main");
    const bottom = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0;
    const height = Math.floor(window.innerHeight - top - bottom);
    minHeight.value = height > 0 ? `${height}px` : undefined;
  }

  onMounted(() => {
    measure();
    // Again once the page's enter transition (which shifts it) has settled.
    setTimeout(measure, 400);
  });
  useEventListener(window, "resize", measure, { passive: true });
  // Headers above can wrap or grow (filters, chips): follow the page's size.
  useResizeObserver(typeof document === "undefined" ? null : document.body, measure);

  return minHeight;
}
