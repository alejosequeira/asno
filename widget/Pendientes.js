// Pendientes — widget para Scriptable (iOS)
// Funciona en la pantalla de inicio (pequeño, mediano, grande) y en la pantalla bloqueada
// (rectangular, en línea y circular).
//
// 1. Instalá Scriptable desde el App Store.
// 2. Creá un script nuevo, pegá todo esto y ponele de nombre "Pendientes".
// 3. Ejecutalo una vez desde Scriptable: te pide el secreto del widget y lo guarda en el Keychain.
// 4. Agregá el widget de Scriptable donde quieras, mantenelo apretado → Editar widget → Script: "Pendientes".
// 5. (Recomendado) Al final del atajo "Pizarrón" agregá la acción de Scriptable "Run Script" → Pendientes,
//    con "Run In App" desactivado: así el widget se refresca apenas anotás algo.
//    Opcional, en "Parameter": escribí  personal  o  laboral  para ver solo esa área.

const APP_URL = "https://asno-ten.vercel.app";
const KEY = "pendientes_widget_secret";

const C = {
  bg: Color.dynamic(new Color("#f7f7f5"), new Color("#161615")),
  text: Color.dynamic(new Color("#1d1d1b"), new Color("#ecebe6")),
  muted: Color.dynamic(new Color("#74736e"), new Color("#9a9993")),
  accent: Color.dynamic(new Color("#2f6f5e"), new Color("#6fb8a2")),
  high: Color.dynamic(new Color("#c2412d"), new Color("#ef7a63")),
  mid: Color.dynamic(new Color("#c98a12"), new Color("#e0ac45")),
  low: Color.dynamic(new Color("#8a8a84"), new Color("#7d7d77")),
};

const family = config.widgetFamily || "large";
const isLock = family.startsWith("accessory");

function areaParam() {
  const p = String(args.widgetParameter || "").trim().toLowerCase();
  if (p.startsWith("pers")) return "personal";
  if (p.startsWith("lab") || p.startsWith("trab") || p === "work") return "work";
  return null;
}

async function getSecret() {
  if (Keychain.contains(KEY)) return Keychain.get(KEY);
  if (config.runsInWidget) return null;
  const a = new Alert();
  a.title = "Secreto del widget";
  a.message = "Pegá el valor de WIDGET_SECRET (el que cargaste en Vercel). Se guarda solo en este iPhone.";
  a.addSecureTextField("WIDGET_SECRET");
  a.addAction("Guardar");
  a.addCancelAction("Cancelar");
  if ((await a.present()) === -1) return null;
  const v = a.textFieldValue(0).trim();
  if (v) Keychain.set(KEY, v);
  return v || null;
}

function dueText(iso, today) {
  const ms = (s) => new Date(`${s}T12:00:00Z`).getTime();
  const diff = Math.round((ms(iso) - ms(today)) / 86400000);
  if (diff < 0) return diff === -1 ? "ayer" : `-${-diff}d`;
  if (diff === 0) return "hoy";
  if (diff === 1) return "mañ";
  if (diff < 7) return ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"][new Date(`${iso}T12:00:00Z`).getUTCDay()];
  return `${Number(iso.slice(8))}/${Number(iso.slice(5, 7))}`;
}

async function load(secret) {
  const area = areaParam();
  const url = `${APP_URL}/api/widget/${encodeURIComponent(secret)}${area ? `?area=${area}` : ""}`;
  const req = new Request(url);
  req.timeoutInterval = 15;
  const raw = await req.loadString();
  const status = req.response.statusCode;
  if (status === 404) throw new Error("Secreto inválido");
  let data;
  try {
    data = JSON.parse(raw);
  } catch (_) {
    throw new Error(`respuesta inesperada (${status})`);
  }
  if (data.error) throw new Error(data.error);
  return data;
}

// ── Pantalla bloqueada ──────────────────────────────────────

