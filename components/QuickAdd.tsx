"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Store } from "@/lib/store";
import { parseQuickAdd } from "@/lib/quickadd";
import { supabase } from "@/lib/supabase";
import { AREA_LABEL, PRIORITY_LABEL, type Area } from "@/lib/types";
import { DueBadge, PriorityDot } from "./ui";

// Tipos mínimos de la Web Speech API (no vienen en lib.dom de TS).
interface SpeechRec {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
}

function getRecognizer(): SpeechRec | null {
  if (typeof window === "undefined") return null;
  const W = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
  const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition;
  return Ctor ? new Ctor() : null;
}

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
  const [listening, setListening] = useState(false);
  const [toast, setToast] = useState<{ msg: string; error?: boolean } | null>(null);
  const recRef = useRef<SpeechRec | null>(null);
  const heardRef = useRef("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => setArea(defaultArea), [defaultArea]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), toast.error ? 6000 : 4000);
    return () => clearTimeout(id);
  }, [toast]);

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

  /** Manda una frase libre al intérprete con IA del servidor. */
  async function sendToAI(phrase: string) {
    const p = phrase.trim();
    if (!p) return;
    setBusy(true);
    try {
      const { data } = await supabase().auth.getSession();
      const res = await fetch("/api/anotar", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${data.session?.access_token ?? ""}`,
        },
        body: JSON.stringify({ text: p, default_project_id: defaultProjectId }),
      });
      const json = await res.json().catch(() => ({ message: "Respuesta inesperada del servidor." }));
      if (!res.ok) throw new Error(json.message);
      setToast({
        msg: json.engine === "rules" ? `${json.message} (sin IA: ${json.ai_error ?? "motivo desconocido"})` : `${json.message} ✨`,
      });
      setText("");
      await store.reload();
    } catch (err) {
      setToast({ msg: (err as Error).message || "No se pudo anotar.", error: true });
      setText(p); // que no se pierda lo dictado
    } finally {
      setBusy(false);
    }
  }

  function toggleMic() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const rec = getRecognizer();
    if (!rec) {
      inputRef.current?.focus();
      setToast({ msg: "Este navegador no permite dictar desde la app. Usá el micrófono del teclado y después tocá ✨.", error: true });
      return;
    }
    rec.lang = "es-AR";
    rec.interimResults = true;
    rec.continuous = false;
    heardRef.current = "";
    rec.onresult = (e) => {
      let all = "";
      for (let i = 0; i < e.results.length; i++) all += e.results[i][0].transcript;
      heardRef.current = all;
      setText(all);
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed") setToast({ msg: "Necesito permiso para usar el micrófono.", error: true });
      else if (e.error !== "no-speech" && e.error !== "aborted") setToast({ msg: `Error del micrófono: ${e.error}`, error: true });
    };
    rec.onend = () => {
      setListening(false);
      recRef.current = null;
      if (heardRef.current.trim()) sendToAI(heardRef.current);
    };
    recRef.current = rec;
    setListening(true);
    rec.start();
  }

  return (
    <form onSubmit={submit} className="mb-4 relative">
      <div
        className="panel border line rounded-xl flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 focus-within:border-[var(--accent)]"
        style={listening ? { borderColor: "var(--high)" } : undefined}
      >
        <span className="accent text-lg leading-none">+</span>
        <input
          ref={inputRef}
          className="flex-1 bg-transparent outline-none py-1.5 min-w-0"
          placeholder={listening ? "Te escucho…" : "Anotar algo…"}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {!project && !lockArea && !listening && (
          <select
            className="text-sm bg-transparent muted outline-none hidden sm:block"
            value={area}
            onChange={(e) => setArea(e.target.value as Area)}
            title="Área"
          >
            <option value="personal">{AREA_LABEL.personal}</option>
            <option value="work">{AREA_LABEL.work}</option>
          </select>
        )}
        <button
          type="button"
          className="btn !px-2.5 !py-1"
          onClick={toggleMic}
          disabled={busy && !listening}
          title={listening ? "Terminar de dictar" : "Dictar un pendiente"}
          aria-label="Dictar"
          style={listening ? { background: "var(--high)", color: "var(--panel)", borderColor: "var(--high)" } : undefined}
        >
          {listening ? "■" : "🎤"}
        </button>
        <button
          type="button"
          className="btn !px-2.5 !py-1"
          onClick={() => sendToAI(text)}
          disabled={!text.trim() || busy || listening}
          title="Anotar con IA: entiende fechas, prioridad y proyecto en lenguaje natural"
          aria-label="Anotar con IA"
        >
          ✨
        </button>
        <button className="btn btn-primary !py-1" disabled={!parsed.title || busy || listening}>
          {busy ? "…" : "Anotar"}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs muted mt-1.5 px-1 min-h-5">
        {text && !listening ? (
          <>
            {parsed.priority && (
              <span className="flex items-center gap-1">
                <PriorityDot p={parsed.priority} /> {PRIORITY_LABEL[parsed.priority]}
              </span>
            )}
            {project && <span># {project.name}</span>}
            {parsed.due_date && <DueBadge date={parsed.due_date} />}
            <span>· ✨ para que la IA lo interprete</span>
          </>
        ) : (
          <button type="button" className="underline" onClick={() => setHelp((h) => !h)}>
            atajos
          </button>
        )}
      </div>
      {help && !text && (
        <div className="text-xs muted mt-1 px-1 leading-relaxed">
          <strong>Hablado o ✨:</strong> “revisar pesos del AHP el viernes, urgente, proyecto ranking”.
          <br />
          <strong>Escrito rápido:</strong> <code>!a</code> <code>!m</code> <code>!b</code> prioridad ·{" "}
          <code>#nombre</code> proyecto · <code>@hoy</code> <code>@mañana</code> <code>@viernes</code> <code>@20/12</code> fecha
        </div>
      )}
      {toast && (
        <div
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-xl px-4 py-2.5 text-sm shadow-lg max-w-[90vw]"
          style={{ background: toast.error ? "var(--high)" : "var(--accent)", color: "var(--panel)" }}
          role="status"
        >
          {toast.msg}
        </div>
      )}
    </form>
  );
}
