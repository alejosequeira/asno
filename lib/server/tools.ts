import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { slug } from "../quickadd";

// ─────────────────────────────────────────────
// Herramientas que ve Claude a través del conector MCP.
// Todo corre con la service role key, siempre filtrado por OWNER_USER_ID.
// ─────────────────────────────────────────────

type Json = Record<string, unknown>;

interface ProjectRow {
  id: string;
  name: string;
  area: "work" | "personal";
  parent_id: string | null;
  notes: string;
  archived: boolean;
}

interface TaskRow {
  id: string;
  project_id: string | null;
  parent_task_id: string | null;
  area: "work" | "personal" | null;
  title: string;
  notes: string;
  priority: number;
  due_date: string | null;
  done: boolean;
  done_at: string | null;
  created_at: string;
}

export class ToolError extends Error {}

function db(): { sb: SupabaseClient; owner: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const owner = process.env.OWNER_USER_ID;
  if (!url || !key || !owner) {
    throw new ToolError(
      "El servidor no está configurado: faltan NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY u OWNER_USER_ID."
    );
  }
  return { sb: createClient(url, key, { auth: { persistSession: false } }), owner };
}

const PRIORITY_IN: Record<string, number> = { alta: 1, media: 2, baja: 3, high: 1, medium: 2, low: 3 };
const PRIORITY_OUT = ["", "alta", "media", "baja"];
const AREA_IN: Record<string, "work" | "personal"> = {
  laboral: "work",
  trabajo: "work",
  work: "work",
  personal: "personal",
};
const AREA_OUT = { work: "laboral", personal: "personal" } as const;

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new ToolError(res.error.message);
  return res.data as T;
}

function str(args: Json, key: string, required = false): string | undefined {
  const v = args[key];
  if (v === undefined || v === null || v === "") {
    if (required) throw new ToolError(`Falta el parámetro "${key}".`);
    return undefined;
  }
  if (typeof v !== "string") throw new ToolError(`"${key}" tiene que ser texto.`);
  return v.trim();
}

function parsePriority(v?: string): number | undefined {
  if (!v) return undefined;
  const p = PRIORITY_IN[v.toLowerCase()];
  if (!p) throw new ToolError(`Prioridad inválida "${v}". Usá alta, media o baja.`);
  return p;
}

function parseArea(v?: string): "work" | "personal" | undefined {
  if (!v) return undefined;
  const a = AREA_IN[slug(v)];
  if (!a) throw new ToolError(`Área inválida "${v}". Usá laboral o personal.`);
  return a;
}

