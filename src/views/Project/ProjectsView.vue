<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { Add01Icon, Folder01Icon, Search01Icon } from "@hugeicons/core-free-icons";
import PtAvatarStack from "@/components/ui/PtAvatarStack.vue";
import PtButton from "@/components/ui/PtButton.vue";
import PtIconButton from "@/components/ui/PtIconButton.vue";
import PtEmpty from "@/components/ui/PtEmpty.vue";
import PtIcon from "@/components/ui/PtIcon.vue";
import PtProgress from "@/components/ui/PtProgress.vue";
import PtSkeleton from "@/components/ui/PtSkeleton.vue";
import PtSearchField from "@/components/ui/PtSearchField.vue";
import TaskSearchPanel from "@/components/Task/TaskSearchPanel.vue";
import FilterButton from "@/components/Filter/FilterButton.vue";
import ProjectFilterSheet from "@/components/Filter/ProjectFilterSheet.vue";
import { countProjectFilters, emptyProjectFilters, matchProject, uniqueUsers, useFilters } from "@/domain/filters";
import ProjectFormSheet from "@/components/Project/ProjectFormSheet.vue";
import { projectsApi } from "@/api/endpoints";
import { useRequest } from "@/composables/useRequest";
import { useAccess } from "@/composables/useAccess";
import { tableIcon } from "@/plugins/icons";
import { useProjectsStore } from "@/stores/projects";
import { useSessionStore } from "@/stores/session";
import type { Project } from "@/types/models";

const session = useSessionStore();
const store = useProjectsStore();
const projects = ref<Project[]>([]);
const request = useRequest();
const loading = request.loading;
const { filters, reset } = useFilters(emptyProjectFilters);
const archived = computed(() => filters.archived);
const showFilters = ref(false);
const search = ref("");
// From two characters on, the search also looks through every task I can see:
// results come in two groups, projects then tasks.
const searching = computed(() => search.value.trim().length >= 2);
const taskCount = ref<number | null>(null);
const filterCount = computed(() => countProjectFilters(filters));
const visible = computed(() => {
  const q = search.value.trim().toLowerCase();
  return projects.value.filter((p) => matchProject(p, filters) && (!q || p.name.toLowerCase().includes(q)));
});
const access = useAccess();
// Filter by project manager (workspace managers only).
const managers = computed(() => (access.canManage.value ? uniqueUsers(projects.value.map((p) => p.managers)) : []));
const creating = ref(false);

const uniqById = (list: Project[]) => list.filter((p, i) => list.findIndex((x) => Number(x.id) === Number(p.id)) === i);

async function load(): Promise<void> {
  const result = await request.run((signal) => projectsApi.list(archived.value, { signal }));
  if (result) projects.value = uniqById(result);
}

function onSaved(project: Project): void {
  store.upsert({ ...project, boards: [] });
  // Show it at once; the reload below brings the server's counts.
  if (!archived.value) projects.value = uniqById([{ ...project, boards: [] }, ...projects.value]);
  void load();
}

// A project created elsewhere (the "+" menu, another person via live sync) or
// removed lands in the shared store: follow its set of ids.
watch(
  () => store.projects.map((p) => Number(p.id)).sort((a, b) => a - b).join(","),
  (_now, before) => {
    if (before === undefined || archived.value) return;
    void load();
  },
);

const progress = (p: Project) => (p.tasks_count ? Math.round(((p.done_count ?? 0) / p.tasks_count) * 100) : 0);

watch(archived, () => {
  projects.value = [];
  void load();
});
onMounted(() => {
  void load();
  void access.entities.load().catch(() => undefined);
});
</script>

