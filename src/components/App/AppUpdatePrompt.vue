<script setup lang="ts">
import { onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { useConfirm } from "@/composables/useConfirm";
import { useToast } from "@/composables/useToast";
import { checkForAndroidUpdate, installAndroidUpdate } from "@/services/appUpdate";

/** On the Android app, offers an optional update when the server has a newer build. */
const { t } = useI18n();
const { confirm } = useConfirm();
const toast = useToast();

onMounted(async () => {
  const release = await checkForAndroidUpdate();
  if (!release) return;

  try {
    await confirm({
      title: t("appUpdate.title"),
      message: t("appUpdate.message", { version: release.version_name ?? "" }),
      confirmLabel: t("appUpdate.update"),
      action: "update",
      run: () => installAndroidUpdate(release),
    });
  } catch (error) {
    // The confirm dialog rejects if installAndroidUpdate throws. Ignore the
    // user dismissing the Android share sheet; surface a real download failure.
    const message = error instanceof Error ? error.message.toLowerCase() : "";
    if (message.includes("cancel") || message.includes("abort")) return;
    toast.error(t("appUpdate.failed"));
  }
});
</script>

<template><span class="hidden" /></template>
