import { parseDateWord } from "./dates";
import type { Priority, Project } from "./types";

export function slug(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export interface Parsed {
  title: string;
  priority?: Priority;
  due_date?: string;
  project?: Project;
}

/**
 * Anotación rápida:
 *   !a / !alta / !1   → prioridad alta   (!m media, !b baja)
 *   #proyecto         → proyecto (por nombre, sin espacios; alcanza con el comienzo)
 *   @hoy @mañana @viernes @20/12 → fecha límite
 */
export function parseQuickAdd(input: string, projects: Project[]): Parsed {
  const out: Parsed = { title: "" };
  const words: string[] = [];
  for (const tok of input.trim().split(/\s+/)) {
    if (/^!(a|alta|1)$/i.test(tok)) { out.priority = 1; continue; }
    if (/^!(m|media|2)$/i.test(tok)) { out.priority = 2; continue; }
    if (/^!(b|baja|3)$/i.test(tok)) { out.priority = 3; continue; }
    if (tok.startsWith("@") && tok.length > 1) {
      const d = parseDateWord(tok.slice(1));
      if (d) { out.due_date = d; continue; }
    }
    if (tok.startsWith("#") && tok.length > 1) {
      const q = slug(tok.slice(1));
      const active = projects.filter((p) => !p.archived);
      const exact = active.find((p) => slug(p.name) === q);
      const prefix = active.filter((p) => slug(p.name).startsWith(q));
      const found = exact ?? (prefix.length === 1 ? prefix[0] : undefined);
      if (found) { out.project = found; continue; }
    }
    words.push(tok);
  }
  out.title = words.join(" ");
  return out;
}
