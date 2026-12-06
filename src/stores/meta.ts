import { defineStore } from "pinia";
import { ref } from "vue";
import { labelsApi, metaApi } from "@/api/endpoints";
import type { Label, Meta } from "@/types/models";

/** Reference data fetched once per session: palette, icons, labels. */
export const useMetaStore = defineStore("meta", () => {
  const meta = ref<Meta | null>(null);
  const labels = ref<Label[]>([]);

  async function load(force = false): Promise<void> {
    if (meta.value && !force) return;
    const [m, l] = await Promise.all([metaApi.get(), labelsApi.list()]);
    meta.value = m;
    labels.value = l;
  }

  async function reloadLabels(): Promise<void> {
    labels.value = await labelsApi.list();
  }

  // Fallback swatches used when the backend's /meta omits `colors` (so color
  // pickers are never empty and project/table/task creation isn't blocked).
  const DEFAULT_PALETTE = ["#326899", "#2F7FD0", "#22A06B", "#E8962E", "#D1495B", "#8B6CF0", "#0EA5A4", "#53AEFF", "#64748B", "#A8A29E"];
  const palette = (): string[] => {
    const fromMeta = Object.values(meta.value?.colors ?? {});
    return fromMeta.length ? fromMeta : DEFAULT_PALETTE;
  };

  /** Drop everything (called on sign-out). */
  function reset(): void {
    meta.value = null;
    labels.value = [];
  }

  return { meta, labels, load, reloadLabels, palette, reset };
});
