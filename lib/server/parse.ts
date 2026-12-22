// Interpreta una frase en castellano ("revisar pesos del AHP para el viernes, urgente, proyecto ranking")
// y la convierte en uno o más pendientes. Usa Claude Haiku si hay ANTHROPIC_API_KEY; si no, o si falla,
// usa reglas simples.

export interface ProjectRef {
  id: string;
  name: string;
  area: "work" | "personal";
  parent_id: string | null;
  archived?: boolean;
}

export interface ParsedTask {
  title: string;
  notes: string;
  priority: 1 | 2 | 3;
  due_date: string | null;
  project_id: string | null;
  area: "work" | "personal";
}

export interface ParseResult {
  tasks: ParsedTask[];
  engine: "ai" | "rules";
  /** Por qué no se usó la IA (si no se usó). */
  aiError?: string;
}

const MODEL = process.env.ANTHROPIC_MODEL || "claude-haiku-5-5";

// ── Utilidades ──────────────────────────────────────────────

export function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function fullName(p: ProjectRef, all: ProjectRef[]): string {
  const parent = p.parent_id ? all.find((x) => x.id === p.parent_id) : undefined;
  return parent ? `${fullName(parent, all)} › ${p.name}` : p.name;
}

function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function todayAR(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(now);
}

function addDays(isoDate: string, n: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}

function weekday(isoDate: string): number {
  return new Date(`${isoDate}T12:00:00Z`).getUTCDay();
}

const DAY_NAMES = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const DAY_NAMES_ES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function cleanTitle(s: string): string {
  return capitalize(
    s
      .replace(/\s+/g, " ")
      .replace(/^[\s,.;:\-–]+|[\s,.;:\-–]+$/g, "")
      .replace(/^(y\s+)/i, "")
      .replace(/^(anot[aá]me|anot[aá]|agreg[aá]me|agreg[aá]|record[aá]me|tengo que|hay que|pendiente:?)\s+/i, "")
      .replace(/(\s+(en|para|de|del|a|al|la|el|los|las|con|y))+$/i, "")
      .replace(/[\s,.;:\-–]+$/g, "")
      .trim()
  );
}

// ── Reglas ──────────────────────────────────────────────────

/** Palabras que indican que algo es de trabajo (si no se nombra proyecto ni área). */
export const WORK_HINTS = [
  "checks json", "checks", "checklist", "wizard", "wsr", "ranking", "coinspect", "wallet", "wallets", "dapp",
  "testing dapp", "ahp", "pr", "pull request", "deploy", "repo", "github", "merge", "commit", "bug", "issue",
  "julian", "matias", "sebas", "standup", "daily", "reunion", "meeting", "cliente", "clientes", "informe",
  "reporte", "auditoria", "audit", "benchmark", "kinetic", "daixa", "freelance", "factura", "presupuesto para",
];

function looksLikeWork(text: string): boolean {
  const n = ` ${norm(text)} `;
  return WORK_HINTS.some((h) => n.includes(` ${h} `));
}

/** Arregla cosas típicas del dictado: "checks punto json" → "checks.json". */
export function fixDictation(text: string): string {
  return text
    .replace(/\b(chex|checks?|chequs|cheques?)[\s.]+(jason|jeison|yeison|json)\b/gi, "checks.json")
    .replace(/\s+punto\s+(json|js|ts|tsx|md|csv|pdf|com|ar|io|app|dev|py|sol)\b/gi, ".$1")
    .replace(/\s+(guion|guión)\s+bajo\s+/gi, "_");
}

/** Busca un proyecto mencionado en la frase. Devuelve el proyecto y el fragmento a quitar. */
function findProject(text: string, projects: ProjectRef[]): { project?: ProjectRef; cut?: RegExp } {
  const active = projects.filter((p) => !p.archived);
  const n = norm(text);
  // Primero "proyecto X" / "en X" con coincidencia por nombre; preferimos el nombre más largo.
  const sorted = [...active].sort((a, b) => norm(b.name).length - norm(a.name).length);
  for (const p of sorted) {
    const pn = norm(p.name);
    if (!pn) continue;
    if (new RegExp(`(^| )${pn.replace(/ /g, " ")}( |$)`).test(n)) {
      const words = p.name.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
      const cut = new RegExp(`(?:,?\\s*(?:en|para|del|de|a|al)\\s+)?(?:(?:el|la|los|las)\\s+)?(?:(?:proyecto|componente)\\s+)?${words}`, "i");
      return { project: p, cut };
    }
  }
  return {};
}

