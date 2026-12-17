// Pendientes — widget para Scriptable (iOS)
// 1. Instalá Scriptable desde el App Store.
// 2. Creá un script nuevo, pegá todo esto y ponele de nombre "Pendientes".
// 3. Ejecutalo una vez desde Scriptable: te pide el secreto del widget y lo guarda en el Keychain.
// 4. En la pantalla de inicio: agregá un widget de Scriptable (mediano o grande),
//    mantenelo apretado → Editar widget → Script: "Pendientes".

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
  if (diff < 0) return diff === -1 ? "ayer" : `hace ${-diff} d`;
  if (diff === 0) return "hoy";
  if (diff === 1) return "mañana";
  const days = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
  return days[new Date(`${iso}T12:00:00Z`).getUTCDay()];
}

async function load(secret) {
  const req = new Request(`${APP_URL}/api/widget/${encodeURIComponent(secret)}`);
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

function build(data, errorMsg) {
  const w = new ListWidget();
  w.backgroundColor = C.bg;
  w.url = APP_URL;
  w.setPadding(12, 14, 12, 14);
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);

  const head = w.addStack();
  head.centerAlignContent();
  const t = head.addText("Pendientes");
  t.font = Font.boldSystemFont(14);
  t.textColor = C.accent;
  head.addSpacer();
  if (data) {
    const n = head.addText(`${data.open_total} abiertos`);
    n.font = Font.systemFont(11);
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

  const family = config.widgetFamily || "large";
  const max = family === "large" || family === "extraLarge" ? 9 : family === "small" ? 3 : 4;
  const items = data.items.slice(0, max);

  if (!items.length) {
    const ok = w.addText("Nada urgente 🎉");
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
    title.font = Font.systemFont(13);
    title.textColor = C.text;
    title.lineLimit = 1;
    row.addSpacer();
    if (it.due_date && family !== "small") {
      const d = row.addText(dueText(it.due_date, data.today));
      d.font = Font.mediumSystemFont(11);
      d.textColor = it.overdue ? C.high : C.accent;
    }
    if (family === "large" || family === "extraLarge") {
      const meta = w.addText(`   ${it.area === "personal" ? "Personal" : "Laboral"}${it.project ? " · " + it.project : ""}`);
      meta.font = Font.systemFont(10);
      meta.textColor = C.muted;
      meta.lineLimit = 1;
    }
    w.addSpacer(4);
  }

  const more = data.items.length - items.length;
  if (more > 0) {
    const m = w.addText(`+${more} más`);
    m.font = Font.systemFont(11);
    m.textColor = C.muted;
  }
  w.addSpacer();
  return w;
}

const secret = await getSecret();
let widget;
if (!secret) {
  widget = build(null, "Abrí Scriptable y ejecutá el script para cargar el secreto.");
} else {
  try {
    widget = build(await load(secret), null);
  } catch (e) {
    if (String(e.message).includes("inválido") && !config.runsInWidget) Keychain.remove(KEY);
    widget = build(null, `No se pudo cargar: ${e.message}`);
  }
}

if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentLarge();
Script.complete();
