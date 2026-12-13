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
      { type: "Card", key: "start-" + i, variant: "outlined", padding: 12, h: 96, onTap: follow(q[i]), children: [
        { type: "Column", key: "start-c" + i, gap: 8, children: [
          { type: "Icon", key: "start-i" + i, name: icon, color: "primary" },
          { type: "Text", key: "start-t" + i, style: "p", bold: true, text: es, textEn: en },
        ] },
      ] })) },
  ] };
}

const SEND = { event: "send", ui: [{ show: "typing" }], timeoutMs: 30000 };
const follow = (arg) => ({ event: "followup", arg, ui: [{ show: "typing" }], timeoutMs: 30000 });

function bubble(m, i, tv) {
  const mine = m.role === "user";
  const texts = m.textEn ? [{ type: "Text", key: `bt-${i}-0`, text: m.text, textEn: m.textEn }]
    : chunks(m.text).map((t, j) => ({ type: "Text", key: `bt-${i}-${j}`, text: t }));
  const card = { type: "Card", key: "bubble-" + i, variant: "filled", background: mine ? "primaryContainer" : "surfaceVariant", radius: "large",
    maxWidthFraction: 0.85, padding: 12, alignSelf: mine ? "end" : "start", children: texts };
  const kids = [card];
  if (!mine && !m.error) {
    const items = [];
    if (canCopy(m.text)) items.push({ label: "Copiar", labelEn: "Copy", onTap: { go: { copy: { text: m.text, label: "ClaudIA" } } } });
    if (!tv) items.push({ label: "Compartir como imagen", labelEn: "Share as image", onTap: { event: "share", arg: String(i) } });
    if (items.length) {
      const open = { ui: [{ open: "menu-" + i }] };
      card.onTap = open;
      card.onLongPress = open;
      kids.push({ type: "PopupMenuButton", key: "menu-" + i, anchor: "bubble-" + i, items });
    }
  }
  if (m.at) kids.push({ type: "Text", key: "time-" + i, style: "caption", color: "muted", time: m.at, timeFormat: "relative", alignSelf: mine ? "end" : "start" });
  if (m.error) kids.push({ type: "TextButton", key: "retry-" + i, labelText: "Reintentar", labelTextEn: "Retry", onPressed: { event: "retry", arg: m.retry, ui: [{ show: "typing" }], timeoutMs: 30000 } });
  if (mine) return { type: "Row", key: "row-" + i, justify: "end", padding: { x: 12, y: 4 }, children: [
    { type: "Column", key: "col-" + i, crossAxisAlignment: "end", children: kids },
  ] };
  return { type: "Row", key: "row-" + i, crossAxisAlignment: "start", gap: 8, padding: { x: 12, y: 4 }, children: [
    { type: "CircleAvatar", key: "av-" + i, image: LOGO, radius: 16, labelText: "ClaudIA" },
    { type: "Column", key: "col-" + i, weight: 1, crossAxisAlignment: "start", children: kids },
  ] };
}

// The "typing" bubble always exists in the tree; `hidden` follows the pending turn.
const typingBubble = (pending) => ({ type: "Row", key: "typing", hidden: !pending, crossAxisAlignment: "center", gap: 8, padding: { x: 12, y: 4 }, children: [
  { type: "CircleAvatar", key: "typing-av", image: LOGO, radius: 16, labelText: "ClaudIA" },
  { type: "CircularProgressIndicator", key: "typing-ld" },
  { type: "Text", key: "typing-t", style: "caption", color: "muted", text: "ClaudIA está escribiendo…", textEn: "ClaudIA is typing…" },
] });

// Root timer: one tic per second while a reply (or its suggestions) is still to fetch.
export const everyOf = (state) => (state.pending ? { ms: 1000, event: "reply" } : state.needSuggest ? { ms: 1000, event: "suggest" } : undefined);

