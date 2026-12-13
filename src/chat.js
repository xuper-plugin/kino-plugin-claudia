// Chat tab: bubbles + follow-ups. History lives in kino.storage per convId; state only carries {tab, convId, model}.
import { MODELS, MODEL_LABELS, chat, suggest } from "./api.js";
import { getSecret, clearSecret } from "./vault.js";
import { isEs } from "./strings.js";
import { LOGO, isImmersive, topSpace } from "./ui.js";

const key = (convId) => "conv:" + convId;

export const convStore = {
  load(convId) {
    let d = kino.storage.get(key(convId));
    if (typeof d === "string") { try { d = JSON.parse(d); } catch (e) { d = null; } }
    return { messages: (d && Array.isArray(d.messages) && d.messages) || [], suggests: (d && Array.isArray(d.suggests) && d.suggests) || [] };
  },
  save(convId, data) { kino.storage.set(key(convId), JSON.stringify({ ...data, messages: data.messages.slice(-40) })); },
};

// Kino cuts a Text at 2000 characters: split long replies at line breaks (or hard at 2000 when a line is longer).
const TEXT_MAX = 2000;
export function chunks(s) {
  const out = [];
  let cur = "";
  for (const line of String(s).split(/(?<=\n)/)) {
    if (cur.length + line.length > TEXT_MAX && cur) { out.push(cur); cur = ""; }
    cur += line;
    while (cur.length > TEXT_MAX) { out.push(cur.slice(0, TEXT_MAX)); cur = cur.slice(TEXT_MAX); }
  }
  if (cur || !out.length) out.push(cur);
  return out;
}

const SUGGEST_ES = ["Dame ideas de qué cenar hoy, rápidas y con pocos ingredientes.", "Explícame cómo funciona la inteligencia artificial, de forma sencilla.", "Escribe un poema corto sobre el mar.", "Ayúdame a planear mi semana de forma organizada."];
const SUGGEST_EN = ["Give me quick dinner ideas for tonight using few ingredients.", "Explain how artificial intelligence works in simple terms.", "Write a short poem about the sea.", "Help me plan my week in an organized way."];
const CARDS = [["Qué cenar hoy", "What to eat tonight", "heart"], ["Cómo funciona la IA", "How AI works", "info"], ["Un poema corto", "A short poem", "edit"], ["Planear mi semana", "Plan my week", "calendar"]];

// go.copy only fits up to 500 characters and 6 lines.
const canCopy = (t) => t.length <= 500 && t.split("\n").length <= 6;

function emptyView() {
  const q = isEs() ? SUGGEST_ES : SUGGEST_EN;
  return { type: "Column", key: "empty", crossAxisAlignment: "center", padding: 16, gap: 12, children: [
    { type: "Image", key: "empty-logo", url: LOGO, alt: "ClaudIA", aspect: "1:1", w: 96, h: 96, radius: "large" },
    { type: "Text", key: "empty-h", style: "h4", bold: true, textAlign: "center", text: "Hola, soy ClaudIA", textEn: "Hi, I'm ClaudIA" },
    { type: "Text", key: "empty-p", style: "p", color: "muted", textAlign: "center", text: "¿En qué te ayudo hoy?", textEn: "How can I help you today?" },
    { type: "GridView", key: "empty-grid", columns: 2, gap: 8, children: CARDS.map(([es, en, icon], i) => (
      { type: "Card", key: "start-" + i, variant: "outlined", padding: 12, onTap: { event: "followup", arg: q[i], timeoutMs: 30000 }, children: [
        { type: "Column", key: "start-c" + i, gap: 8, children: [
          { type: "Icon", key: "start-i" + i, name: icon, color: "primary" },
          { type: "Text", key: "start-t" + i, style: "p", bold: true, text: es, textEn: en },
        ] },
      ] })) },
  ] };
}

function bubble(m, i, tv) {
  const mine = m.role === "user";
  const texts = m.textEn ? [{ type: "Text", key: `bt-${i}-0`, text: m.text, textEn: m.textEn }]
    : chunks(m.text).map((t, j) => ({ type: "Text", key: `bt-${i}-${j}`, text: t }));
  const card = { type: "Card", key: "bubble-" + i, variant: "filled", background: mine ? "primaryContainer" : "surfaceVariant", radius: "large",
    maxWidthFraction: 0.85, padding: 12, alignSelf: mine ? "end" : "start", children: texts };
  const kids = [card];
  if (m.at) kids.push({ type: "Text", key: "time-" + i, style: "caption", color: "muted", time: m.at, timeFormat: "relative", alignSelf: mine ? "end" : "start" });
  if (m.error) kids.push({ type: "TextButton", key: "retry-" + i, labelText: "Reintentar", labelTextEn: "Retry", onPressed: { event: "retry", arg: m.retry, timeoutMs: 30000 } });
  else if (!mine) {
    const acts = [];
    if (canCopy(m.text)) acts.push({ type: "IconButton", key: "copy-" + i, icon: "copy", labelText: "Copiar", labelTextEn: "Copy", tooltip: "Copiar", tooltipEn: "Copy", onPressed: { go: { copy: { text: m.text, label: "ClaudIA" } } } });
    if (!tv) acts.push({ type: "IconButton", key: "share-" + i, icon: "share", labelText: "Compartir", labelTextEn: "Share", tooltip: "Compartir como imagen", tooltipEn: "Share as image", onPressed: { event: "share", arg: String(i) } });
    if (acts.length) kids.push({ type: "Row", key: "acts-" + i, children: acts });
  }
  if (mine) return { type: "Column", key: "row-" + i, crossAxisAlignment: "end", padding: { x: 12, y: 4 }, children: kids };
  return { type: "Row", key: "row-" + i, crossAxisAlignment: "start", gap: 8, padding: { x: 12, y: 4 }, children: [
    { type: "CircleAvatar", key: "av-" + i, image: LOGO, radius: 16, labelText: "ClaudIA" },
    { type: "Column", key: "col-" + i, weight: 1, crossAxisAlignment: "start", children: kids },
  ] };
}

