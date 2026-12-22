"use client";

import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { sameView, sortTasks, tasksForView, type View } from "@/lib/view";
import { AREA_LABEL, type Area } from "@/lib/types";
import Sidebar from "./Sidebar";
import TaskList from "./TaskList";
import TaskDetail from "./TaskDetail";
import ProjectHeader from "./ProjectHeader";
import QuickAdd from "./QuickAdd";

const VIEW_KEY = "pendientes:view";

export default function AppShell({ userEmail }: { userEmail: string }) {
  const store = useStore();
  const [view, setViewState] = useState<View>({ kind: "inbox" });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(VIEW_KEY);
      if (saved) setViewState(JSON.parse(saved));
    } catch {}
  }, []);

  function setView(v: View) {
    setViewState(v);
    setSelectedId(null);
    setNavOpen(false);
    try {
      localStorage.setItem(VIEW_KEY, JSON.stringify(v));
    } catch {}
  }

  // Si el proyecto de la vista se borró, volver a la bandeja.
  useEffect(() => {
    if (view.kind === "project" && !store.loading && !store.projectById.has(view.id)) {
      setViewState({ kind: "inbox" });
    }
  }, [view, store.loading, store.projectById]);

  const visible = useMemo(() => {
    const list = tasksForView(view, store.tasks, store.projects, store.areaOf);
    return list.filter((t) => showDone || !t.done).sort(sortTasks);
  }, [view, store.tasks, store.projects, store.areaOf, showDone]);

  const project = view.kind === "project" ? store.projectById.get(view.id) : undefined;

  const title =
    view.kind === "inbox"
      ? "Bandeja de entrada"
      : view.kind === "high"
      ? "Prioridad alta"
      : view.kind === "upcoming"
      ? "Próximos 7 días"
      : view.kind === "all"
      ? "Todo"
      : view.kind === "area"
      ? AREA_LABEL[view.area]
      : project?.name ?? "";

  const defaultArea: Area =
    view.kind === "area" ? view.area : project ? project.area : "personal";

  const selected = selectedId ? store.tasks.find((t) => t.id === selectedId) : undefined;

  return (
    <div className="min-h-dvh flex">
      {/* Navegación */}
      <aside
        className={`panel border-r line w-72 flex-none fixed inset-y-0 left-0 z-30 transition-transform md:static md:translate-x-0 ${
          navOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <Sidebar
          store={store}
          view={view}
          setView={setView}
          isActive={(v) => sameView(v, view)}
          userEmail={userEmail}
        />
      </aside>
      {navOpen && (
        <div className="fixed inset-0 z-20 bg-black/30 md:hidden" onClick={() => setNavOpen(false)} />
      )}

      {/* Lista */}
      <main className="flex-1 min-w-0 flex flex-col">
        <header className="flex items-center gap-3 px-4 md:px-8 pt-5 pb-3">
          <button className="md:hidden btn" onClick={() => setNavOpen(true)} aria-label="Menú">
            ☰
          </button>
          <h1 className="text-xl font-semibold truncate flex-1">{project ? "" : title}</h1>
          <label className="text-sm muted flex items-center gap-2 cursor-pointer select-none">
            <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />
            Completadas
          </label>
        </header>

        {store.error && (
          <div
            className="mx-4 md:mx-8 mb-3 text-sm rounded-lg px-3 py-2 flex gap-3"
            style={{ background: "var(--accent-soft)", color: "var(--high)" }}
          >
            <span className="flex-1">{store.error}</span>
            <button onClick={() => store.setError(null)}>✕</button>
          </div>
        )}

        <div className="px-4 md:px-8 pb-24 max-w-3xl w-full">
          {project && (
            <ProjectHeader
              key={project.id}
              project={project}
              store={store}
              openProject={(id) => setView({ kind: "project", id })}
              onDeleted={() => setView({ kind: "inbox" })}
            />
          )}
          <QuickAdd
            store={store}
            defaultProjectId={project?.id ?? null}
            defaultArea={defaultArea}
            lockArea={view.kind === "area"}
          />
          {store.loading ? (
            <p className="muted text-sm py-8">Cargando…</p>
          ) : (
            <TaskList
              tasks={visible}
              store={store}
              selectedId={selectedId}
              onSelect={setSelectedId}
              showProject={view.kind !== "project"}
              groupByProject={view.kind === "project" ? view.id : null}
              byDate={view.kind === "upcoming"}
            />
          )}
        </div>
      </main>

      {/* Detalle */}
      {selected && (
        <>
          <div className="fixed inset-0 z-40 bg-black/30 lg:hidden" onClick={() => setSelectedId(null)} />
          <section className="panel border-l line fixed inset-y-0 right-0 z-50 w-full sm:w-[440px] lg:static lg:z-auto overflow-y-auto">
            <TaskDetail
              key={selected.id}
              task={selected}
              store={store}
              onClose={() => setSelectedId(null)}
              onOpen={setSelectedId}
            />
          </section>
        </>
      )}
    </div>
  );
}