export function chatView(state, ctx = {}) {
  const { messages, suggests } = convStore.load(state.convId);
  const tv = ctx.device === "tv";
  const imm = isImmersive(ctx);
  const children = messages.map((m, i) => bubble(m, i, tv));
  if (messages.length && messages[messages.length - 1].role === "bot" && suggests.length && !state.pending) {
    children.push({ type: "SingleChildScrollView", key: "sg-scroll", direction: "horizontal", padding: { x: 12, y: 4 }, child:
      { type: "Row", key: "sg-row", gap: 8, children: suggests.map((s, i) => (
        { type: "Card", key: "sg-" + i, variant: "outlined", padding: 8, w: 200, onTap: follow(s), children: [
          { type: "Text", key: "sg-t" + i, style: "caption", maxLines: 2, text: s },
        ] })) } });
  }
  const head = [
    { type: "CircleAvatar", key: "hd-av", image: LOGO, radius: 14, labelText: "ClaudIA" },
    { type: "Column", key: "hd-col", weight: 1, crossAxisAlignment: "start", children: [
      { type: "Text", key: "hd-name", style: "p", bold: true, text: "ClaudIA" },
      { type: "TextButton", key: "model-btn", labelText: state.model + " ▾", onPressed: { ui: [{ open: "model-menu" }] } },
    ] },
    ...(messages.length ? [{ type: "TextButton", key: "newchat", icon: "edit", labelText: "Nuevo chat", labelTextEn: "New chat", onPressed: { event: "newChat" }, confirm: "¿Borrar esta conversación?", confirmEn: "Delete this conversation?" }] : []),
    ...(imm ? [{ type: "SizedBox", key: "hd-close", w: 48 }] : []),
  ];
  return {
    type: "Scaffold", key: "chat",
    body: { type: "Column", key: "chat-col", children: [
      ...(imm ? [topSpace(ctx, "hd-top")] : []),
      { type: "Row", key: "top-row", crossAxisAlignment: "center", gap: 8, padding: { x: 12, y: 4 }, children: head },
      { type: "PopupMenuButton", key: "model-menu", anchor: "model-btn", items: MODEL_LABELS.map((l) => ({ label: l, onTap: { event: "model", arg: l } })) },
      { type: "ListView", key: "msgs", weight: 1, stickToBottom: true, newItemsHint: true, items: children, empty: emptyView() },
      typingBubble(state.pending), // outside the list: it must exist while the list still draws its `empty`
      { type: "Row", key: "input-row", padding: 8, crossAxisAlignment: "center", gap: 8, children: [
        { type: "TextField", key: "msg", weight: 1, hint: "Escribe un mensaje", hintEn: "Type a message", onSubmitted: SEND },
        { type: "IconButton", key: "send", icon: "send", labelText: "Enviar", labelTextEn: "Send", loading: !!state.pending, onPressed: SEND },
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

const hide = (state) => { state.ui = { ...state.ui, hidden: { ...(state.ui && state.ui.hidden), typing: true } }; };

// The person's event: warm the vault cache (ticks cannot read the vault), then leave the turn pending for the "reply" tic.
export async function startTurn(state, text, push) {
  if (push) await onSend(state, text);
  try {
    await getSecret();
    state.pending = { text };
    state.needSuggest = false;
  } catch (e) {
    fail(state, text, e);
  }
  return { state };
}

function fail(state, text, e) {
  if (e && e.code === "unauthorized") clearSecret();
  const net = e && e.code === "network";
  const d = convStore.load(state.convId);
  d.messages = d.messages.filter((m) => !(m.error && m.retry === text));
  d.messages.push({ role: "bot", error: true, retry: text, at: Date.now(),
    text: net ? "Sin conexión. Revisa tu internet e inténtalo de nuevo." : "ClaudIA no está disponible en este momento. Inténtalo de nuevo.",
    textEn: net ? "No connection. Check your internet and try again." : "ClaudIA is not available right now. Please try again." });
  convStore.save(state.convId, d);
  delete state.pending;
  hide(state);
}

const SYSTEM_ES = "Eres ClaudIA, un asistente de inteligencia artificial dentro de la app Kino. Responde en español, de forma clara y breve, salvo que la persona pida otra cosa.";
const SYSTEM_EN = "You are ClaudIA, an AI assistant inside the Kino app. Reply in English, clearly and briefly, unless the person asks otherwise.";

// The "reply" tic: one chat call; the pending turn always ends here, with the answer or a friendly error bubble.
export async function runTurn(state, text = state.pending && state.pending.text) {
  if (!text) { delete state.pending; hide(state); return { state }; }
  try {
    const d = convStore.load(state.convId);
    d.messages = d.messages.filter((m) => !(m.error && m.retry === text)); // a retry replaces its old error bubble
    const history = d.messages.filter((m) => !m.error);
    const last = history[history.length - 1];
    if (last && last.role === "user" && last.text === text) history.pop(); // chat() appends the prompt itself
    const { jwtSecret } = await getSecret();
    const reply = (await chat(jwtSecret, text, MODELS[state.model], history.slice(-20), { system: isEs() ? SYSTEM_ES : SYSTEM_EN })).replace(/\*\*(.+?)\*\*/g, "$1").replace(/^#{1,6}\s+/gm, "");
    d.messages.push({ role: "bot", text: reply, at: Date.now() });
    d.suggests = [];
    convStore.save(state.convId, d);
    delete state.pending;
    state.needSuggest = true;
    hide(state);
  } catch (e) { fail(state, text, e); }
  return { state };
}

// The "suggest" tic: never throws, always clears needSuggest (3 failed tics switch the timer off).
export async function runSuggest(state) {
  state.needSuggest = false;
  try {
    const d = convStore.load(state.convId);
    const last = d.messages[d.messages.length - 1];
    if (!last || last.role !== "bot" || last.error) return { state };
    const { jwtSecret } = await getSecret();
    d.suggests = await suggest(jwtSecret, last.text, MODELS[state.model], isEs() ? "es" : "en");
    convStore.save(state.convId, d);
  } catch (e) { /* suggestions are optional */ }
  return { state };
}
