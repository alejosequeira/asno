"use client";

import { useState } from "react";
import type { Store } from "@/lib/store";
import { AREA_LABEL, type Project } from "@/lib/types";
import { Linkified } from "./ui";

export default function ProjectHeader({
  project,
  store,
  openProject,
  onDeleted,
}: {
  project: Project;
  store: Store;
  openProject: (id: string) => void;
  onDeleted: () => void;
}) {
  const [name, setName] = useState(project.name);
  const [notes, setNotes] = useState(project.notes);
  const [editingNotes, setEditingNotes] = useState(false);
  const [addingComp, setAddingComp] = useState(false);
  const [compName, setCompName] = useState("");
  const [menu, setMenu] = useState(false);

  const parent = project.parent_id ? store.projectById.get(project.parent_id) : undefined;
  const components = store.projects.filter((p) => p.parent_id === project.id && !p.archived);
  const openIn = (pid: string) =>
    store.tasks.filter((t) => t.project_id === pid && !t.done && !t.parent_task_id).length;

  function saveName() {
    const v = name.trim();
    if (v && v !== project.name) store.updateProject(project.id, { name: v });
    else setName(project.name);
  }

  async function addComponent(e: React.FormEvent) {
    e.preventDefault();
    const v = compName.trim();
    setCompName("");
    setAddingComp(false);
    if (v) await store.addProject(v, project.area, project.id);
  }

  return (
    <div className="mb-5 space-y-3">
      <div className="flex items-center gap-2 text-xs muted">
        <span>{AREA_LABEL[project.area]}</span>
        {parent && (
          <>
            <span>›</span>
            <button className="underline" onClick={() => openProject(parent.id)}>
              {parent.name}
            </button>
          </>
        )}
        {project.archived && <span className="ml-1">(archivado)</span>}
        <span className="flex-1" />
        <div className="relative">
          <button className="btn !py-0.5 !px-2" onClick={() => setMenu((m) => !m)}>
            ⋯
          </button>
          {menu && (
            <div
              className="panel border line rounded-lg absolute right-0 mt-1 z-10 w-52 py-1 text-sm shadow-lg"
              onMouseLeave={() => setMenu(false)}
            >
              {!parent && (
                <MenuItem
                  onClick={() =>
                    store.updateProject(project.id, { area: project.area === "work" ? "personal" : "work" })
                  }
                >
                  Mover a {AREA_LABEL[project.area === "work" ? "personal" : "work"]}
                </MenuItem>
              )}
              <MenuItem onClick={() => store.updateProject(project.id, { archived: !project.archived })}>
                {project.archived ? "Desarchivar" : "Archivar"}
              </MenuItem>
              <MenuItem
                danger
                onClick={() => {
                  if (
                    confirm(
                      `¿Borrar "${project.name}"${components.length ? " y sus componentes" : ""}? Sus pendientes quedan en la bandeja de entrada.`
                    )
                  ) {
                    store.deleteProject(project.id);
                    onDeleted();
                  }
                }}
              >
                Borrar proyecto
              </MenuItem>
            </div>
          )}
        </div>
      </div>

      <input
        className="w-full bg-transparent outline-none text-2xl font-semibold"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={saveName}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />

      {editingNotes ? (
        <textarea
          className="field text-sm"
          autoFocus
          rows={Math.max(3, notes.split("\n").length + 1)}
          value={notes}
          placeholder="De qué se trata, links útiles…"
          onChange={(e) => setNotes(e.target.value)}
          onBlur={() => {
            setEditingNotes(false);
            if (notes !== project.notes) store.updateProject(project.id, { notes });
          }}
        />
      ) : (
        <div className="text-sm whitespace-pre-wrap break-words cursor-text" onClick={(e) => {
          if ((e.target as HTMLElement).tagName !== "A") setEditingNotes(true);
        }}>
          {notes ? <Linkified text={notes} /> : <span className="muted">+ Agregar descripción</span>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {components.map((c) => (
          <button
            key={c.id}
            className="btn !py-1 text-sm flex items-center gap-1.5"
            onClick={() => openProject(c.id)}
          >
            ↳ {c.name}
            {openIn(c.id) > 0 && <span className="muted text-xs">{openIn(c.id)}</span>}
          </button>
        ))}
        {addingComp ? (
          <form onSubmit={addComponent}>
            <input
              className="field !py-1 text-sm !w-48"
              placeholder="Nombre del componente"
              autoFocus
              value={compName}
              onChange={(e) => setCompName(e.target.value)}
              onBlur={addComponent}
              onKeyDown={(e) => e.key === "Escape" && setAddingComp(false)}
            />
          </form>
        ) : (
          <button className="text-sm muted underline" onClick={() => setAddingComp(true)}>
            + componente
          </button>
        )}
      </div>
    </div>
  );
}

function MenuItem({
  onClick,
  danger,
  children,
}: {
  onClick: () => void;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      className="w-full text-left px-3 py-1.5 hover:bg-[var(--accent-soft)]"
      style={danger ? { color: "var(--high)" } : undefined}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
