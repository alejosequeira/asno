"use client";

import type { Store } from "@/lib/store";
import { dueLabel, today } from "@/lib/dates";
import { projectFamily } from "@/lib/view";
import { PRIORITY_LABEL, type Priority, type Task } from "@/lib/types";
import { DueBadge, PriorityDot, PRIORITY_COLOR } from "./ui";

interface Group {
  key: string;
  label: string;
  color?: string;
  tasks: Task[];
}

export default function TaskList({
  tasks,
  store,
  selectedId,
  onSelect,
  showProject,
  groupByProject,
  byDate,
}: {
  tasks: Task[];
  store: Store;
  selectedId: string | null;
  onSelect: (id: string) => void;
  showProject: boolean;
  groupByProject: string | null;
  byDate: boolean;
}) {
  if (tasks.length === 0) {
    return <p className="muted text-sm py-10 text-center">Nada pendiente acá. 🎉</p>;
  }

  let groups: Group[];
  if (groupByProject) {
    const fam = projectFamily(groupByProject, store.projects);
    const order = [groupByProject, ...store.projects.filter((p) => fam.has(p.id) && p.id !== groupByProject).map((p) => p.id)];
    groups = order
      .map((pid) => ({
        key: pid,
        label: pid === groupByProject ? "" : `↳ ${store.projectById.get(pid)?.name ?? ""}`,
        tasks: tasks.filter((t) => t.project_id === pid),
      }))
      .filter((g) => g.tasks.length);
  } else if (byDate) {
    const t0 = today();
    const sorted = [...tasks].sort((a, b) => (a.due_date! < b.due_date! ? -1 : a.due_date! > b.due_date! ? 1 : a.priority - b.priority));
    const map = new Map<string, Group>();
    for (const t of sorted) {
      const key = t.due_date! < t0 ? "overdue" : t.due_date!;
      const label = key === "overdue" ? "Vencidos" : capitalize(dueLabel(t.due_date!).text);
      if (!map.has(key)) map.set(key, { key, label, color: key === "overdue" ? "var(--high)" : undefined, tasks: [] });
      map.get(key)!.tasks.push(t);
    }
    groups = [...map.values()];
  } else {
    groups = ([1, 2, 3] as Priority[])
      .map((p) => ({
        key: String(p),
        label: PRIORITY_LABEL[p],
        color: PRIORITY_COLOR[p],
        tasks: tasks.filter((t) => t.priority === p),
      }))
      .filter((g) => g.tasks.length);
  }

  return (
    <div className="space-y-5">
      {groups.map((g) => (
        <div key={g.key}>
          {g.label && (
            <div className="text-xs font-semibold uppercase tracking-wide mb-1 px-1" style={{ color: g.color ?? "var(--muted)" }}>
              {g.label} <span className="muted font-normal">{g.tasks.length}</span>
            </div>
          )}
          <ul className="panel border line rounded-xl divide-y divide-[var(--line)] overflow-hidden">
            {g.tasks.map((t) => (
              <TaskRow
                key={t.id}
                task={t}
                store={store}
                selected={t.id === selectedId}
                onSelect={() => onSelect(t.id)}
                showProject={showProject}
              />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function TaskRow({
  task,
  store,
  selected,
  onSelect,
  showProject,
}: {
  task: Task;
  store: Store;
  selected: boolean;
  onSelect: () => void;
  showProject: boolean;
}) {
  const subs = store.tasks.filter((s) => s.parent_task_id === task.id);
  const subsDone = subs.filter((s) => s.done).length;
  const comments = task.comments?.[0]?.count ?? 0;
  const project = task.project_id ? store.projectById.get(task.project_id) : undefined;
  const parent = project?.parent_id ? store.projectById.get(project.parent_id) : undefined;

  return (
    <li
      className="flex items-start gap-3 px-3 py-2.5 cursor-pointer"
      style={selected ? { background: "var(--accent-soft)" } : undefined}
      onClick={onSelect}
    >
      <input
        type="checkbox"
        className="check mt-0.5"
        checked={task.done}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => store.updateTask(task.id, { done: e.target.checked })}
        aria-label="Completar"
      />
      <div className="flex-1 min-w-0">
        <div className={`flex items-center gap-2 ${task.done ? "line-through muted" : ""}`}>
          <PriorityDot p={task.priority} />
          <span className="truncate">{task.title}</span>
        </div>
        {(showProject && project) || subs.length || comments || task.notes ? (
          <div className="flex flex-wrap gap-x-3 text-xs muted mt-0.5 pl-4">
            {showProject && project && (
              <span>
                # {parent ? `${parent.name} › ` : ""}
                {project.name}
              </span>
            )}
            {subs.length > 0 && (
              <span>
                ☑ {subsDone}/{subs.length}
              </span>
            )}
            {comments > 0 && <span>💬 {comments}</span>}
            {task.notes && <span>📝</span>}
          </div>
        ) : null}
      </div>
      {task.due_date && !task.done && <DueBadge date={task.due_date} />}
    </li>
  );
}
