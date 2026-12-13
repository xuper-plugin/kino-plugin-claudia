// Chat tab: bubbles + follow-ups. History lives in kino.storage per convId; state only carries {tab, convId, model}.
import { MODELS, MODEL_LABELS, chat, suggest } from "./api.js";
import { getSecret, clearSecret } from "./vault.js";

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

export function chatView(state) {
  const { messages, suggests } = convStore.load(state.convId);
  const children = messages.map((m, i) => {
    const mine = m.role === "user";
    const texts = m.textEn ? [{ type: "Text", key: `bt-${i}-0`, text: m.text, textEn: m.textEn }]
      : chunks(m.text).map((t, j) => ({ type: "Text", key: `bt-${i}-${j}`, text: t }));
    const kids = [{ type: "Card", key: "bubble-" + i, variant: mine ? "filled" : "outlined", maxWidthFraction: 0.85, padding: 12, children: texts }];
    if (m.error) kids.push({ type: "TextButton", key: "retry-" + i, labelText: "Reintentar", labelTextEn: "Retry", onPressed: { event: "retry", arg: m.retry, timeoutMs: 30000 } });
    return { type: "Column", key: "row-" + i, crossAxisAlignment: mine ? "end" : "start", padding: { x: 8, y: 4 }, children: kids };
  });
  if (messages.length && messages[messages.length - 1].role === "bot") {
    suggests.forEach((s, i) => children.push({ type: "ListTile", key: "sg-" + i, title: s, onTap: { event: "followup", arg: s, timeoutMs: 30000 } }));
  }
  return {
    type: "Scaffold", key: "chat",
    appBar: { type: "AppBar", key: "bar", title: "ClaudIA" },
    body: { type: "Column", key: "chat-col", children: [
      { type: "Row", key: "top-row", children: [
        { type: "DropdownButton", key: "model", flex: 1, value: state.model, options: MODEL_LABELS.map((l) => ({ value: l, label: l })), onChanged: "model" },
        { type: "IconButton", key: "newchat", icon: "delete", labelText: "Nueva conversación", labelTextEn: "New chat", onPressed: { event: "newChat" }, confirm: "¿Borrar esta conversación?", confirmEn: "Delete this conversation?" },
      ] },
      { type: "ListView", key: "msgs", flex: 1, stickToBottom: true, items: children,
        empty: { type: "Text", key: "empty", style: "p", color: "muted", textAlign: "center", padding: 24,
          text: "Pregúntame lo que quieras, o elige una plantilla en Asistente.", textEn: "Ask me anything, or pick a template in Assistant." } },
      { type: "Row", key: "input-row", padding: 8, children: [
        { type: "TextField", key: "msg", flex: 1, hint: "Escribe un mensaje", hintEn: "Type a message", onSubmitted: { event: "send", timeoutMs: 30000 } },
        { type: "IconButton", key: "send", icon: "send", labelText: "Enviar", labelTextEn: "Send", onPressed: { event: "send", timeoutMs: 30000 } },
      ] },
    ] },
  };
}

export async function onSend(state, text) {
  const d = convStore.load(state.convId);
  d.messages.push({ role: "user", text });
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
    d.messages.push({ role: "bot", text: reply });
    d.suggests = [];
    convStore.save(state.convId, d); // reply is safe even if suggest fails
    if (Date.now() - t0 < 15000) { try { d.suggests = await suggest(jwtSecret, reply, model); } catch (e) { d.suggests = []; } }
  } catch (e) {
    if (e && e.code === "unauthorized") clearSecret();
    const net = e && e.code === "network";
    d.messages.push({ role: "bot", error: true, retry: text,
      text: net ? "Sin conexión. Revisa tu internet e inténtalo de nuevo." : "ClaudIA no está disponible en este momento. Inténtalo de nuevo.",
      textEn: net ? "No connection. Check your internet and try again." : "ClaudIA is not available right now. Please try again." });
  }
  convStore.save(state.convId, d);
  return { state };
}