function buildLock(data, errorMsg) {
  const w = new ListWidget();
  w.url = APP_URL;
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);

  if (family === "accessoryCircular") {
    w.addAccessoryWidgetBackground = true;
    const n = w.addText(errorMsg ? "!" : String(data.open_total));
    n.font = Font.boldRoundedSystemFont(22);
    n.centerAlignText();
    const l = w.addText("pend.");
    l.font = Font.systemFont(10);
    l.centerAlignText();
    return w;
  }

  if (family === "accessoryInline") {
    const first = data && data.items[0];
    const t = w.addText(
      errorMsg ? "Pendientes: error" : first ? `☐ ${data.open_total} · ${first.title}` : "☑ Nada pendiente"
    );
    t.font = Font.systemFont(12);
    return w;
  }

  // accessoryRectangular: título + 3 pendientes
  if (errorMsg) {
    const e = w.addText(errorMsg);
    e.font = Font.systemFont(12);
    e.minimumScaleFactor = 0.7;
    return w;
  }
  const head = w.addText(`Pendientes · ${data.open_total}`);
  head.font = Font.boldSystemFont(12);
  if (!data.items.length) {
    const ok = w.addText("Nada pendiente 🎉");
    ok.font = Font.systemFont(12);
  }
  for (const it of data.items.slice(0, 3)) {
    const row = w.addStack();
    row.spacing = 4;
    const mark = row.addText(it.overdue ? "!" : it.priority === 1 ? "•" : "·");
    mark.font = Font.boldSystemFont(12);
    const title = row.addText(it.title);
    title.font = Font.systemFont(12);
    title.lineLimit = 1;
    if (it.due_date) {
      row.addSpacer(2);
      const d = row.addText(dueText(it.due_date, data.today));
      d.font = Font.mediumSystemFont(11);
      d.textOpacity = 0.7;
    }
  }
  return w;
}

// ── Pantalla de inicio ──────────────────────────────────────

function buildHome(data, errorMsg) {
  const w = new ListWidget();
  w.backgroundColor = C.bg;
  w.url = APP_URL;
  w.setPadding(12, 14, 12, 14);
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);

  const head = w.addStack();
  head.centerAlignContent();
  const area = areaParam();
  const t = head.addText(area === "personal" ? "Personal" : area === "work" ? "Laboral" : "Pendientes");
  t.font = Font.boldSystemFont(14);
  t.textColor = C.accent;
  head.addSpacer();
  if (data) {
    const n = head.addText(`${data.open_total}`);
    n.font = Font.boldSystemFont(14);
    n.textColor = C.muted;
  }
  w.addSpacer(6);

  if (errorMsg) {
    const e = w.addText(errorMsg);
    e.font = Font.systemFont(12);
    e.textColor = C.high;
    w.addSpacer();
    return w;
  }

  const max = family === "large" || family === "extraLarge" ? 9 : family === "small" ? 4 : 4;
  const items = data.items.slice(0, max);

  if (!items.length) {
    const ok = w.addText("Nada pendiente 🎉");
    ok.font = Font.systemFont(13);
    ok.textColor = C.muted;
  }

  for (const it of items) {
    const row = w.addStack();
    row.centerAlignContent();
    row.spacing = 6;
    const dot = row.addText("●");
    dot.font = Font.systemFont(8);
    dot.textColor = it.priority === 1 ? C.high : it.priority === 2 ? C.mid : C.low;
    const title = row.addText(it.title);
    title.font = Font.systemFont(family === "small" ? 12 : 13);
    title.textColor = C.text;
    title.lineLimit = 1;
    row.addSpacer();
    if (it.due_date) {
      const d = row.addText(dueText(it.due_date, data.today));
      d.font = Font.mediumSystemFont(11);
      d.textColor = it.overdue ? C.high : C.accent;
    }
    if (family === "large" || family === "extraLarge") {
      const meta = w.addText(
        `   ${it.area === "work" ? "Laboral" : "Personal"}${it.project ? " · " + it.project : ""}`
      );
      meta.font = Font.systemFont(10);
      meta.textColor = C.muted;
      meta.lineLimit = 1;
    }
    w.addSpacer(4);
  }

  const more = data.open_total - items.length;
  if (more > 0) {
    const m = w.addText(`+${more} más`);
    m.font = Font.systemFont(11);
    m.textColor = C.muted;
  }
  w.addSpacer();
  return w;
}

// ── Main ────────────────────────────────────────────────────

const build = isLock ? buildLock : buildHome;
const secret = await getSecret();
let widget;
if (!secret) {
  widget = build(null, "Abrí Scriptable y ejecutá el script.");
} else {
  try {
    widget = build(await load(secret), null);
  } catch (e) {
    if (String(e.message).includes("inválido") && !config.runsInWidget) Keychain.remove(KEY);
    widget = build(null, isLock ? "Pendientes: error" : `No se pudo cargar: ${e.message}`);
  }
}

if (config.runsInWidget) {
  Script.setWidget(widget);
} else if (config.runsInApp) {
  await widget.presentLarge();
} else {
  // Ejecutado desde Atajos (paso final del atajo Pizarrón): solo sirve para que iOS refresque el widget.
  Script.setShortcutOutput("ok");
}
Script.complete();
