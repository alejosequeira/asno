import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { describe, parseTasks, todayAR, type ProjectRef } from "@/lib/server/parse";

// POST /api/anotar
//   Body: {"text": "revisar pesos del AHP el viernes, urgente, proyecto ranking"}  (o texto plano)
//   Auth: header  x-anotar-secret: <ANOTAR_SECRET>   (atajo de Siri)
//      o  header  Authorization: Bearer <token de sesión de Supabase>   (botón de micrófono de la app)
//   ?format=text → responde solo la frase de confirmación (para que Siri la lea)
//   ?preview=1   → interpreta y describe lo que anotaría, pero no guarda nada

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function reply(format: string | null, status: number, message: string, extra: Record<string, unknown> = {}) {
  if (format === "text") {
    return new Response(message, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  return Response.json({ ok: status < 400, message, ...extra }, { status });
}

export async function POST(req: Request) {
  const params = new URL(req.url).searchParams;
  const format = params.get("format");
  const preview = params.get("preview") === "1";
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const owner = process.env.OWNER_USER_ID;
  if (!url || !key || !owner) return reply(format, 500, "La app no está configurada en el servidor.");
  const sb = createClient(url, key, { auth: { persistSession: false } });

  // ── Autenticación ──
  const secret = process.env.ANOTAR_SECRET;
  const given = req.headers.get("x-anotar-secret");
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  let ok = false;
  if (given && secret && secret.length >= 16) ok = safeEqual(given.trim(), secret);
  else if (bearer) {
    const { data } = await sb.auth.getUser(bearer);
    ok = data.user?.id === owner;
  }
  if (!ok) return reply(format, 401, "No autorizado. Revisá el secreto del atajo.");

  // ── Texto ──
  let text = "";
  let defaultProjectId: string | null = null;
  const ctype = req.headers.get("content-type") ?? "";
  try {
    if (ctype.includes("application/json")) {
      const body = await req.json();
      text = String(body?.text ?? body?.texto ?? "");
      if (typeof body?.default_project_id === "string") defaultProjectId = body.default_project_id;
    } else if (ctype.includes("form")) {
      const form = await req.formData();
      text = String(form.get("text") ?? form.get("texto") ?? "");
    } else {
      text = await req.text();
    }
  } catch {
    return reply(format, 400, "No entendí el pedido.");
  }
  text = text.trim().slice(0, 2000);
  if (!text) return reply(format, 400, "No escuché nada para anotar.");

  // ── Interpretar y guardar ──
  const { data: projects, error: pErr } = await sb
    .from("projects")
    .select("id,name,area,parent_id,archived")
    .eq("user_id", owner);
  if (pErr) return reply(format, 500, "No pude leer tus proyectos.");

  const today = todayAR();
  const { tasks, engine, aiError } = await parseTasks(text, projects as ProjectRef[], today);
  // Si se dictó desde la vista de un proyecto y no nombró otro, va a ese proyecto.
  const def = defaultProjectId ? (projects as ProjectRef[]).find((p) => p.id === defaultProjectId) : undefined;
  if (def) for (const t of tasks) if (!t.project_id) { t.project_id = def.id; t.area = def.area; }

  if (preview) {
    const msg = describe(tasks, projects as ProjectRef[], today).replace(/^Anotado: |^Anoté /, (m) => (m.startsWith("Anotado") ? "Voy a anotar: " : "Voy a anotar "));
    const why = engine === "rules" ? ` [sin IA: ${aiError ?? "motivo desconocido"}]` : "";
    return reply(format, 200, `${msg} ¿Lo guardo? Si algo está mal, corregí el texto.${why}`, { engine, ai_error: aiError, preview: tasks, heard: text });
  }

  const rows = tasks.map((t) => ({
    user_id: owner,
    title: t.title,
    notes: t.notes,
    priority: t.priority,
    due_date: t.due_date,
    project_id: t.project_id,
    area: t.area,
  }));
  const { data: created, error } = await sb.from("tasks").insert(rows).select("id,title");
  if (error) return reply(format, 500, "No pude guardar el pendiente. Probá de nuevo.");

  return reply(format, 200, describe(tasks, projects as ProjectRef[], today), { engine, ai_error: aiError, created, heard: text });
}