function parseDate(v?: string): string | null | undefined {
  if (v === undefined) return undefined;
  if (v === "" || v.toLowerCase() === "none" || v.toLowerCase() === "ninguna") return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new ToolError(`Fecha inválida "${v}". Usá YYYY-MM-DD.`);
  return v;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function allProjects(): Promise<ProjectRow[]> {
  const { sb, owner } = db();
  return check(await sb.from("projects").select("*").eq("user_id", owner).order("created_at"));
}

function fullName(p: ProjectRow, all: ProjectRow[]): string {
  const parent = p.parent_id ? all.find((x) => x.id === p.parent_id) : undefined;
  return parent ? `${fullName(parent, all)} › ${p.name}` : p.name;
}

/** Busca un proyecto por id, por nombre o por "Padre › Componente". */
async function resolveProject(ref: string): Promise<ProjectRow> {
  const all = await allProjects();
  if (UUID_RE.test(ref)) {
    const p = all.find((x) => x.id === ref);
    if (!p) throw new ToolError(`No existe un proyecto con id ${ref}.`);
    return p;
  }
  const q = slug(ref.replace(/[›>\/]/g, " "));
  const candidates = all.filter((p) => !p.archived);
  const exact = candidates.filter((p) => slug(p.name) === q || slug(fullName(p, all)) === q);
  if (exact.length === 1) return exact[0];
  const partial = candidates.filter((p) => slug(fullName(p, all)).includes(q));
  const pool = exact.length > 1 ? exact : partial;
  if (pool.length === 1) return pool[0];
  if (pool.length === 0) {
    throw new ToolError(
      `No encontré el proyecto "${ref}". Proyectos: ${candidates.map((p) => fullName(p, all)).join(", ") || "(ninguno)"}. Podés crearlo con create_project.`
    );
  }
  throw new ToolError(
    `"${ref}" es ambiguo: ${pool.map((p) => `${fullName(p, all)} (${p.id})`).join("; ")}. Pasá el id.`
  );
}

async function getTaskRow(id: string): Promise<TaskRow> {
  if (!UUID_RE.test(id)) throw new ToolError(`task_id inválido: ${id}`);
  const { sb, owner } = db();
  const rows = check<TaskRow[]>(await sb.from("tasks").select("*").eq("user_id", owner).eq("id", id));
  if (!rows.length) throw new ToolError(`No existe el pendiente ${id}.`);
  return rows[0];
}

function describeTask(t: TaskRow, projects: ProjectRow[], extra: Json = {}): Json {
  const p = t.project_id ? projects.find((x) => x.id === t.project_id) : undefined;
  return {
    id: t.id,
    title: t.title,
    priority: PRIORITY_OUT[t.priority],
    due_date: t.due_date,
    done: t.done,
    area: AREA_OUT[(p?.area ?? t.area ?? "work") as "work" | "personal"],
    project: p ? fullName(p, projects) : null,
    ...(t.parent_task_id ? { parent_task_id: t.parent_task_id } : {}),
    ...extra,
  };
}

// ─────────────────────────────────────────────
// Definiciones
// ─────────────────────────────────────────────

export const TOOLS = [
  {
    name: "list_projects",
    description:
      "Lista los proyectos de la app Pendientes, separados en laboral y personal, con sus componentes (subproyectos) y cuántos pendientes abiertos tiene cada uno.",
    inputSchema: {
      type: "object",
      properties: { include_archived: { type: "boolean", description: "Incluir archivados." } },
    },
  },
  {
    name: "list_tasks",
    description:
      "Lista pendientes. Sin filtros devuelve todos los abiertos. Ordena por prioridad y fecha.",
    inputSchema: {
      type: "object",
      properties: {
        area: { type: "string", enum: ["laboral", "personal"] },
        project: {
          type: "string",
          description: "Nombre o id del proyecto (incluye sus componentes). Ej: 'WSR' o 'WSR › Testing dApp'.",
        },
        priority: { type: "string", enum: ["alta", "media", "baja"] },
        due_within_days: { type: "number", description: "Solo los que vencen en los próximos N días (incluye vencidos)." },
        search: { type: "string", description: "Texto a buscar en título o notas." },
        include_done: { type: "boolean", description: "Incluir completados (últimos 30 días)." },
      },
    },
  },
  {
    name: "get_task",
    description: "Detalle completo de un pendiente: notas, subtareas y comentarios.",
    inputSchema: {
      type: "object",
      properties: { task_id: { type: "string" } },
      required: ["task_id"],
    },
  },
  {
    name: "add_task",
    description:
      "Anota un pendiente nuevo. Si no se indica proyecto queda en la bandeja de entrada del área indicada (personal por defecto; laboral si es claramente de trabajo). Para una subtarea pasá parent_task_id.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Qué hay que hacer, corto y accionable." },
        notes: { type: "string", description: "Contexto, detalles y links." },
        priority: { type: "string", enum: ["alta", "media", "baja"], description: "Por defecto media." },
        due_date: { type: "string", description: "YYYY-MM-DD" },
        project: { type: "string", description: "Nombre o id del proyecto o componente." },
        area: { type: "string", enum: ["laboral", "personal"], description: "Solo si no hay proyecto." },
        parent_task_id: { type: "string", description: "Para crear una subtarea." },
      },
      required: ["title"],
    },
  },
  {
    name: "update_task",
    description:
      "Modifica un pendiente: completarlo (done=true), cambiar título, notas, prioridad, fecha (\"none\" para quitarla) o proyecto. append_notes agrega texto al final de las notas.",
    inputSchema: {
      type: "object",
      properties: {
        task_id: { type: "string" },
        title: { type: "string" },
        notes: { type: "string", description: "Reemplaza las notas." },
        append_notes: { type: "string", description: "Se agrega al final de las notas." },
        priority: { type: "string", enum: ["alta", "media", "baja"] },
        due_date: { type: "string", description: "YYYY-MM-DD o \"none\"." },
        project: { type: "string", description: "Nombre o id; \"none\" para sacarlo del proyecto." },
        area: { type: "string", enum: ["laboral", "personal"] },
        done: { type: "boolean" },
      },
      required: ["task_id"],
    },
  },
  {
    name: "add_comment",
    description: "Agrega una novedad al historial de un pendiente.",
    inputSchema: {
      type: "object",
      properties: { task_id: { type: "string" }, body: { type: "string" } },
      required: ["task_id", "body"],
    },
  },
  {
    name: "create_project",
    description:
      "Crea un proyecto, o un componente dentro de otro proyecto si se pasa parent. Antes de crear, revisá con list_projects que no exista.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        area: { type: "string", enum: ["laboral", "personal"], description: "Requerido si no hay parent." },
        parent: { type: "string", description: "Nombre o id del proyecto padre." },
        notes: { type: "string" },
      },
      required: ["name"],
    },
  },
] as const;

