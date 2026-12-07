import { addDays, today } from "./dates";
import type { Area, Project, Task } from "./types";

export type View =
  | { kind: "inbox" }
  | { kind: "high" }
  | { kind: "upcoming" }
  | { kind: "all" }
  | { kind: "area"; area: Area }
  | { kind: "project"; id: string };

export function sameView(a: View, b: View): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "area" && b.kind === "area") return a.area === b.area;
  if (a.kind === "project" && b.kind === "project") return a.id === b.id;
  return true;
}

/** Un proyecto y todos sus componentes (hijos, nietos…). */
export function projectFamily(rootId: string, projects: Project[]): Set<string> {
  const ids = new Set([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const p of projects) {
      if (p.parent_id && ids.has(p.parent_id) && !ids.has(p.id)) {
        ids.add(p.id);
        grew = true;
      }
    }
  }
  return ids;
}

export function tasksForView(
  view: View,
  tasks: Task[],
  projects: Project[],
  areaOf: (t: Task) => Area | null
): Task[] {
  const top = tasks.filter((t) => !t.parent_task_id);
  const archived = new Set(projects.filter((p) => p.archived).map((p) => p.id));
  const live = top.filter((t) => !t.project_id || !archived.has(t.project_id));
  switch (view.kind) {
    case "inbox":
      return live.filter((t) => !t.project_id);
    case "high":
      return live.filter((t) => t.priority === 1);
    case "upcoming": {
      const limit = addDays(today(), 7);
      return live.filter((t) => t.due_date && t.due_date <= limit);
    }
    case "all":
      return live;
    case "area":
      return live.filter((t) => areaOf(t) === view.area);
    case "project": {
      const fam = projectFamily(view.id, projects);
      return top.filter((t) => t.project_id && fam.has(t.project_id));
    }
  }
}

/** Orden: prioridad, luego fecha (las que tienen fecha primero), luego creación. */
export function sortTasks(a: Task, b: Task): number {
  if (a.priority !== b.priority) return a.priority - b.priority;
  if (a.due_date !== b.due_date) {
    if (!a.due_date) return 1;
    if (!b.due_date) return -1;
    return a.due_date < b.due_date ? -1 : 1;
  }
  return a.created_at < b.created_at ? -1 : 1;
}
