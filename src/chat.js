// Chat route: bubbles + follow-ups. History lives in kino.storage per convId (convs.js); state carries {tab, convId, model, pending, reveal}.
import { MODELS, MODEL_LABELS, chat, chatRequest, STREAM_URL, suggest } from "./api.js";
import { getSecret, clearSecret } from "./vault.js";
import { isEs } from "./strings.js";
import { LOGO, isImmersive, topSpace, bottomSpace, pic, inputBar } from "./ui.js";
import { convStore } from "./convs.js";
import { parseTitles, resolveCards } from "./cards.js";
import { streamOn, cardsOn, engineOf } from "./settings.js";
import { pastedLink, linkCard } from "./link.js";
import { kiloAllowed, kiloAsk } from "./kilo.js";
import { planTool, toolCards } from "./tools.js";

export { convStore };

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

// go.copy only fits up to 500 characters and 6 lines.
const canCopy = (t) => t.length <= 500 && t.split("\n").length <= 6;

const MODEL_LINE = {
  "Gemini 2.0": ["Respuestas rápidas para lo que quieras saber.", "Quick answers for whatever you want to know."],
  "GPT-4o": ["Para conversar, recomendar y explicar con calma.", "For chatting, recommending and explaining at ease."],
  "GPT-4o mini": ["Una opción ligera para las preguntas de todos los días.", "A light option for everyday questions."],
  "DeepSeek AI": ["Otra voz para resolver tus dudas.", "Another voice to answer your questions."],
};
// [title, subtitle, full question] (es / en). The question is sent as is, so no [placeholders].
const STARTS = [
  ["Recomiéndame una película", "según mi ánimo de hoy", "Recomiéndame una película según mi ánimo de hoy. Pregúntame cómo me siento y qué género me apetece.", "Recommend me a movie", "based on my mood today", "Recommend me a movie based on my mood today. Ask me how I feel and what genre I'd like."],
  ["Explícame una serie", "sin spoilers", "Recomiéndame una serie y explícame de qué va, sin spoilers.", "Explain a series to me", "no spoilers", "Recommend me a series and explain what it is about, with no spoilers."],
  ["Un quiz de cine", "de 10 preguntas", "Hazme un quiz de 10 preguntas de cine con opciones, una por una, y al final dime mi puntaje.", "A movie quiz", "10 questions", "Give me a 10-question movie quiz with options, one at a time, and tell me my score at the end."],
  ["Algo para ver en familia", "para esta noche", "Recomiéndame 5 películas para ver en familia esta noche.", "Something for the family", "for tonight", "Recommend 5 movies to watch as a family tonight."],
];

// Empty chat: the model's greeting, centered in the free space (a plain Column: a ListView's `empty` is not stretched to the width).
function emptyView(model) {
  const [es, en] = MODEL_LINE[model] || ["", ""];
  const i = Math.max(0, MODEL_LABELS.indexOf(model));
  return { type: "Column", key: "msgs", weight: 1, mainAxisAlignment: "center", crossAxisAlignment: "center", padding: 16, gap: 12, children: [
    pic("empty-logo", "model-" + (i + 1), 80),
    { type: "Text", key: "empty-h", style: "h4", bold: true, textAlign: "center", alignSelf: "stretch", text: `¡${model} ya está activo!`, textEn: `${model} is now active!` },
    { type: "Text", key: "empty-p", style: "p", color: "muted", textAlign: "center", alignSelf: "stretch", text: es, textEn: en },
  ] };
}

// Starter cards: always right above the input while the chat is empty (outside the centered greeting, so they never fall off the height).
function startsStrip() {
  const q = isEs();
  return { type: "SingleChildScrollView", key: "empty-scroll", direction: "horizontal", padding: { x: 12, y: 4 }, children: [{ type: "Row", key: "empty-row", gap: 8, children: STARTS.map((c, n) => (
    { type: "Card", key: "start-" + n, variant: "filled", radius: "large", padding: 12, w: 200, onTap: follow(q ? c[2] : c[5]), children: [
      { type: "Column", key: "start-c" + n, gap: 4, children: [
        { type: "Text", key: "start-t" + n, style: "p", bold: true, maxLines: 2, text: c[0], textEn: c[3] },
        { type: "Text", key: "start-s" + n, style: "caption", color: "muted", maxLines: 2, text: c[1], textEn: c[4] },
      ] },
    ] })) }] };
}

