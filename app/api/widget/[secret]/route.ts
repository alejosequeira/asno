import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

// Endpoint de SOLO LECTURA para el widget del iPhone (Scriptable).
// URL: https://<tu-app>.vercel.app/api/widget/<WIDGET_SECRET>
// Devuelve pendientes abiertos de prioridad alta + los que vencen en 7 días (incluye vencidos).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(secret: string): boolean {
  const expected = process.env.WIDGET_SECRET;
  if (!expected || expected.length < 16) return false;
  const a = Buffer.from(secret);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Fecha de hoy en Argentina, como YYYY-MM-DD. */
function todayAR(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export async function GET(req: Request, ctx: { params: Promise<{ secret: string }> }) {
  const { secret } = await ctx.params;
  if (!authorized(secret)) return new Response("Not found", { status: 404 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const owner = process.env.OWNER_USER_ID;
  if (!url || !key || !owner) return Response.json({ error: "Servidor sin configurar" }, { status: 500 });

  const sb = createClient(url, key, { auth: { persistSession: false } });
  const [tasksRes, projRes] = await Promise.all([
    sb
      .from("tasks")
      .select("id,title,priority,due_date,project_id,area,created_at")
      .eq("user_id", owner)
      .eq("done", false)
      .is("parent_task_id", null),
    sb.from("projects").select("id,name,area,parent_id").eq("user_id", owner),
  ]);
  if (tasksRes.error || projRes.error) {
    return Response.json({ error: (tasksRes.error ?? projRes.error)!.message }, { status: 500 });
  }

  const projects = new Map(projRes.data.map((p) => [p.id, p]));
  const today = todayAR();
  const limit = addDays(today, 7);

  const onlyArea = new URL(req.url).searchParams.get("area"); // "personal" | "work" | null
  const areaOf = (t: { project_id: string | null; area: string | null }) =>
    (t.project_id ? projects.get(t.project_id)?.area : undefined) ?? t.area ?? "personal";

  // Urgencia: 0 = vencido o vence en 7 días, 1 = prioridad alta sin fecha cercana, 2 = el resto.
  const bucket = (t: { due_date: string | null; priority: number }) =>
    t.due_date && t.due_date <= limit ? 0 : t.priority === 1 ? 1 : 2;

  const open = tasksRes.data.filter((t) => !onlyArea || areaOf(t) === onlyArea);
  const relevant = open
    .sort(
      (a, b) =>
        bucket(a) - bucket(b) ||
        (bucket(a) === 0 ? a.due_date!.localeCompare(b.due_date!) : 0) ||
        a.priority - b.priority ||
        (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") ||
        a.created_at.localeCompare(b.created_at)
    )
    .slice(0, 30)
    .map((t) => {
      const p = t.project_id ? projects.get(t.project_id) : undefined;
      return {
        title: t.title,
        priority: t.priority,
        due_date: t.due_date,
        overdue: !!t.due_date && t.due_date < today,
        area: areaOf(t),
        project: p?.name ?? null,
      };
    });

  const openTotal = open.length;
  return Response.json(
    { today, open_total: openTotal, items: relevant },
    { headers: { "Cache-Control": "no-store" } }
  );
}