export function parseWithRules(text: string, projects: ProjectRef[], today = todayAR()): ParsedTask[] {
  text = fixDictation(text);
  let t = ` ${text.trim()} `;
  let priority: 1 | 2 | 3 = 2;
  let due: string | null = null;
  let area: "work" | "personal" | undefined;

  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const m = t.match(re);
    if (m) {
      fn(m);
      t = t.replace(re, " ");
    }
  };

  // Prioridad
  take(/[,.]?\s*(con\s+)?prioridad\s+(alta|urgente|maxima|máxima)|\b(urgente|urgentemente|importante|cuanto antes|lo antes posible|asap)\b/i, () => (priority = 1));
  take(/[,.]?\s*(con\s+)?prioridad\s+(baja|minima|mínima)|\b(cuando pueda|sin apuro|algun dia|algún día)\b/i, () => (priority = 3));
  take(/[,.]?\s*(con\s+)?prioridad\s+(media|normal)/i, () => (priority = 2));

  // Fechas
  take(/\b(para\s+)?(el\s+)?pasado\s+mañana\b/i, () => (due = addDays(today, 2)));
  take(/\b(para\s+)?(hoy|esta\s+noche|esta\s+tarde)\b/i, () => (due = today));
  take(/\b(para\s+)?(mañana|manana)\b/i, () => (due = addDays(today, 1)));
  take(/\b(para\s+)?(la\s+)?(semana\s+que\s+viene|proxima\s+semana|próxima\s+semana)\b/i, () => (due = addDays(today, 7)));
  take(/\b(para\s+)?(el\s+)?(fin\s+de\s+semana|finde)\b/i, () => {
    const diff = (6 - weekday(today) + 7) % 7 || 7;
    due = addDays(today, diff);
  });
  take(/\b(para\s+)?(el\s+)?(proximo\s+|próximo\s+|este\s+)?(lunes|martes|miercoles|miércoles|jueves|viernes|sabado|sábado|domingo)\b/i, (m) => {
    const idx = DAY_NAMES.indexOf(norm(m[4]));
    let diff = (idx - weekday(today) + 7) % 7;
    if (diff === 0) diff = 7;
    due = addDays(today, diff);
  });
  take(/\b(para\s+)?(el\s+)?(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\b/i, (m) => {
    const month = m[4].toLowerCase() === "setiembre" ? 8 : MONTHS.indexOf(m[4].toLowerCase());
    const y = Number(today.slice(0, 4));
    let d = `${y}-${String(month + 1).padStart(2, "0")}-${String(Number(m[3])).padStart(2, "0")}`;
    if (d < today) d = `${y + 1}${d.slice(4)}`;
    due = d;
  });
  take(/\b(para\s+)?(el\s+)?(\d{1,2})\/(\d{1,2})(\/(\d{2,4}))?\b/, (m) => {
    let y = m[6] ? Number(m[6]) : Number(today.slice(0, 4));
    if (y < 100) y += 2000;
    let d = `${y}-${String(Number(m[4])).padStart(2, "0")}-${String(Number(m[3])).padStart(2, "0")}`;
    if (!m[6] && d < today) d = `${y + 1}${d.slice(4)}`;
    due = d;
  });
  take(/\b(para\s+)?el\s+(\d{1,2})\b(?!\s*(de|\/|:|hs|horas))/i, (m) => {
    const day = Number(m[2]);
    if (day < 1 || day > 31) return;
    const [y, mo] = today.split("-").map(Number);
    let d = `${y}-${String(mo).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    if (d < today) {
      const next = new Date(Date.UTC(y, mo, day, 12));
      d = iso(next);
    }
    due = d;
  });

  // Área
  take(/[,.]?\s*(en\s+|para\s+|de\s+)?(lo\s+)?(area\s+|área\s+)?personal\b/i, () => (area = "personal"));
  take(/[,.]?\s*(en\s+|para\s+|del\s+|de\s+)?(el\s+)?(area\s+|área\s+)?(laboral|trabajo)\b/i, () => (area = "work"));

  // Proyecto
  const { project, cut } = findProject(t, projects);
  if (project && cut) t = t.replace(cut, " ");

  const title = cleanTitle(t);
  return [
    {
      title: title || cleanTitle(text),
      notes: "",
      priority,
      due_date: due,
      project_id: project?.id ?? null,
      area: project?.area ?? area ?? (looksLikeWork(text) ? "work" : "personal"),
    },
  ];
}

// ── IA (Claude Haiku) ───────────────────────────────────────

const TOOL = {
  name: "crear_pendientes",
  description: "Crea uno o más pendientes a partir de lo que dijo el usuario.",
  input_schema: {
    type: "object",
    properties: {
      tasks: {
        type: "array",
        minItems: 1,
        maxItems: 10,
        items: {
          type: "object",
          properties: {
            title: { type: "string", description: "Corto, accionable, empieza con verbo en infinitivo. Sin fecha ni prioridad ni proyecto." },
            notes: { type: "string", description: "Detalles o links que dijo, si los hay. Vacío si no." },
            priority: { type: "string", enum: ["alta", "media", "baja"] },
            due_date: { type: ["string", "null"], description: "YYYY-MM-DD o null si no dijo fecha." },
            project_id: { type: ["string", "null"], description: "id de un proyecto de la lista, o null." },
            area: { type: "string", enum: ["laboral", "personal"] },
          },
          required: ["title", "notes", "priority", "due_date", "project_id", "area"],
        },
      },
    },
    required: ["tasks"],
  },
} as const;

async function parseWithAI(text: string, projects: ProjectRef[], today: string, apiKey: string): Promise<ParsedTask[]> {
  const active = projects.filter((p) => !p.archived);
  const list = active.length
    ? active.map((p) => `- id=${p.id} | ${fullName(p, active)} | ${p.area === "work" ? "laboral" : "personal"}`).join("\n")
    : "(no hay proyectos)";
  const dow = DAY_NAMES_ES[weekday(today)];

  const system = `Convertís lo que dicta Alejos (castellano rioplatense, a veces transcripto por Siri con errores) en pendientes para su app.
Hoy es ${dow} ${today} (zona horaria Argentina).
Reglas:
- Un pendiente por cosa distinta que pida. Si menciona varias, separalas.
- Fechas relativas ("mañana", "el viernes", "fin de mes", "el 20") → fecha absoluta YYYY-MM-DD, siempre futura o de hoy. Sin fecha → null.
- Prioridad: "urgente", "importante", "cuanto antes" → alta; "cuando pueda", "sin apuro" → baja; si no dice → media.
- Proyecto: elegí el de la lista que mejor coincida con lo que nombró (tolerá errores de transcripción). Si no nombra ninguno o no hay coincidencia clara → null. Nunca inventes ids.
- Área: la del proyecto elegido. Si no hay proyecto: "laboral" si dice trabajo/laboral o es de su trabajo. Alejos es analista de seguridad en Coinspect (wallets, Wallet Security Ranking/WSR, checks.json, testing dApp, wizard, AHP, PRs, deploys, repos, informes, reuniones; compañeros Julián, Matías, Sebas) y hace desarrollo web freelance para clientes. En cualquier otro caso "personal".
- El dictado de Siri escribe "punto json" en vez de ".json": corregilo en el título (checks.json, README.md, etc.).
- Título corto, sin la fecha, la prioridad ni el proyecto. Mantené nombres propios y términos técnicos como los dijo.
Proyectos:
${list}`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 1024,
      temperature: 0,
      system,
      tools: [TOOL],
      tool_choice: { type: "tool", name: TOOL.name },
      messages: [{ role: "user", content: fixDictation(text) }],
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { content?: { type: string; input?: { tasks?: unknown[] } }[] };
  const block = data.content?.find((c) => c.type === "tool_use");
  const raw = (block?.input?.tasks ?? []) as Record<string, unknown>[];
  const ids = new Set(active.map((p) => p.id));

  const tasks: ParsedTask[] = raw
    .map((r) => {
      const project_id = typeof r.project_id === "string" && ids.has(r.project_id) ? r.project_id : null;
      const project = project_id ? active.find((p) => p.id === project_id) : undefined;
      const due = typeof r.due_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.due_date) ? r.due_date : null;
      return {
        title: cleanTitle(String(r.title ?? "")),
        notes: String(r.notes ?? "").trim(),
        priority: (r.priority === "alta" ? 1 : r.priority === "baja" ? 3 : 2) as 1 | 2 | 3,
        due_date: due,
        project_id,
        area: project?.area ?? (r.area === "laboral" ? "work" : "personal"),
      };
    })
    .filter((t) => t.title);
  if (!tasks.length) throw new Error("La IA no devolvió pendientes");
  return tasks;
}

export async function parseTasks(text: string, projects: ProjectRef[], today = todayAR()): Promise<ParseResult> {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  let aiError = "falta ANTHROPIC_API_KEY en Vercel";
  if (apiKey) {
    try {
      return { tasks: await parseWithAI(text, projects, today, apiKey), engine: "ai" };
    } catch (e) {
      console.error("parseWithAI falló, uso reglas:", e);
      aiError = String((e as Error).message || e).slice(0, 220);
    }
  }
  return { tasks: parseWithRules(text, projects, today), engine: "rules", aiError };
}

/** Frase corta para que Siri la lea en voz alta. */
export function describe(tasks: ParsedTask[], projects: ProjectRef[], today = todayAR()): string {
  const one = (t: ParsedTask) => {
    const parts = [t.title];
    if (t.due_date) {
      const diff = Math.round((Date.parse(`${t.due_date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400000);
      parts.push(
        diff === 0 ? "para hoy" : diff === 1 ? "para mañana" : diff > 1 && diff < 7 ? `para el ${DAY_NAMES_ES[weekday(t.due_date)]}` : `para el ${Number(t.due_date.slice(8))} de ${MONTHS[Number(t.due_date.slice(5, 7)) - 1]}`
      );
    }
    if (t.priority === 1) parts.push("prioridad alta");
    if (t.priority === 3) parts.push("prioridad baja");
    const p = t.project_id ? projects.find((x) => x.id === t.project_id) : undefined;
    parts.push(p ? `en ${p.name}` : `en la bandeja ${t.area === "personal" ? "personal" : "laboral"}`);
    return parts.join(", ");
  };
  if (tasks.length === 1) return `Anotado: ${one(tasks[0])}.`;
  return `Anoté ${tasks.length} pendientes: ${tasks.map(one).join("; ")}.`;
}