const SEND = { event: "send", ui: [{ show: "typing" }], timeoutMs: 30000 };
const follow = (arg) => ({ event: "followup", arg, ui: [{ show: "typing" }], timeoutMs: 30000 });

// Typing effect: the reply is stored whole; the view shows it by sentences, one more step per 1 s tic.
// Replace revealPlan/shownText/revealStep to plug real streaming later.
const parts = (t) => t.match(/[^.!?\n]+[.!?]*\s*|\n+/g) || [t];
export const revealPlan = (text) => { const n = Math.min(5, Math.max(2, Math.ceil(text.length / 250)), parts(text).length); return n >= 2 ? n : 0; };
export const shownText = (text, step, steps) => { const p = parts(text); return p.slice(0, Math.ceil(p.length * step / steps)).join(""); };
export function revealStep(state) {
  const r = state.reveal;
  if (r && ++r.step >= r.steps) state.reveal = null;
  return { state };
}

const btn = (key, label, labelEn, icon, onPressed) => ({ type: "Button", variant: "secondary", key, icon, labelText: label, labelTextEn: labelEn, onPressed });
const sepNode = (m, i) => ({ type: "Row", key: "sep-" + i, justify: "center", padding: { y: 4 }, children: [
  { type: "Text", key: "sept-" + i, style: "caption", color: "muted", time: m.at, timeFormat: "clock" },
] });
const needSep = (m, prev) => !!m.at && (!prev || !prev.at || m.at - prev.at > 30 * 60000 || new Date(m.at).toDateString() !== new Date(prev.at).toDateString());

function userRow(m, i) {
  return { type: "Row", key: "row-" + i, justify: "end", padding: { x: 12, y: 4 }, children: [
    { type: "Card", key: "bubble-" + i, variant: "filled", background: "surfaceVariant", radius: "large", maxWidthFraction: 0.85, padding: 12,
      children: chunks(m.text).map((t, j) => ({ type: "Text", key: `bt-${i}-${j}`, text: t })) },
  ] };
}

// A reply as one Text per line (Kino has no line height: separate blocks give a list its air), each under Text's 2000 chars.
const paragraphs = (text) => String(text).split(/\n+/).filter((l) => l.trim()).flatMap(chunks);

const cardStrip = (m, i, loading) => {
  const kids = loading ? Array.from({ length: m.titles ? m.titles.length : 4 }, (_, j) => ({ type: "Skeleton", key: `sk-${i}-${j}`, shape: "card", w: 160, h: 320 }))
    : m.cards.map((c, j) => movieCard(c, i, j));
  return { type: "SingleChildScrollView", key: `mv-scroll-${i}`, direction: "horizontal", padding: { y: 4 }, children: [{ type: "Row", key: `mv-row-${i}`, gap: 12, crossAxisAlignment: "start", children: kids }] };
};

// The id Kino keys a plugin's title by: the plugin's own, else one made from its ref (1 to 128 of A-Z a-z 0-9 . _ ~ -).
const sourceId = (c) => c.source.id || ("t" + [...c.source.ref].reduce((h, ch) => (h * 31 + ch.codePointAt(0)) >>> 0, 7).toString(36));

