"use client";

import { useEffect, useMemo, useState } from "react";
import type { Store } from "@/lib/store";
import { parseQuickAdd } from "@/lib/quickadd";
import { AREA_LABEL, PRIORITY_LABEL, type Area } from "@/lib/types";
import { DueBadge, PriorityDot } from "./ui";

export default function QuickAdd({
  store,
  defaultProjectId,
  defaultArea,
  lockArea,
}: {
  store: Store;
  defaultProjectId: string | null;
  defaultArea: Area;
  lockArea: boolean;
}) {
  const [text, setText] = useState("");
  const [area, setArea] = useState<Area>(defaultArea);
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(false);

  useEffect(() => setArea(defaultArea), [defaultArea]);

  const parsed = useMemo(() => parseQuickAdd(text, store.projects), [text, store.projects]);
  const projectId = parsed.project?.id ?? defaultProjectId;
  const project = projectId ? store.projectById.get(projectId) : undefined;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!parsed.title || busy) return;
    setBusy(true);
    await store.addTask({
      title: parsed.title,
      priority: parsed.priority ?? 2,
      due_date: parsed.due_date ?? null,
      project_id: projectId,
      area: project ? project.area : area,
    });
    setBusy(false);
    setText("");
  }

  return (
    <form onSubmit={submit} className="mb-4">
      <div className="panel border line rounded-xl flex items-center gap-2 pl-3 pr-1.5 py-1.5 focus-within:border-[var(--accent)]">
        <span className="accent text-lg leading-none">+</span>
        <input
          className="flex-1 bg-transparent outline-none py-1.5 min-w-0"
          placeholder="Anotar algo…  (!a  #proyecto  @mañana)"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {!project && !lockArea && (
          <select
            className="text-sm bg-transparent muted outline-none"
            value={area}
            onChange={(e) => setArea(e.target.value as Area)}
            title="Área"
          >
            <option value="work">{AREA_LABEL.work}</option>
            <option value="personal">{AREA_LABEL.personal}</option>
          </select>
        )}
        <button className="btn btn-primary !py-1" disabled={!parsed.title || busy}>
          Anotar
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs muted mt-1.5 px-1 min-h-5">
        {text ? (
          <>
            {parsed.priority && (
              <span className="flex items-center gap-1">
                <PriorityDot p={parsed.priority} /> {PRIORITY_LABEL[parsed.priority]}
              </span>
            )}
            {project && <span># {project.name}</span>}
            {parsed.due_date && <DueBadge date={parsed.due_date} />}
          </>
        ) : (
          <button type="button" className="underline" onClick={() => setHelp((h) => !h)}>
            atajos
          </button>
        )}
      </div>
      {help && !text && (
        <div className="text-xs muted mt-1 px-1 leading-relaxed">
          <code>!a</code> <code>!m</code> <code>!b</code> prioridad alta/media/baja ·{" "}
          <code>#nombre</code> proyecto (alcanza con el comienzo, sin espacios) ·{" "}
          <code>@hoy</code> <code>@mañana</code> <code>@viernes</code> <code>@20/12</code> fecha
        </div>
      )}
    </form>
  );
}
