import { computed, ref, watch, type Ref } from "vue";
import { useEventListener } from "@vueuse/core";

const MIN = 1;
const MAX = 6;
const DOUBLE_TAP_MS = 300;

/**
 * Zoom and pan for one picture in a full-screen viewer.
 * - Mouse wheel / trackpad: zoom around the pointer.
 * - Two fingers: pinch around the fingers' midpoint (and pan while pinching).
 * - One finger or mouse drag while zoomed: pan, kept inside the picture.
 * - Double tap / double click: toggle 1× ↔ 2.5× at that point.
 * The `stage` must own touch gestures (`touch-action: none`); `zoomed` tells the
 * caller to ignore swipe-to-next while the picture is enlarged.
 */
export function usePanZoom(stage: Ref<HTMLElement | null>, target: Ref<HTMLElement | null>) {
  const scale = ref(1);
  const x = ref(0);
  const y = ref(0);
  const gesturing = ref(false);
  const zoomed = computed(() => scale.value > 1.01);

  const style = computed(() => ({
    transform: `translate3d(${x.value}px, ${y.value}px, 0) scale(${scale.value})`,
    transformOrigin: "center center",
    transition: gesturing.value ? "opacity 0.2s" : "transform 0.22s cubic-bezier(0.2, 0.9, 0.25, 1), opacity 0.2s",
    cursor: zoomed.value ? (gesturing.value ? "grabbing" : "grab") : "zoom-in",
    willChange: "transform",
  }));

  function reset(): void {
    scale.value = 1;
    x.value = 0;
    y.value = 0;
  }

  /** Keep the picture covering the stage: no panning past its edges. */
  function clamp(): void {
    const el = target.value;
    const box = stage.value?.getBoundingClientRect();
    if (!el || !box) return;
    const w = el.offsetWidth * scale.value;
    const h = el.offsetHeight * scale.value;
    const maxX = Math.max(0, (w - box.width) / 2);
    const maxY = Math.max(0, (h - box.height) / 2);
    x.value = Math.min(maxX, Math.max(-maxX, x.value));
    y.value = Math.min(maxY, Math.max(-maxY, y.value));
  }

  /** Zoom to `next`, keeping the screen point (clientX, clientY) still. */
  function zoomAt(next: number, clientX: number, clientY: number): void {
    const el = target.value;
    if (!el) return;
    const clamped = Math.min(MAX, Math.max(MIN, next));
    const box = stage.value?.getBoundingClientRect();
    if (!box) return;
    // Untransformed centre from layout (offset* ignore transforms; the stage is the offset parent).
    const cx = box.left + el.offsetLeft + el.offsetWidth / 2;
    const cy = box.top + el.offsetTop + el.offsetHeight / 2;
    const px = clientX - cx;
    const py = clientY - cy;
    const ratio = clamped / scale.value;
    x.value = px - (px - x.value) * ratio;
    y.value = py - (py - y.value) * ratio;
    scale.value = clamped;
    if (clamped === MIN) {
      x.value = 0;
      y.value = 0;
    }
    clamp();
  }

  /* ---------- wheel ---------- */

  useEventListener(
    stage,
    "wheel",
    (event: WheelEvent) => {
      if (!target.value) return;
      event.preventDefault();
      // Trackpad pinch arrives as ctrl+wheel with small deltas; mouse wheels give ~100.
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      const factor = Math.exp(-delta * (event.ctrlKey ? 0.01 : 0.0025));
      gesturing.value = true;
      zoomAt(scale.value * factor, event.clientX, event.clientY);
      requestAnimationFrame(() => (gesturing.value = false));
    },
    { passive: false },
  );

  /* ---------- pointers: pan, pinch, double tap ---------- */

  const pointers = new Map<number, { x: number; y: number }>();
  let pinch: { dist: number; scale: number; midX: number; midY: number } | null = null;
  let pan: { x: number; y: number; startX: number; startY: number } | null = null;
  let lastTap = { time: 0, x: 0, y: 0 };
  // Set once a gesture used two fingers, so the viewer's swipe-to-next ignores it.
  let multiTouch = false;

  const distance = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const midpoint = () => {
    const [a, b] = [...pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };

  useEventListener(stage, "pointerdown", (event: PointerEvent) => {
    if (!target.value || (event.pointerType === "mouse" && event.button !== 0)) return;
    // Let buttons on the stage (prev / next) work normally.
    if ((event.target as HTMLElement).closest("button, a")) return;
    if (!pointers.size) multiTouch = false;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    gesturing.value = true;
    if (pointers.size === 2) {
      multiTouch = true;
      const mid = midpoint();
      pinch = { dist: distance(), scale: scale.value, midX: mid.x, midY: mid.y };
      pan = null;
    } else if (pointers.size === 1) {
      pan = { x: x.value, y: y.value, startX: event.clientX, startY: event.clientY };
    }
  });

  useEventListener(stage, "pointermove", (event: PointerEvent) => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch && pointers.size >= 2) {
      const mid = midpoint();
      // Follow the fingers' midpoint, then scale around it.
      x.value += mid.x - pinch.midX;
      y.value += mid.y - pinch.midY;
      pinch.midX = mid.x;
      pinch.midY = mid.y;
      zoomAt(pinch.scale * (distance() / pinch.dist), mid.x, mid.y);
    } else if (pan && zoomed.value) {
      x.value = pan.x + (event.clientX - pan.startX);
      y.value = pan.y + (event.clientY - pan.startY);
      clamp();
    }
  });

  function end(event: PointerEvent): void {
    if (!pointers.has(event.pointerId)) return;
    const moved = pan ? Math.hypot(event.clientX - pan.startX, event.clientY - pan.startY) : Infinity;
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 1) {
      // One finger left after a pinch: keep panning from here.
      const [p] = [...pointers.values()];
      pan = { x: x.value, y: y.value, startX: p.x, startY: p.y };
      return;
    }
    pan = null;
    gesturing.value = false;
    if (scale.value < 1.05) reset();

    // Double tap (touch / pen; mouse uses dblclick below).
    if (event.type === "pointerup" && event.pointerType !== "mouse" && moved < 10) {
      const now = Date.now();
      if (now - lastTap.time < DOUBLE_TAP_MS && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 30) {
        toggle(event.clientX, event.clientY);
        lastTap = { time: 0, x: 0, y: 0 };
      } else lastTap = { time: now, x: event.clientX, y: event.clientY };
    }
  }
  useEventListener(stage, "pointerup", end);
  useEventListener(stage, "pointercancel", end);
  // No pointer capture (it would retarget clicks to the stage): a mouse leaving the stage ends the drag.
  useEventListener(stage, "pointerleave", (event: PointerEvent) => event.pointerType === "mouse" && end(event));

  useEventListener(stage, "dblclick", (event: MouseEvent) => {
    if ((event.target as HTMLElement).closest("button, a")) return;
    toggle(event.clientX, event.clientY);
  });

  function toggle(clientX: number, clientY: number): void {
    if (zoomed.value) reset();
    else zoomAt(2.5, clientX, clientY);
  }

  // A new picture starts at 1×.
  watch(target, reset);

  return {
    style,
    zoomed,
    /** True while zoomed or right after a pinch: not a swipe to the next picture. */
    blocksSwipe: () => zoomed.value || multiTouch,
    reset,
    zoomIn: () => zoomCentered(scale.value * 1.5),
    zoomOut: () => zoomCentered(scale.value / 1.5),
    scale,
  };

  function zoomCentered(next: number): void {
    const box = stage.value?.getBoundingClientRect();
    if (!box) return;
    zoomAt(next, box.left + box.width / 2, box.top + box.height / 2);
  }
}