function movieCard(c, i, j) {
  const meta = [c.year, c.rating ? "★" + c.rating : null].filter(Boolean).join(" · ");
  const open = { go: { titleByIds: { tmdb: c.tmdb, kind: c.kind, title: c.title, ...(c.year ? { year: c.year } : {}) } } };
  return { type: "Card", key: `mv-${i}-${j}`, variant: "filled", radius: "large", flush: true, elevation: 2, w: 160, onTap: open, children: [
      { type: "Column", key: `mv-c-${i}-${j}`, gap: 4, children: [
        { type: "Image", key: `mv-p-${i}-${j}`, ...(c.poster ? { url: c.poster } : {}), alt: c.title, aspect: "2:3", fit: "cover", radius: "medium", fallback: { type: "Icon", key: `mv-f-${i}-${j}`, name: "movie" } },
        { type: "Column", key: `mv-t-${i}-${j}`, gap: 8, padding: 12, children: [
          { type: "Text", key: `mv-n-${i}-${j}`, style: "p", bold: true, maxLines: 2, text: c.title },
          ...(meta ? [{ type: "Text", key: `mv-m-${i}-${j}`, style: "caption", color: "muted", text: meta }] : []),
          ...(c.plugins || []).map((p, k) => ({ type: "Badge", key: `mv-b-${i}-${j}-${k}`, text: "En " + p, textEn: "On " + p })),
          // Kino's title page: every source the person has, one tap from playing (a screen cannot play another plugin's movie).
          c.play
            // A series a plugin has: its first chapter plays in that plugin (Kino opens the series there when it has no S1E1).
            ? { type: "Button", key: `mv-go-${i}-${j}`, variant: "primary", icon: "play", labelText: "Ep. 1", labelTextEn: "Ep. 1",
              onPressed: { go: { episode: { origin: c.play.origin, ref: c.play.ref, season: 1, episode: 1, ...(c.play.id ? { id: c.play.id } : {}), title: c.title.slice(0, 200) } } } }
            : c.source
              // A movie a plugin has: its own card (hidden, with `origin`) lets go.play start it there at once.
              ? { type: "Button", key: `mv-go-${i}-${j}`, variant: "primary", icon: "play", labelText: "Ver", labelTextEn: "Watch",
                onPressed: { go: { play: { ref: c.source.ref, kind: c.source.kind, id: sourceId(c), title: c.title.slice(0, 200) } } } }
              : { type: "Button", key: `mv-go-${i}-${j}`, variant: "primary", icon: "play", labelText: "Ver", labelTextEn: "Watch", onPressed: open },
          ...(c.source ? [{ type: "titleCard", key: `mv-src-${i}-${j}`, hidden: true,
            item: { id: sourceId(c), ref: c.source.ref, title: c.title.slice(0, 200), kind: c.source.kind, origin: c.source.origin, ...(c.poster ? { poster: c.poster } : {}) } }] : []),
        ] },
      ] },
    ] };
}

function botRow(m, i, { tv, last, busy, shown, cardsLoading, installed }) {
  const texts = m.textEn ? [{ type: "Text", key: `bt-${i}-0`, text: m.text, textEn: m.textEn }]
    : paragraphs(shown).map((t, j) => ({ type: "Text", key: `bt-${i}-${j}`, text: t }));
  const items = [];
  if (!m.error && canCopy(m.text)) items.push({ label: "Copiar", labelEn: "Copy", onTap: { go: { copy: { text: m.text, label: "ClaudIA" } } } });
  if (!m.error && !tv) items.push({ label: "Compartir como imagen", labelEn: "Share as image", onTap: { event: "share", arg: String(i) } });
  const kids = [
    { type: "Row", key: "bh-" + i, crossAxisAlignment: "center", gap: 8, children: [
      { type: "CircleAvatar", key: "av-" + i, image: LOGO, radius: 14, labelText: "ClaudIA" },
      { type: "Text", key: "bn-" + i, style: "p", bold: true, weight: 1, text: "ClaudIA" },
      ...(items.length ? [{ type: "IconButton", key: "more-" + i, icon: "more_vert", labelText: "Más", labelTextEn: "More", onPressed: { ui: [{ open: "menu-" + i }] } }] : []),
    ] },
    ...(items.length ? [{ type: "PopupMenuButton", key: "menu-" + i, anchor: "more-" + i, items }] : []),
    { type: "Column", key: "bubble-" + i, gap: 8, animate: { duration: 300, curve: "ease" }, children: texts },
  ];
  if (m.link) kids.push(linkCard(m.link, i, installed));
  if (!m.error && shown === m.text) {
    if (m.cards && m.cards.length) kids.push(cardStrip(m, i, false));
    else if (cardsLoading) kids.push(cardStrip(m, i, true));
  }
  if (m.error) kids.push({ type: "TextButton", key: "retry-" + i, labelText: "Reintentar", labelTextEn: "Retry", onPressed: { event: "retry", arg: m.retry, ui: [{ show: "typing" }], timeoutMs: 30000 } });
  if (last && !busy && !m.error) {
    kids.push({ type: "SingleChildScrollView", key: "chips-scroll-" + i, direction: "horizontal", children: [{ type: "Row", key: "chips-" + i, gap: 8, children: [
      btn("regen", "Regenerar", "Regenerate", "refresh", { event: "regen", ui: [{ show: "typing" }], timeoutMs: 30000 }),
      ...(canCopy(m.text) ? [btn("copy", "Copiar", "Copy", "copy", { go: { copy: { text: m.text, label: "ClaudIA" } } })] : []),
      ...(!tv ? [btn("share", "Compartir", "Share", "share", { event: "share", arg: String(i) })] : []),
    ] }] });
  }
  return { type: "Column", key: "row-" + i, crossAxisAlignment: "start", gap: 12, padding: { x: 12, y: 8 }, children: kids };
}

