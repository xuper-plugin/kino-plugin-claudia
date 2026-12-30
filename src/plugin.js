import { MODEL_LABELS } from "./api.js";
import { isSupporter, enter, welcomeView, KOFI, CAFECITO } from "./welcome.js";
import { chatView, startTurn, runTurn, runSuggest, everyOf, revealStep, regen, runCards, runTools, streamDone } from "./chat.js";
import { homeView, historyView } from "./home.js";
import { listConvs, newId, clearConvs } from "./convs.js";
import { settingsView, setFlag, setEngine } from "./settings.js";
import { assistantView, catView, pickPrompt } from "./assistant.js";
import { isEs } from "./strings.js";
import { isImmersive, tabBar, TABS } from "./ui.js";
import { linkStream } from "./link.js";

const savedModel = () => { const m = kino.storage.get("model"); return MODEL_LABELS.includes(m) ? m : null; };
const init = (state) => { state.model = state.model || savedModel() || MODEL_LABELS[0]; state.convId = state.convId || newId(); state.tab = state.tab || "chat"; return state; };
const openChat = (state) => ({ state, route: { push: "chat", params: { id: state.convId } } });

export async function screen({ state = {}, route, ...ctx } = {}) {
  if (!isSupporter()) return welcomeView(ctx);
  init(state);
  const name = (route && route.name) || "main";
  const tab = TABS.some((t) => t.key === state.tab) ? state.tab : "chat";
  const sub = name === "chat" || name === "cat" || name === "history";
  const v = name === "chat" ? chatView(state, ctx) : name === "cat" ? catView(route.params && route.params.id, ctx) : name === "history" ? historyView(ctx)
    : tab === "assistant" ? assistantView(state, ctx) : tab === "settings" ? settingsView(state, ctx) : homeView(state, ctx);
  return {
    type: "Scaffold", key: "root", ...(isImmersive(ctx) ? { immersive: true } : {}),
    body: sub ? v.body : { type: "Column", key: "main-col", children: [{ ...v.body, weight: 1 }, tabBar(tab, ctx)] },
    ...(Array.isArray(ctx.caps) && ctx.caps.includes("lifecycle") ? { lifecycle: { show: "lcShow", close: "lcClose" } } : {}),
    ...(everyOf(state) ? { every: everyOf(state) } : {}),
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
    case "tab": state.tab = TABS.some((t) => t.key === v) ? v : "chat"; return { state: init(state) };
    case "setStream": case "setCards": setFlag(name === "setStream" ? "stream" : "cards", v === true || v === "true"); return { state: init(state) };
    case "homeYes": kino.storage.set("homeAsked", "1"); return ctx.device === "tv" ? { state: init(state) } : { state: init(state), go: { addShortcut: true } };
    case "homeNo": kino.storage.set("homeAsked", "1"); return { state: init(state) };
    case "setEngine": setEngine(String(v)); return { state: init(state) };
    case "delAll": init(state); clearConvs(); fresh(state); state.inputs = { ...state.inputs, msg: "", homeMsg: "" }; return { state };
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
    case "tools": try { return await runTools(state); } catch (e) { state.needTools = null; return { state }; }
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
export { proto_ai_ask, proto_ai_askJson, proto_ai_models, proto_ai_discover, proto_ai_recommend, proto_ai_agent, proto_ai_askStream } from "./door.js";
export { aiAnswer } from "./provider.js";

// A link pasted in the chat (go.play url:<link>): its page goes to the installed resolver as `embed`.
export async function resolve(ref) { return linkStream(ref); }
// Kino asks a plugin with resolve for search or home: ClaudIA adds no rows to Kino's Home (its place is its own screen).
export async function home() { return []; }
