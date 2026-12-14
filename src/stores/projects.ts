import { defineStore } from "pinia";
import { ref } from "vue";
import { projectsApi } from "@/api/endpoints";
import type { Project } from "@/types/models";

/** Projects (with their tables) for navigation and pickers. */
export const useProjectsStore = defineStore("projects", () => {
  const projects = ref<Project[]>([]);
  const loaded = ref(false);
  // Latest-wins: overlapping loads can resolve out of order, so an older
  // response must never overwrite a newer one (stale list until refresh).
  let token = 0;
  // Writes made while a load is in flight: its response predates them, so
  // they are replayed on top of it (else a new project vanishes until refresh).
  let touched = new Map<number, Project | null>();

  /** One row per id (ids can arrive as strings from some endpoints). */
  const dedupe = (list: Project[]) => {
    const seen = new Set<number>();
    return list.filter((p) => {
      const id = Number(p.id);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  };

  async function load(force = false): Promise<Project[]> {
    if (loaded.value && !force) return projects.value;
    const mine = ++token;
    touched = new Map();
    const result = await projectsApi.list();
    if (mine === token) {
      let list = dedupe(result);
      touched.forEach((project, id) => {
        if (!project) list = list.filter((p) => Number(p.id) !== id);
        else if (!list.some((p) => Number(p.id) === id)) list = [project, ...list];
      });
      projects.value = list;
      loaded.value = true;
    }
    return projects.value;
  }

  function upsert(project: Project): void {
    const id = Number(project.id);
    const index = projects.value.findIndex((p) => Number(p.id) === id);
    if (index === -1) projects.value = [project, ...projects.value];
    else projects.value = projects.value.map((p, i) => (i === index ? { ...p, ...project, boards: project.boards?.length ? project.boards : p.boards } : p));
    touched.set(id, projects.value.find((p) => Number(p.id) === id) ?? project);
  }

  function remove(id: number): void {
    projects.value = projects.value.filter((p) => Number(p.id) !== Number(id));
    touched.set(Number(id), null);
  }

  const boards = () => projects.value.flatMap((p) => (p.boards ?? []).map((b) => ({ ...b, project: p })));

  /** Drop everything (called on sign-out, so the next person starts clean). */
  function reset(): void {
    projects.value = [];
    loaded.value = false;
  }

  return { projects, loaded, load, upsert, remove, boards, reset };
});