// While a stream runs: the bot bubble whose Text (key "live") Kino fills by itself.
const liveBubble = (cards, searching) => ({ type: "Column", key: "row-live", crossAxisAlignment: "start", gap: 12, padding: { x: 12, y: 8 }, children: [
  { type: "Row", key: "bh-live", crossAxisAlignment: "center", gap: 8, children: [
    { type: "CircleAvatar", key: "av-live", image: LOGO, radius: 14, labelText: "ClaudIA" },
    { type: "Text", key: "bn-live", style: "p", bold: true, weight: 1, text: "ClaudIA" },
  ] },
  { type: "Text", key: "live", text: "…" },
  ...(cards ? [cardStrip({ cards }, "live", false)] : searching ? [cardStrip({}, "live", true)] : []),
] });

// The "typing" bubble always exists in the tree; `hidden` follows the pending turn.
const typingBubble = (pending) => ({ type: "Row", key: "typing", hidden: !pending, crossAxisAlignment: "center", gap: 8, padding: { x: 12, y: 4 }, children: [
  { type: "CircleAvatar", key: "typing-av", image: LOGO, radius: 14, labelText: "ClaudIA" },
  { type: "CircularProgressIndicator", key: "typing-ld" },
  { type: "Text", key: "typing-t", style: "caption", color: "muted", text: "ClaudIA está escribiendo…", textEn: "ClaudIA is typing…" },
] });

// Root timer: one tic per second while a reply is to fetch, to reveal, or its suggestions are to fetch.
export const everyOf = (state) => (state.pending ? { ms: 1000, event: "reply" } : state.needTools ? { ms: 1000, event: "tools" } : state.reveal ? { ms: 1000, event: "reveal" } : state.needCards ? { ms: 1000, event: "cards" } : state.needSuggest ? { ms: 1000, event: "suggest" } : undefined);

