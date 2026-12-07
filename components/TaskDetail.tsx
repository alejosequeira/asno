"use client";

import { useEffect, useState } from "react";
import type { Store } from "@/lib/store";
import { timeAgo } from "@/lib/dates";
import { AREA_LABEL, type Area, type Comment, type Project, type Task } from "@/lib/types";
import { extractLinks, Linkified, PrioritySelect } from "./ui";

export default function TaskDetail({
  task,
  store,
  onClose,
  onOpen,
}: {
  task: Task;
  store: Store;
  onClose: () => void;
  onOpen: (id: string) => void;
}) {
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes);
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [newComment, setNewComment] = useState("");
  const [newSub, setNewSub] = useState("");

  useEffect(() => {
    store.loadComments(task.id).then(setComments);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id]);

  const parentTask = task.parent_task_id ? store.tasks.find((t) => t.id === task.parent_task_id) : undefined;
  const subs = store.tasks.filter((t) => t.parent_task_id === task.id);
  const links = extractLinks(notes);
  const area = store.areaOf(task) ?? "work";

  function saveTitle() {
    const v = title.trim();
    if (v && v !== task.title) store.updateTask(task.id, { title: v });
    else setTitle(task.title);
  }

  function saveNotes() {
    if (notes !== task.notes) store.updateTask(task.id, { notes });
  }

  async function addSub(e: React.FormEvent) {
    e.preventDefault();
    const v = newSub.trim();
    if (!v) return;
    setNewSub("");
    await store.addTask({
      title: v,
      parent_task_id: task.id,
      project_id: task.project_id,
      area,
      priority: task.priority,
    });
  }

  async function addComment(e: React.FormEvent) {
    e.preventDefault();
    const v = newComment.trim();
    if (!v) return;
    setNewComment("");
    const c = await store.addComment(task.id, v);
    if (c) setComments((cs) => [...(cs ?? []), c]);
  }

  function changeProject(value: string) {
    if (value.startsWith("area:")) {
      store.updateTask(task.id, { project_id: null, area: value.slice(5) as Area });
    } else {
      const p = store.projectById.get(value);
      store.updateTask(task.id, { project_id: value, area: p?.area ?? area });
    }
  }

  return (
    <div className="p-5 space-y-5">
      <div className="flex items-center gap-2 text-sm">
        {parentTask ? (
          <button className="muted underline truncate" onClick={() => onOpen(parentTask.id)}>
            ← {parentTask.title}
          </button>
        ) : (
          <span className="muted">Pendiente</span>
        )}
        <span className="flex-1" />
        <button
          className="muted hover:underline"
          onClick={() => {
            if (confirm(`¿Borrar "${task.title}"${subs.length ? " y sus subtareas" : ""}?`)) {
              store.deleteTask(task.id);
              parentTask ? onOpen(parentTask.id) : onClose();
            }
          }}
        >
          Borrar
        </button>
        <button className="btn !px-2.5" onClick={onClose} aria-label="Cerrar">
          ✕
        </button>
      </div>

      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          className="check mt-2"
          checked={task.done}
          onChange={(e) => store.updateTask(task.id, { done: e.target.checked })}
        />
        <textarea
          className={`flex-1 bg-transparent outline-none text-lg font-semibold resize-none ${task.done ? "line-through muted" : ""}`}
          rows={Math.max(1, Math.ceil(title.length / 32))}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={saveTitle}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              (e.target as HTMLTextAreaElement).blur();
            }
          }}
        />
      </div>

      <div className="grid grid-cols-[90px_1fr] gap-y-3 items-center text-sm">
        <span className="muted">Prioridad</span>
        <div>
          <PrioritySelect value={task.priority} onChange={(p) => store.updateTask(task.id, { priority: p })} />
        </div>

        <span className="muted">Fecha</span>
        <div className="flex items-center gap-2">
          <input
            type="date"
            className="field !w-auto !py-1"
            value={task.due_date ?? ""}
            onChange={(e) => store.updateTask(task.id, { due_date: e.target.value || null })}
          />
          {task.due_date && (
            <button className="muted underline text-xs" onClick={() => store.updateTask(task.id, { due_date: null })}>
              quitar
            </button>
          )}
        </div>

        <span className="muted">Proyecto</span>
        <select
          className="field !py-1"
          value={task.project_id ?? `area:${area}`}
          onChange={(e) => changeProject(e.target.value)}
          disabled={!!parentTask}
          title={parentTask ? "Las subtareas siguen el proyecto de su pendiente" : undefined}
        >
          {(["work", "personal"] as Area[]).map((a) => (
            <optgroup key={a} label={AREA_LABEL[a]}>
              <option value={`area:${a}`}>Sin proyecto ({AREA_LABEL[a]})</option>
              {projectOptions(store.projects, a)}
            </optgroup>
          ))}
        </select>
      </div>

      <div>
        <div className="text-xs font-semibold uppercase tracking-wide muted mb-1.5">Notas</div>
        <textarea
          className="field text-sm min-h-24"
          placeholder="Detalles, contexto, links…"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={saveNotes}
          rows={Math.min(14, Math.max(3, notes.split("\n").length + 1))}
        />
        {links.length > 0 && (
          <ul className="mt-2 space-y-1 text-sm">
            {links.map((l) => (
              <li key={l} className="flex gap-2">
                <span>🔗</span>
                <Linkified text={l} />
              </li>
            ))}
          </ul>
        )}
      </div>

      {!parentTask && (
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide muted mb-1.5">
            Subtareas {subs.length > 0 && `· ${subs.filter((s) => s.done).length}/${subs.length}`}
          </div>
          <ul className="space-y-1">
            {subs.map((s) => (
              <li key={s.id} className="flex items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  className="check"
                  checked={s.done}
                  onChange={(e) => store.updateTask(s.id, { done: e.target.checked })}
                />
                <button
                  className={`flex-1 text-left truncate hover:underline ${s.done ? "line-through muted" : ""}`}
                  onClick={() => onOpen(s.id)}
                >
                  {s.title}
                </button>
              </li>
            ))}
          </ul>
          <form onSubmit={addSub} className="mt-2">
            <input
              className="field !py-1.5 text-sm"
              placeholder="+ Agregar subtarea"
              value={newSub}
              onChange={(e) => setNewSub(e.target.value)}
            />
          </form>
        </div>
      )}

      <div>
        <div className="text-xs font-semibold uppercase tracking-wide muted mb-1.5">Comentarios</div>
        {comments === null ? (
          <p className="text-sm muted">Cargando…</p>
        ) : (
          <ul className="space-y-3">
            {comments.map((c) => (
              <li key={c.id} className="text-sm group">
                <div className="text-xs muted flex gap-2">
                  <span>{timeAgo(c.created_at)}</span>
                  {c.source === "claude" && <span className="accent">vía Claude</span>}
                  <button
                    className="ml-auto opacity-0 group-hover:opacity-100 underline"
                    onClick={async () => {
                      if (!confirm("¿Borrar este comentario?")) return;
                      await store.deleteComment(task.id, c.id);
                      setComments((cs) => (cs ?? []).filter((x) => x.id !== c.id));
                    }}
                  >
                    borrar
                  </button>
                </div>
                <div className="whitespace-pre-wrap break-words">
                  <Linkified text={c.body} />
                </div>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={addComment} className="mt-3 flex gap-2">
          <input
            className="field !py-1.5 text-sm"
            placeholder="Agregar novedad…"
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
          />
          <button className="btn" disabled={!newComment.trim()}>
            Enviar
          </button>
        </form>
      </div>

      <p className="text-xs muted">
        Creado {timeAgo(task.created_at)}
        {task.done && task.done_at && ` · completado ${timeAgo(task.done_at)}`}
      </p>
    </div>
  );
}

function projectOptions(projects: Project[], area: Area) {
  const live = projects.filter((p) => p.area === area && !p.archived);
  const out: React.ReactNode[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const p of live.filter((x) => x.parent_id === parent)) {
      out.push(
        <option key={p.id} value={p.id}>
          {"  ".repeat(depth * 2)}
          {depth ? "↳ " : "# "}
          {p.name}
        </option>
      );
      walk(p.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}