export function chatView(state, ctx = {}) {
  const { messages, suggests } = convStore.load(state.convId);
  const tv = ctx.device === "tv";
  const imm = isImmersive(ctx);
  const children = messages.map((m, i) => bubble(m, i, tv));
  if (messages.length && messages[messages.length - 1].role === "bot") {
    suggests.forEach((s, i) => children.push({ type: "Card", key: "sg-" + i, variant: "outlined", padding: 12, margin: { x: 12, y: 4 }, onTap: { event: "followup", arg: s, timeoutMs: 30000 }, children: [
      { type: "Row", key: "sg-r" + i, gap: 8, crossAxisAlignment: "center", children: [{ type: "Icon", key: "sg-i" + i, name: "magic", color: "primary" }, { type: "Text", key: "sg-t" + i, weight: 1, text: s }] },
    ] }));
  }
  const head = [
    { type: "CircleAvatar", key: "hd-av", image: LOGO, radius: 20, labelText: "ClaudIA" },
    { type: "Column", key: "hd-col", weight: 1, crossAxisAlignment: "start", children: [
      ...(imm ? [{ type: "Text", key: "hd-name", style: "h5", bold: true, text: "ClaudIA" }] : []),
      { type: "TextButton", key: "model-btn", labelText: state.model + " ▾", onPressed: { ui: [{ open: "model-menu" }] } },
    ] },
    ...(messages.length ? [{ type: "IconButton", key: "newchat", icon: "refresh", labelText: "Nueva conversación", labelTextEn: "New chat", tooltip: "Nueva conversación", tooltipEn: "New chat", onPressed: { event: "newChat" }, confirm: "¿Borrar esta conversación?", confirmEn: "Delete this conversation?" }] : []),
    ...(imm ? [{ type: "SizedBox", key: "hd-close", w: 48 }] : []),
  ];
  return {
    type: "Scaffold", key: "chat",
    body: { type: "Column", key: "chat-col", children: [
      ...(imm ? [topSpace(ctx, "hd-top")] : []),
      { type: "Row", key: "top-row", crossAxisAlignment: "center", gap: 8, padding: { x: 12, y: 4 }, children: head },
      { type: "PopupMenuButton", key: "model-menu", anchor: "model-btn", items: MODEL_LABELS.map((l) => ({ label: l, onTap: { event: "model", arg: l } })) },
      { type: "ListView", key: "msgs", weight: 1, stickToBottom: true, newItemsHint: true, items: children, empty: emptyView() },
      { type: "Row", key: "input-row", padding: 8, children: [
        { type: "TextField", key: "msg", weight: 1, hint: "Escribe un mensaje", hintEn: "Type a message",
          trailingIcon: "send", trailingLabel: "Enviar", trailingLabelEn: "Send",
          onTrailingTap: { event: "send", timeoutMs: 30000 }, onSubmitted: { event: "send", timeoutMs: 30000 } },
      ] },
    ] },
  };
}

export async function onSend(state, text) {
  const d = convStore.load(state.convId);
  d.messages.push({ role: "user", text, at: Date.now() });
  d.suggests = [];
  convStore.save(state.convId, d);
  return { state };
}

export async function runTurn(state, text) {
  const t0 = Date.now();
  const d = convStore.load(state.convId);
  d.messages = d.messages.filter((m) => !(m.error && m.retry === text)); // a retry replaces its old error bubble
  const history = d.messages.filter((m) => !m.error);
  const last = history[history.length - 1];
  if (last && last.role === "user" && last.text === text) history.pop(); // chat() appends the prompt itself
  try {
    const { jwtSecret } = await getSecret();
    const model = MODELS[state.model];
    const reply = (await chat(jwtSecret, text, model, history.slice(-20))).replace(/\*\*(.+?)\*\*/g, "$1").replace(/^#{1,6}\s+/gm, "");
    d.messages.push({ role: "bot", text: reply, at: Date.now() });
    d.suggests = [];
    convStore.save(state.convId, d); // reply is safe even if suggest fails
    if (Date.now() - t0 < 15000) { try { d.suggests = await suggest(jwtSecret, reply, model); } catch (e) { d.suggests = []; } }
  } catch (e) {
    if (e && e.code === "unauthorized") clearSecret();
    const net = e && e.code === "network";
    d.messages.push({ role: "bot", error: true, retry: text, at: Date.now(),
      text: net ? "Sin conexión. Revisa tu internet e inténtalo de nuevo." : "ClaudIA no está disponible en este momento. Inténtalo de nuevo.",
      textEn: net ? "No connection. Check your internet and try again." : "ClaudIA is not available right now. Please try again." });
  }
  convStore.save(state.convId, d);
  return { state };
}
