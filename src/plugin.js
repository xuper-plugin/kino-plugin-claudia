import { MODEL_LABELS } from "./api.js";
import { isSupporter, enter, welcomeView, KOFI, CAFECITO } from "./welcome.js";
import { chatView, startTurn, runTurn, runSuggest, everyOf, revealStep, regen, runCards, streamDone } from "./chat.js";
import { homeView, historyView } from "./home.js";
import { listConvs, newId } from "./convs.js";
import { assistantView, catView, pickPrompt } from "./assistant.js";
import { isEs } from "./strings.js";
import { isImmersive } from "./ui.js";

const savedModel = () => { const m = kino.storage.get("model"); return MODEL_LABELS.includes(m) ? m : null; };
const init = (state) => { state.model = state.model || savedModel() || MODEL_LABELS[0]; state.convId = state.convId || newId(); state.tab = state.tab || "chat"; return state; };
const openChat = (state) => ({ state, route: { push: "chat", params: { id: state.convId } } });

export async function screen({ state = {}, route, ...ctx } = {}) {
  if (!isSupporter()) return welcomeView(ctx);
  init(state);
  const name = (route && route.name) || "main";
  const assistant = state.tab === "assistant";
  const sub = name === "chat" || name === "cat" || name === "history";
  const v = name === "chat" ? chatView(state, ctx) : name === "cat" ? catView(route.params && route.params.id, ctx) : name === "history" ? historyView(ctx)
    : assistant ? assistantView(state, ctx) : homeView(state, ctx);
  return {
    type: "Scaffold", key: "root", ...(isImmersive(ctx) ? { immersive: true } : {}),
    body: v.body,
    ...(Array.isArray(ctx.caps) && ctx.caps.includes("lifecycle") ? { lifecycle: { show: "lcShow", close: "lcClose" } } : {}),
    ...(everyOf(state) ? { every: everyOf(state) } : {}),
    ...(sub ? {} : { bottomNavigationBar: { type: "NavigationBar", key: "nav", value: assistant ? "assistant" : "chat", onChanged: "tab", items: [
      { key: "chat", icon: "magic", label: "Chat", labelEn: "Chat" },
      { key: "assistant", icon: "list", label: "Asistente", labelEn: "Assistant" },
    ] } }),
  };
}

const draftKey = (id) => "draft:" + id;
const fresh = (state) => { state.convId = newId(); state.reveal = null; };

export async function screenEvent({ name, value, arg, state = {}, ...ctx } = {}) {
  const v = arg ?? value;
  switch (name) {
    case "pwEnter": enter(); state.tab = "chat"; return { state: init(state) };
    case "pwKofi": return { go: { url: KOFI } };
    case "pwCafecito": return { go: { url: CAFECITO } };
    case "tab": state.tab = v === "assistant" ? "assistant" : "chat"; return { state: init(state) };
    case "back": return { state, route: { pop: true } };
    case "history": return { state: init(state), route: { push: "history" } };
    case "openCat": return { state: init(state), route: { push: "cat", params: { id: String(v) } } };
    case "asFilter": state.filter = v === "all" || pickPrompt(v + ":0") ? v : "all"; return { state: init(state) };
    case "openConv": init(state); if (listConvs().some((e) => e.id === v)) { state.convId = v; state.reveal = null; state.inputs = { ...state.inputs, msg: kino.storage.get(draftKey(v)) || "" }; return openChat(state); } return { state };
    case "model": if (MODEL_LABELS.includes(v)) { state.model = v; kino.storage.set("model", v); } return { state: init(state) };
    case "share": return /^\d+$/.test(String(v)) && ctx.device !== "tv" ? { share: { key: "bubble-" + v } } : { state };
    case "newChat": init(state); fresh(state); state.inputs = { ...state.inputs, msg: "" }; return { state };
    case "reply": try { return await runTurn(state); } catch (e) { state.pending = null; return { state }; }
    case "reveal": return revealStep(state);
    case "cards": try { return await runCards(state); } catch (e) { state.needCards = null; return { state }; }
    case "suggest": try { return await runSuggest(state); } catch (e) { state.needSuggest = false; return { state }; }
    case "regen": init(state); return regen(state, ctx);
    case "streamDone": return streamDone(state, arg ?? value);
    case "lcShow": state.seen = (state.seen || 0) + 1; return { state };
    case "lcClose": { // the unsent text of the chat field survives per conversation
      const msg = String(state.inputs?.msg || "");
      if (state.convId) { if (msg.trim()) kino.storage.set(draftKey(state.convId), msg); else kino.storage.remove(draftKey(state.convId)); }
      return { state };
    }
    case "homeSend": {
      init(state);
      const text = String(value ?? state.inputs?.homeMsg ?? "").trim();
      if (!text || state.pending || state.live) return { state };
      fresh(state);
      const out = await startTurn(state, text, true, ctx);
      out.state.inputs = { ...state.inputs, homeMsg: "" };
      return { ...out, route: { push: "chat", params: { id: state.convId } } };
    }
    case "send": case "followup": case "retry": {
      init(state);
      const text = String(name === "send" ? value ?? state.inputs?.msg ?? "" : v ?? "").trim();
      if (!text || state.pending || state.live) { state.ui = { ...state.ui, hidden: { ...state.ui?.hidden, typing: !state.pending } }; return { state }; }
      const out = await startTurn(state, text, name !== "retry", ctx);
      if (name === "send") { out.state.inputs = { ...state.inputs, msg: "" }; kino.storage.remove(draftKey(state.convId)); }
      return out;
    }
    case "asPick": {
      init(state);
      const p = pickPrompt(v);
      if (!p) return { state };
      fresh(state);
      state.tab = "chat";
      state.inputs = { ...(state.inputs || {}), msg: isEs() ? p.text : p.textEn };
      return openChat(state);
    }
    default: return null;
  }
}
export { proto_ai_ask } from "./door.js";
