"use client";

import { useMemo, useState } from "react";
import type { Store } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { tasksForView, type View } from "@/lib/view";
import { AREA_LABEL, type Area, type Project } from "@/lib/types";

export default function Sidebar({
  store,
  setView,
  isActive,
  userEmail,
}: {
  store: Store;
  view: View;
  setView: (v: View) => void;
  isActive: (v: View) => boolean;
  userEmail: string;
}) {
  const [showArchived, setShowArchived] = useState(false);

  const count = (v: View) =>
    tasksForView(v, store.tasks, store.projects, store.areaOf).filter((t) => !t.done).length;

  const openByProject = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of store.tasks) {
      if (!t.done && !t.parent_task_id && t.project_id) m.set(t.project_id, (m.get(t.project_id) ?? 0) + 1);
    }
    return m;
  }, [store.tasks]);

  const fixed: { v: View; label: string; icon: string }[] = [
    { v: { kind: "inbox" }, label: "Bandeja de entrada", icon: "📥" },
    { v: { kind: "high" }, label: "Prioridad alta", icon: "🔥" },
    { v: { kind: "upcoming" }, label: "Próximos 7 días", icon: "📅" },
    { v: { kind: "all" }, label: "Todo", icon: "🗂️" },
  ];

  const archived = store.projects.filter((p) => p.archived && !p.parent_id);

  return (
    <div className="h-dvh flex flex-col">
      <div className="px-4 pt-5 pb-3">
        <div className="text-lg font-semibold">Pendientes</div>
      </div>
      <nav className="flex-1 overflow-y-auto px-2 pb-4 space-y-5">
        <div className="space-y-0.5">
          {fixed.map(({ v, label, icon }) => (
            <NavButton key={label} active={isActive(v)} onClick={() => setView(v)} count={count(v)}>
              <span className="w-5 text-center">{icon}</span> {label}
            </NavButton>
          ))}
        </div>

        {(["work", "personal"] as Area[]).map((area) => (
          <AreaSection
            key={area}
            area={area}
            store={store}
            setView={setView}
            isActive={isActive}
            areaCount={count({ kind: "area", area })}
            openByProject={openByProject}
          />
        ))}

        {archived.length > 0 && (
          <div>
            <button className="text-xs muted px-2.5" onClick={() => setShowArchived((s) => !s)}>
              {showArchived ? "▾" : "▸"} Archivados ({archived.length})
            </button>
            {showArchived &&
              archived.map((p) => (
                <NavButton
                  key={p.id}
                  active={isActive({ kind: "project", id: p.id })}
                  onClick={() => setView({ kind: "project", id: p.id })}
                >
                  <span className="muted">{p.name}</span>
                </NavButton>
              ))}
          </div>
        )}
      </nav>
      <div className="border-t line px-4 py-3 text-xs muted flex items-center gap-2">
        <span className="truncate flex-1">{userEmail}</span>
        <button className="underline" onClick={() => supabase().auth.signOut()}>
          Salir
        </button>
      </div>
    </div>
  );
}

function NavButton({
  active,
  onClick,
  count,
  depth = 0,
  children,
}: {
  active: boolean;
  onClick: () => void;
  count?: number;
  depth?: number;
  children: React.ReactNode;
}) {
  return (
    <button
      className="nav-item"
      data-active={active}
      onClick={onClick}
      style={{ paddingLeft: 10 + depth * 16 }}
    >
      <span className="flex-1 min-w-0 truncate flex items-center gap-2">{children}</span>
      {!!count && <span className="text-xs muted">{count}</span>}
    </button>
  );
}

function AreaSection({
  area,
  store,
  setView,
  isActive,
  areaCount,
  openByProject,
}: {
  area: Area;
  store: Store;
  setView: (v: View) => void;
  isActive: (v: View) => boolean;
  areaCount: number;
  openByProject: Map<string, number>;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");

  const live = store.projects.filter((p) => p.area === area && !p.archived);
  const roots = live.filter((p) => !p.parent_id || !live.some((q) => q.id === p.parent_id));
  const childrenOf = (id: string) => live.filter((p) => p.parent_id === id);

  const [busy, setBusy] = useState(false);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const n = name.trim();
    if (!n) return setAdding(false);
    setBusy(true);
    const p = await store.addProject(n, area);
    setBusy(false);
    setName("");
    setAdding(false);
    if (p) setView({ kind: "project", id: p.id });
  }

  function renderTree(p: Project, depth: number): React.ReactNode {
    return (
      <div key={p.id}>
        <NavButton
          active={isActive({ kind: "project", id: p.id })}
          onClick={() => setView({ kind: "project", id: p.id })}
          count={openByProject.get(p.id)}
          depth={depth}
        >
          <span className="muted">{depth ? "↳" : "#"}</span> {p.name}
        </NavButton>
        {childrenOf(p.id).map((c) => renderTree(c, depth + 1))}
      </div>
    );
  }

  return (
    <div className="space-y-0.5">
      <div className="flex items-center pr-1">
        <button
          className="nav-item font-semibold uppercase tracking-wide !text-xs"
          data-active={isActive({ kind: "area", area })}
          onClick={() => setView({ kind: "area", area })}
        >
          <span className="flex-1">{AREA_LABEL[area]}</span>
          {!!areaCount && <span className="muted font-normal">{areaCount}</span>}
        </button>
        <button
          className="muted px-2 text-lg leading-none"
          title="Nuevo proyecto"
          onClick={() => setAdding(true)}
        >
          +
        </button>
      </div>
      {roots.map((p) => renderTree(p, 0))}
      {adding && (
        <form onSubmit={create} className="px-1">
          <input
            className="field !py-1 text-sm"
            placeholder="Nombre del proyecto"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={create}
            onKeyDown={(e) => e.key === "Escape" && setAdding(false)}
            autoFocus
          />
        </form>
      )}
      {roots.length === 0 && !adding && (
        <p className="text-xs muted px-2.5">Sin proyectos todavía.</p>
      )}
    </div>
  );
}