export function chatView(state, ctx = {}) {
  const { messages, suggests } = convStore.load(state.convId);
  const tv = ctx.device === "tv";
  const imm = isImmersive(ctx);
  const rev = state.reveal && state.reveal.conv === state.convId ? state.reveal : null;
  const mine = !!state.pending && (state.pending.convId || state.convId) === state.convId; // a turn pending for ANOTHER conversation shows nothing here
  const live = !!state.live && state.live.convId === state.convId;
  const busy = mine || live || !!rev;
  const searching = !!state.needTools && state.needTools.convId === state.convId;
  const tc = state.toolCards && state.toolCards.convId === state.convId ? state.toolCards : null;
  const items = [];
  messages.forEach((m, i) => {
    if (needSep(m, messages[i - 1])) items.push(sepNode(m, i));
    if (m.role === "user") items.push(userRow(m, i));
    else items.push(botRow(m, i, { tv, last: i === messages.length - 1, busy, shown: rev && rev.at === i ? shownText(m.text, rev.step, rev.steps) : m.text,
      cardsLoading: i === messages.length - 1 && (state.needCards === state.convId || (searching && m.at >= state.needTools.at)), installed: ctx.installed }));
  });
  if (live) items.push(liveBubble(tc && tc.cards, searching));
  if (messages.length && messages[messages.length - 1].role === "bot" && !messages[messages.length - 1].error && suggests.length && !busy) {
    suggests.slice(0, 2).forEach((s, i) => items.push({ type: "Card", key: "sg-" + i, variant: "filled", background: "surfaceVariant", radius: "large", padding: 12, margin: { x: 12, y: 4 }, onTap: follow(s), children: [
      { type: "Row", key: "sg-r" + i, crossAxisAlignment: "center", gap: 8, children: [
        { type: "Text", key: "sg-t" + i, style: "p", weight: 1, maxLines: 3, text: s },
        { type: "Icon", key: "sg-i" + i, name: "arrow_forward" },
      ] },
    ] }));
  }
  const head = [
    { type: "IconButton", key: "back", icon: "arrow_back", labelText: "Atrás", labelTextEn: "Back", onPressed: { event: "back" } },
    { type: "Text", key: "hd-name", style: "h5", bold: true, weight: 1, text: "ClaudIA" },
    { type: "Button", variant: "secondary", key: "model-btn", labelText: state.model + " ▾", onPressed: { ui: [{ open: "model-menu" }] } },
    { type: "IconButton", key: "newchat", icon: "edit", labelText: "Nuevo chat", labelTextEn: "New chat", onPressed: { event: "newChat" } },
    ...(imm ? [{ type: "SizedBox", key: "hd-close", w: 48 }] : []),
  ];
  return {
    type: "Scaffold", key: "chat",
    body: { type: "Column", key: "chat-col", children: [
      ...(imm ? [topSpace(ctx, "hd-top")] : []),
      { type: "Row", key: "top-row", crossAxisAlignment: "center", gap: 4, padding: { x: 8, y: 4 }, children: head },
      { type: "PopupMenuButton", key: "model-menu", anchor: "model-btn", items: MODEL_LABELS.map((l) => ({ label: l, onTap: { event: "model", arg: l } })) },
      messages.length ? { type: "ListView", key: "msgs", weight: 1, stickToBottom: true, newItemsHint: true, items } : emptyView(state.model),
      typingBubble(mine), // outside the list: it must exist while the list still draws its `empty`
      ...(messages.length ? [] : [startsStrip()]),
      { type: "Column", key: "input-row", padding: { x: 12, y: 8 }, children: [inputBar("input", {
        field: { type: "TextField", key: "msg", maxLength: 2000, hint: "Escribe un mensaje", hintEn: "Type a message", onSubmitted: SEND },
        send: SEND, loading: mine || live,
        menu: [
          { label: "Nueva conversación", labelEn: "New chat", icon: "add", onTap: { event: "newChat" } },
          { label: "Conversaciones", labelEn: "Conversations", icon: "list", onTap: { event: "history" } },
        ],
      })] },
      ...bottomSpace(ctx, "in-bottom"),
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
export async function startTurn(state, text, push, ctx = {}) {
  if (push) await onSend(state, text);
  // A pasted link is not a question: it gets its card (Kino Resolver plays it) and no AI call.
  const link = pastedLink(text);
  if (link) {
    const d = convStore.load(state.convId);
    d.messages.push({ role: "bot", at: Date.now(), link, text: "Encontré un enlace. Tócalo para reproducirlo: Kino Resolver busca el video.", textEn: "I found a link. Tap it to play: Kino Resolver finds the video." });
    convStore.save(state.convId, d);
    state.needTools = null;
    hide(state);
    return { state };
  }
  try {
    const { jwtSecret } = await getSecret();
    state.needSuggest = false;
    state.needCards = null;
    state.reveal = null;
    state.toolCards = null;
    state.needTools = cardsOn() ? { convId: state.convId, text, at: Date.now() } : null;
    if (canStream(state, ctx)) {
      const cid = state.convId;
      state.live = { convId: cid, text };
      const { headers, body } = chatRequest(jwtSecret, text, MODELS[state.model], historyFor(cid, text), { system: system() });
      return { state, stream: { key: "live", request: { url: STREAM_URL, method: "POST", headers, body }, format: "sse", pick: "data.content", done: "streamDone" } };
    }
    state.pending = { text, convId: state.convId };
  } catch (e) {
    fail(state, text, e, state.convId);
  }
  return { state };
}

// Real streaming only with Kino's "stream" cap and a model whose chatStream works (Gemini and DeepSeek fail there).
const canStream = (state, ctx) => streamOn() && engineOf() !== "kilo" && Array.isArray(ctx.caps) && ctx.caps.includes("stream") && (state.model === "GPT-4o" || state.model === "GPT-4o mini");
const system = () => (isEs() ? SYSTEM_ES : SYSTEM_EN);

// The history sent with a prompt: no error bubbles, no 20+ tail, and without the prompt itself (the request appends it).
function historyFor(cid, text) {
  const history = convStore.load(cid).messages.filter((m) => !m.error);
  const last = history[history.length - 1];
  if (last && last.role === "user" && last.text === text) history.pop();
  return history.slice(-20);
}

// The stream's end: save what arrived; with nothing, fall back to the classic reply tic.
export function streamDone(state, arg = {}) {
  const live = state.live;
  state.live = null;
  if (!live) return { state };
  const text = typeof arg.text === "string" ? arg.text.trim() : "";
  if (text && (!arg.error || arg.error === "cancelled")) {
    const d = convStore.load(live.convId);
    d.messages = d.messages.filter((m) => !(m.error && m.retry === live.text));
    saveReply(state, live.convId, d, text, false);
  } else state.pending = { text: live.text, convId: live.convId };
  return { state };
}

function saveReply(state, cid, d, raw, reveal) {
  const reply = raw.replace(/\*\*(.+?)\*\*/g, "$1").replace(/^#{1,6}\s+/gm, "");
  const { text: clean, titles } = parseTitles(reply);
  const found = state.toolCards && state.toolCards.convId === cid ? state.toolCards.cards : null;
  if (found) state.toolCards = null;
  d.messages.push({ role: "bot", text: clean || reply, at: Date.now(), ...(found ? { cards: found } : titles.length ? { titles } : {}) });
  d.suggests = [];
  convStore.save(cid, d);
  state.pending = null;
  state.needSuggest = cid;
  state.needCards = !found && titles.length && cardsOn() ? cid : null;
  const steps = reveal ? revealPlan(clean) : 0;
  if (steps) state.reveal = { conv: cid, at: Math.min(d.messages.length, 40) - 1, step: 1, steps };
  hide(state);
}

function fail(state, text, e, cid = state.convId) {
  if (e && e.code === "unauthorized") clearSecret();
  const net = e && e.code === "network";
  const d = convStore.load(cid);
  d.messages = d.messages.filter((m) => !(m.error && m.retry === text));
  d.messages.push({ role: "bot", error: true, retry: text, at: Date.now(),
    text: net ? "Sin conexión. Revisa tu internet e inténtalo de nuevo." : "ClaudIA no está disponible en este momento. Inténtalo de nuevo.",
    textEn: net ? "No connection. Check your internet and try again." : "ClaudIA is not available right now. Please try again." });
  convStore.save(cid, d);
  state.pending = null;
  state.reveal = null;
  hide(state);
}

const SYSTEM_ES = "Eres ClaudIA, un asistente de inteligencia artificial dentro de la app Kino, experta en películas, series y anime, sin dejar de ayudar con cualquier otra cosa. Responde en español, claro y conciso, en texto plano sin markdown (nada de ** ni #). La app busca en TMDB y muestra debajo de tu respuesta las fichas reales de las películas o series. Si la persona pide recomendaciones, listas, estrenos o lo que está de moda, escribe solo una introducción breve de una o dos frases, sin enumerar títulos. Para cualquier otra pregunta, responde de forma breve y directa.";
const SYSTEM_EN = "You are ClaudIA, an AI assistant inside the Kino app, an expert in movies, series and anime who still helps with anything else. Reply in English, clearly and concisely, in plain text without markdown (no ** or #). The app searches TMDB and shows the real movie or series cards under your reply. When the person asks for recommendations, lists, new releases or what is trending, write only a short one- or two-sentence introduction, without listing titles. For anything else, answer briefly and directly.";

// The "reply" tic: one chat call; the pending turn always ends here, with the answer or a friendly error bubble.
export async function runTurn(state, text = state.pending && state.pending.text) {
  if (!text) { state.pending = null; hide(state); return { state }; }
  const cid = (state.pending && state.pending.convId) || state.convId; // the answer goes where the question was asked
  try {
    const d = convStore.load(cid);
    d.messages = d.messages.filter((m) => !(m.error && m.retry === text)); // a retry replaces its old error bubble
    const { jwtSecret } = await getSecret();
    saveReply(state, cid, d, await answer(jwtSecret, text, cid, state), true);
  } catch (e) { fail(state, text, e, cid); }
  return { state };
}

// One reply: begamob (the main engine) writes it; Kilo backs it up when begamob fails, and writes it first with "Solo Kilo".
async function answer(jwtSecret, text, cid, state) {
  const engine = engineOf();
  const hist = historyFor(cid, text);
  const viaKilo = async () => {
    if (!kiloAllowed(engine)) return null;
    const messages = [...hist.slice(-10).map((h) => ({ role: h.role === "user" ? "user" : "assistant", content: String(h.text || "").slice(0, 2000) })), { role: "user", content: String(text).slice(0, 4000) }];
    const r = await kiloAsk({ system: system(), messages, maxChars: 4000 }, 15000);
    return r && r.text ? r.text : null;
  };
  if (engine === "kilo") { const t = await viaKilo(); if (t) return t; }
  try { return await chat(jwtSecret, text, MODELS[state.model], hist, { system: system() }); }
  catch (e) { const t = engine === "kilo" ? null : await viaKilo(); if (t) return t; throw e; }
}

// The "suggest" tic: never throws, always clears needSuggest (3 failed tics switch the timer off).
export async function runSuggest(state) {
  const cid = typeof state.needSuggest === "string" ? state.needSuggest : state.convId;
  state.needSuggest = false;
  try {
    const d = convStore.load(cid);
    const last = d.messages[d.messages.length - 1];
    if (!last || last.role !== "bot" || last.error) return { state };
    const { jwtSecret } = await getSecret();
    d.suggests = await suggest(jwtSecret, last.text, MODELS[state.model], isEs() ? "es" : "en");
    convStore.save(cid, d);
  } catch (e) { /* suggestions are optional */ }
  return { state };
}

// Regenerate: drop everything after the last question and ask it again (two phases, like a send).
export async function regen(state, ctx = {}) {
  if (state.pending || state.live) return { state };
  const d = convStore.load(state.convId);
  const u = d.messages.map((m) => m.role).lastIndexOf("user");
  if (u < 0) return { state };
  const text = d.messages[u].text;
  d.messages = d.messages.slice(0, u + 1);
  d.suggests = [];
  convStore.save(state.convId, d);
  return startTurn(state, text, false, ctx);
}

// The "tools" tic (with the reply, in parallel): the planner picks one TMDB search and its cards go on the reply, or wait for it in
// state.toolCards while it streams. Never throws; no cards just means none.
export async function runTools(state) {
  const job = state.needTools;
  state.needTools = null;
  if (!job) return { state };
  let cards = [];
  try {
    const { jwtSecret } = await getSecret();
    cards = await toolCards(await planTool(jwtSecret, job.text, historyFor(job.convId, job.text), engineOf()));
  } catch (e) { cards = []; }
  if (!cards.length) return { state };
  const d = convStore.load(job.convId);
  const m = [...d.messages].reverse().find((x) => x.role === "bot" && !x.error && x.at >= job.at);
  if (m) { if (!m.cards) { m.cards = cards; delete m.titles; convStore.save(job.convId, d); } }
  else state.toolCards = { convId: job.convId, cards };
  return { state };
}

// The "cards" tic (after the reply): resolve the last answer's titles and save the cards on that message. Never throws.
export async function runCards(state) {
  const cid = typeof state.needCards === "string" ? state.needCards : state.convId;
  state.needCards = null;
  try {
    const d = convStore.load(cid);
    const m = d.messages[d.messages.length - 1];
    if (!m || m.role !== "bot" || !m.titles || m.cards) return { state };
    const cards = await resolveCards(m.titles);
    const again = convStore.load(cid); // the person may have written meanwhile: save on the same message
    const same = again.messages.find((x) => x.at === m.at && x.role === "bot");
    if (same) { same.cards = cards; convStore.save(cid, again); }
  } catch (e) { /* cards are optional */ }
  return { state };
}
