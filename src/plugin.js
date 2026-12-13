import { MODEL_LABELS } from "./api.js";
import { isSupporter, enter, welcomeView, KOFI, CAFECITO } from "./welcome.js";
import { chatView, onSend, runTurn } from "./chat.js";
import { assistantView, pickPrompt } from "./assistant.js";
import { isEs } from "./strings.js";
import { isImmersive } from "./ui.js";

const savedModel = () => { const m = kino.storage.get("model"); return MODEL_LABELS.includes(m) ? m : null; };
const init = (state) => { state.model = state.model || savedModel() || MODEL_LABELS[0]; state.convId = state.convId || "main"; state.tab = state.tab || "chat"; return state; };

export async function screen({ state = {}, ...ctx } = {}) {
  if (!isSupporter()) return welcomeView(ctx);
  init(state);
  const assistant = state.tab === "assistant";
  const v = assistant ? assistantView(state, ctx) : chatView(state, ctx);
  return {
    type: "Scaffold", key: "root", ...(isImmersive(ctx) ? { immersive: true } : {}),
    body: v.body,
    bottomNavigationBar: { type: "NavigationBar", key: "nav", value: assistant ? "assistant" : "chat", onChanged: "tab", items: [
      { key: "chat", icon: "magic", label: "Chat", labelEn: "Chat" },
      { key: "assistant", icon: "list", label: "Asistente", labelEn: "Assistant" },
    ] },
  };
}

async function turn(state, text) {
  try { return await runTurn(state, text); } catch (e) { return { state }; }
}

export async function screenEvent({ name, value, arg, state = {}, ...ctx } = {}) {
  const v = arg ?? value;
  switch (name) {
    case "pwEnter": enter(); state.tab = "chat"; return { state: init(state) };
    case "pwKofi": return { go: { url: KOFI } };
    case "pwCafecito": return { go: { url: CAFECITO } };
    case "tab": state.tab = v === "assistant" ? "assistant" : "chat"; return { state: init(state) };
    case "model": if (MODEL_LABELS.includes(v)) { state.model = v; kino.storage.set("model", v); } return { state: init(state) };
    case "share": return /^\d+$/.test(String(v)) && ctx.device !== "tv" ? { share: { key: "bubble-" + v } } : { state };
    case "newChat": init(state); kino.storage.remove("conv:" + state.convId); return { state };
    case "send": {
      init(state);
      const text = String(value ?? state.inputs?.msg ?? "").trim();
      if (!text) return { state };
      await onSend(state, text);
      const out = await turn(state, text);
      return { state: { ...out.state, inputs: { ...state.inputs, msg: "" } } };
    }
    case "followup": case "retry": {
      init(state);
      if (!v) return { state };
      if (name === "followup") await onSend(state, String(v));
      return turn(state, String(v));
    }
    case "asPick": {
      init(state);
      const p = pickPrompt(v);
      state.tab = "chat";
      if (p) state.inputs = { ...(state.inputs || {}), msg: isEs() ? p.text : p.textEn };
      return { state };
    }
    default: return null;
  }
}
export { proto_ai_ask } from "./door.js";
