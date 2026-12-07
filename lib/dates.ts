// Fechas como "YYYY-MM-DD" en la hora local del dispositivo.

export function isoLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function today(): string {
  return isoLocal(new Date());
}

export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + n);
  return isoLocal(dt);
}

export function daysFromToday(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  const a = new Date(y, m - 1, d).getTime();
  const [ty, tm, td] = today().split("-").map(Number);
  const b = new Date(ty, tm - 1, td).getTime();
  return Math.round((a - b) / 86_400_000);
}

const DAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export function dueLabel(iso: string): { text: string; tone: "overdue" | "soon" | "later" } {
  const diff = daysFromToday(iso);
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  if (diff < 0) return { text: diff === -1 ? "ayer" : `hace ${-diff} días`, tone: "overdue" };
  if (diff === 0) return { text: "hoy", tone: "soon" };
  if (diff === 1) return { text: "mañana", tone: "soon" };
  if (diff < 7) return { text: DAYS[dt.getDay()], tone: "soon" };
  const sameYear = y === new Date().getFullYear();
  return { text: `${d} ${MONTHS[m - 1]}${sameYear ? "" : ` ${y}`}`, tone: "later" };
}

export function timeAgo(isoTs: string): string {
  const s = Math.floor((Date.now() - new Date(isoTs).getTime()) / 1000);
  if (s < 60) return "recién";
  const min = Math.floor(s / 60);
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  const days = Math.floor(h / 24);
  if (days < 30) return `hace ${days} d`;
  return new Date(isoTs).toLocaleDateString("es-AR");
}

/** Interpreta "hoy", "mañana", "lunes", "20/12", "2026-12-20". */
export function parseDateWord(word: string): string | null {
  const w = word.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const t = today();
  if (w === "hoy") return t;
  if (w === "manana") return addDays(t, 1);
  if (w === "pasado") return addDays(t, 2);
  if (w === "semana") return addDays(t, 7);
  const names = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
  const idx = names.findIndex((n) => n.startsWith(w) && w.length >= 3);
  if (idx >= 0) {
    const cur = new Date().getDay();
    let diff = (idx - cur + 7) % 7;
    if (diff === 0) diff = 7;
    return addDays(t, diff);
  }
  let m = w.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return w;
  m = w.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (m) {
    const day = Number(m[1]);
    const month = Number(m[2]);
    let year = m[3] ? Number(m[3]) : new Date().getFullYear();
    if (year < 100) year += 2000;
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    let iso = isoLocal(new Date(year, month - 1, day));
    if (!m[3] && iso < t) iso = isoLocal(new Date(year + 1, month - 1, day));
    return iso;
  }
  return null;
}
