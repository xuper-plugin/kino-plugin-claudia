import { MODEL_LABELS } from "./api.js";
import { isSupporter, enter, welcomeView, KOFI, CAFECITO } from "./welcome.js";
import { chatView, startTurn, runTurn, runSuggest, everyOf } from "./chat.js";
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
    ...(everyOf(state) ? { every: everyOf(state) } : {}),
    bottomNavigationBar: { type: "NavigationBar", key: "nav", value: assistant ? "assistant" : "chat", onChanged: "tab", items: [
      { key: "chat", icon: "magic", label: "Chat", labelEn: "Chat" },
      { key: "assistant", icon: "list", label: "Asistente", labelEn: "Assistant" },
    ] },
  };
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
    case "reply": try { return await runTurn(state); } catch (e) { delete state.pending; return { state }; }
    case "suggest": try { return await runSuggest(state); } catch (e) { state.needSuggest = false; return { state }; }
    case "send": case "followup": case "retry": {
      init(state);
      const text = String(name === "send" ? value ?? state.inputs?.msg ?? "" : v ?? "").trim();
      if (!text || state.pending) { state.ui = { ...state.ui, hidden: { ...state.ui?.hidden, typing: !state.pending } }; return { state }; }
      const out = await startTurn(state, text, name !== "retry");
      if (name === "send") out.state.inputs = { ...state.inputs, msg: "" };
      return out;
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