<template>
  <div class="flex flex-col gap-6">
    <header class="flex flex-wrap items-center gap-3">
      <h1 class="order-1 flex-1 text-3xl font-bold lg:flex-none">{{ $t("projects.title") }}</h1>
      <PtIconButton v-if="session.canManage" :icon="Add01Icon" variant="ink" class="order-2 lg:order-3" :label="$t('projects.new')" @click="creating = true" />
      <!-- Own line on phones and tablets; inline, pushed right, on desktop. -->
      <div class="order-3 flex w-full items-center gap-3 lg:order-2 lg:ms-auto lg:w-auto">
        <PtSearchField v-model="search" class="flex-1 lg:w-80 lg:flex-none" :placeholder="$t('projects.searchAll')" />
        <!-- While searching, each result group carries its own filters (below). -->
        <FilterButton v-if="!searching" class="h-10 shrink-0" :count="filterCount" @click="showFilters = true" />
      </div>
    </header>

    <div v-if="loading && !projects.length" class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"><PtSkeleton v-for="i in 6" :key="i" class="h-48" /></div>
    <PtEmpty v-else-if="!projects.length" :icon="Folder01Icon" :title="$t('projects.empty')" :hint="$t('projects.emptyHint')">
      <PtButton v-if="session.canManage" :icon="Add01Icon" @click="creating = true">{{ $t("projects.new") }}</PtButton>
    </PtEmpty>
    <PtEmpty v-else-if="!visible.length && !searching" :icon="Folder01Icon" :title="$t('filters.empty')">
      <PtButton variant="secondary" @click="reset">{{ $t("filters.clearAll") }}</PtButton>
    </PtEmpty>
    <section v-else-if="visible.length" :aria-label="$t('projects.title')">
      <div v-if="searching" class="mb-2 flex items-center gap-2">
        <h2 class="flex-1 text-sm font-bold text-muted">
          {{ $t("projects.title") }} <span class="font-semibold text-subtle tabular-nums">· {{ visible.length }}</span>
        </h2>
        <FilterButton class="h-9 shrink-0" :count="filterCount" @click="showFilters = true" />
      </div>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <RouterLink
          v-for="(project, i) in visible"
          :key="project.id"
          v-stagger="i"
          :to="`/projects/${project.id}`"
          class="pt-card group flex flex-col gap-4 p-5 transition hover:-translate-y-0.5 hover:shadow-float"
          :class="project.archived_at && 'opacity-70'"
        >
          <div class="flex items-start gap-3">
            <span class="grid size-12 shrink-0 place-items-center rounded-2xl text-white shadow-soft" :style="{ background: project.color ?? 'var(--pt-ink)' }">
              <PtIcon :icon="tableIcon(project.icon)" :size="24" />
            </span>
            <div class="min-w-0 flex-1">
              <h2 class="truncate text-lg font-bold">{{ project.name }}</h2>
              <p class="line-clamp-2 text-sm text-muted">{{ project.description || $t("projects.tables", project.boards?.length ?? 0) }}</p>
            </div>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <span v-for="board in project.boards?.slice(0, 4)" :key="board.id" class="pt-chip py-1">
              <span class="size-1.5 rounded-full" :style="{ background: board.color ?? 'var(--pt-subtle)' }" />
              {{ board.name }}
            </span>
          </div>
          <div class="mt-auto">
            <div class="mb-1.5 flex justify-between text-xs font-semibold">
              <span class="text-muted">{{ project.done_count ?? 0 }} / {{ project.tasks_count ?? 0 }}</span>
              <span class="tabular-nums">{{ progress(project) }}%</span>
            </div>
            <PtProgress :value="progress(project)" :color="project.color ?? undefined" />
          </div>
          <PtAvatarStack v-if="project.managers?.length" :users="project.managers" :max="5" />
        </RouterLink>
      </div>
    </section>

    <template v-if="searching && projects.length">
      <TaskSearchPanel v-model:count="taskCount" :query="search" />
      <PtEmpty v-if="!visible.length && taskCount === 0" :icon="Search01Icon" :title="$t('search.noResults', { q: search.trim() })" :hint="$t('search.noResultsHint')">
        <PtButton v-if="filterCount" variant="secondary" @click="reset">{{ $t("filters.clearAll") }}</PtButton>
      </PtEmpty>
    </template>

    <ProjectFormSheet v-model="creating" @saved="onSaved" />
    <ProjectFilterSheet
      v-model="showFilters"
      :filters="filters"
      :users="managers"
      :entities="access.filtersByEntity.value ? access.entities.entities : []"
      :results="visible.length"
      @reset="reset"
    />
  </div>
</template>