// ─────────────────────────────────────────────
// Implementación
// ─────────────────────────────────────────────

export async function callTool(name: string, args: Json): Promise<unknown> {
  const { sb, owner } = db();

  switch (name) {
    case "list_projects": {
      const all = await allProjects();
      const tasks = check<{ project_id: string | null }[]>(
        await sb.from("tasks").select("project_id").eq("user_id", owner).eq("done", false).is("parent_task_id", null)
      );
      const open = new Map<string, number>();
      for (const t of tasks) if (t.project_id) open.set(t.project_id, (open.get(t.project_id) ?? 0) + 1);
      const shown = all.filter((p) => args.include_archived || !p.archived);
      const node = (p: ProjectRow): Json => ({
        id: p.id,
        name: p.name,
        open_tasks: open.get(p.id) ?? 0,
        ...(p.archived ? { archived: true } : {}),
        ...(p.notes ? { notes: p.notes } : {}),
        components: shown.filter((c) => c.parent_id === p.id).map(node),
      });
      const roots = shown.filter((p) => !p.parent_id || !shown.some((x) => x.id === p.parent_id));
      const inbox = tasks.filter((t) => !t.project_id).length;
      return {
        laboral: roots.filter((p) => p.area === "work").map(node),
        personal: roots.filter((p) => p.area === "personal").map(node),
        inbox_open_tasks: inbox,
      };
    }

    case "list_tasks": {
      const projects = await allProjects();
      let q = sb.from("tasks").select("*").eq("user_id", owner).is("parent_task_id", null);
      if (!args.include_done) q = q.eq("done", false);
      else q = q.or(`done.eq.false,done_at.gte.${new Date(Date.now() - 30 * 86400000).toISOString()}`);
      const prio = parsePriority(str(args, "priority"));
      if (prio) q = q.eq("priority", prio);
      let rows = check<TaskRow[]>(await q);

      const projRef = str(args, "project");
      if (projRef) {
        const root = await resolveProject(projRef);
        const fam = new Set([root.id]);
        let grew = true;
        while (grew) {
          grew = false;
          for (const p of projects) if (p.parent_id && fam.has(p.parent_id) && !fam.has(p.id)) { fam.add(p.id); grew = true; }
        }
        rows = rows.filter((t) => t.project_id && fam.has(t.project_id));
      }
      const area = parseArea(str(args, "area"));
      if (area) {
        rows = rows.filter((t) => {
          const p = t.project_id ? projects.find((x) => x.id === t.project_id) : undefined;
          return (p?.area ?? t.area ?? "work") === area;
        });
      }
      if (typeof args.due_within_days === "number") {
        const limit = new Date(Date.now() + args.due_within_days * 86400000).toISOString().slice(0, 10);
        rows = rows.filter((t) => t.due_date && t.due_date <= limit);
      }
      const search = str(args, "search");
      if (search) {
        const s = search.toLowerCase();
        rows = rows.filter((t) => t.title.toLowerCase().includes(s) || t.notes.toLowerCase().includes(s));
      }
      rows.sort(
        (a, b) =>
          a.priority - b.priority ||
          (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") ||
          a.created_at.localeCompare(b.created_at)
      );
      const subs = check<{ parent_task_id: string; done: boolean }[]>(
        await sb.from("tasks").select("parent_task_id,done").eq("user_id", owner).not("parent_task_id", "is", null)
      );
      return {
        count: rows.length,
        tasks: rows.map((t) => {
          const mine = subs.filter((s) => s.parent_task_id === t.id);
          return describeTask(t, projects, {
            ...(t.notes ? { notes: t.notes.length > 200 ? t.notes.slice(0, 200) + "…" : t.notes } : {}),
            ...(mine.length ? { subtasks: `${mine.filter((s) => s.done).length}/${mine.length}` } : {}),
          });
        }),
      };
    }

    case "get_task": {
      const t = await getTaskRow(str(args, "task_id", true)!);
      const projects = await allProjects();
      const subs = check<TaskRow[]>(
        await sb.from("tasks").select("*").eq("user_id", owner).eq("parent_task_id", t.id).order("created_at")
      );
      const comments = check<{ body: string; created_at: string; source: string }[]>(
        await sb.from("comments").select("body,created_at,source").eq("user_id", owner).eq("task_id", t.id).order("created_at")
      );
      return describeTask(t, projects, {
        notes: t.notes,
        created_at: t.created_at,
        subtasks: subs.map((s) => ({ id: s.id, title: s.title, done: s.done })),
        comments,
      });
    }

    case "add_task": {
      const title = str(args, "title", true)!;
      const parentId = str(args, "parent_task_id");
      let project_id: string | null = null;
      let area: "work" | "personal" = parseArea(str(args, "area")) ?? "personal";
      let priority = parsePriority(str(args, "priority")) ?? 2;
      if (parentId) {
        const parent = await getTaskRow(parentId);
        project_id = parent.project_id;
        area = parent.area ?? area;
        if (!args.priority) priority = parent.priority;
      }
      const projRef = str(args, "project");
      if (projRef) {
        const p = await resolveProject(projRef);
        project_id = p.id;
        area = p.area;
      }
      const row = check<TaskRow>(
        await sb
          .from("tasks")
          .insert({
            user_id: owner,
            title,
            notes: str(args, "notes") ?? "",
            priority,
            due_date: parseDate(str(args, "due_date")) ?? null,
            project_id,
            parent_task_id: parentId ?? null,
            area,
          })
          .select()
          .single()
      );
      return { created: describeTask(row, await allProjects()) };
    }

    case "update_task": {
      const t = await getTaskRow(str(args, "task_id", true)!);
      const patch: Json = {};
      const title = str(args, "title");
      if (title) patch.title = title;
      if (typeof args.notes === "string") patch.notes = args.notes;
      const append = str(args, "append_notes");
      if (append) {
        const base = (patch.notes as string | undefined) ?? t.notes;
        patch.notes = base ? `${base}\n\n${append}` : append;
      }
      const prio = parsePriority(str(args, "priority"));
      if (prio) patch.priority = prio;
      if (typeof args.due_date === "string") patch.due_date = parseDate(args.due_date);
      if (typeof args.done === "boolean") patch.done = args.done;
      const area = parseArea(str(args, "area"));
      if (area) patch.area = area;
      const projRef = str(args, "project");
      if (projRef) {
        if (projRef.toLowerCase() === "none") patch.project_id = null;
        else {
          const p = await resolveProject(projRef);
          patch.project_id = p.id;
          patch.area = p.area;
        }
      }
      if (!Object.keys(patch).length) throw new ToolError("No hay nada para cambiar.");
      const row = check<TaskRow>(
        await sb.from("tasks").update(patch).eq("user_id", owner).eq("id", t.id).select().single()
      );
      return { updated: describeTask(row, await allProjects()) };
    }

    case "add_comment": {
      const t = await getTaskRow(str(args, "task_id", true)!);
      const body = str(args, "body", true)!;
      check(await sb.from("comments").insert({ user_id: owner, task_id: t.id, body, source: "claude" }));
      return { ok: true, task: t.title };
    }

    case "create_project": {
      const name = str(args, "name", true)!;
      const parentRef = str(args, "parent");
      let parent: ProjectRow | undefined;
      if (parentRef) parent = await resolveProject(parentRef);
      const area = parent?.area ?? parseArea(str(args, "area"));
      if (!area) throw new ToolError('Indicá area ("laboral" o "personal") o un parent.');
      const row = check<ProjectRow>(
        await sb
          .from("projects")
          .insert({ user_id: owner, name, area, parent_id: parent?.id ?? null, notes: str(args, "notes") ?? "" })
          .select()
          .single()
      );
      return { created: { id: row.id, name: fullName(row, await allProjects()), area: AREA_OUT[row.area] } };
    }

    default:
      throw new ToolError(`Herramienta desconocida: ${name}`);
  }
}
