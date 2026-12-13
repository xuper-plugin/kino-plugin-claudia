import test from "node:test";
import assert from "node:assert/strict";
import { convStore, listConvs, newId, MAX_CONVS, MAX_MSGS } from "../src/convs.js";

const walk = (n, f) => { if (n && typeof n === "object") { f(n); Object.values(n).forEach((v) => walk(v, f)); } };
const nodes = (t) => { const a = []; walk(t, (n) => a.push(n)); return a; };
const ok = (json) => ({ ok: true, status: 200, json: async () => json });

function install(fetchImpl = async () => null) {
  const m = new Map();
  globalThis.kino = {
    storage: { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) },
    fetch: fetchImpl,
    vault: { get: async () => ({ v: 1, iv: "00", data: "x" }) },
    secret: () => "k",
    crypto: { ...(globalThis.kino && globalThis.kino.crypto), decrypt: () => '{"jwtSecret":"s"}' },
  };
  return m;
}
const msgs = (q, a) => ({ messages: [{ role: "user", text: q, at: 1 }, { role: "bot", text: a, at: 2 }], suggests: [] });

test("crear, abrir y listar conversaciones: título = primera pregunta, vista previa = última respuesta", () => {
  install();
  convStore.save("a", msgs("¿Qué ver esta noche? ".repeat(5), "Te recomiendo una comedia."));
  convStore.save("b", msgs("Otra", "Respuesta B"));
  const l = listConvs();
  assert.deepEqual(l.map((e) => e.id), ["b", "a"]);
  assert.ok(l[1].title.length <= 40 && l[1].title.endsWith("…"));
  assert.equal(l[0].preview, "Respuesta B");
  assert.equal(convStore.load("a").messages.length, 2);
  assert.notEqual(newId(), newId());
});

test("tope de 20 conversaciones (borra la más vieja) y de 40 mensajes cada una", async () => {
  const m = install();
  const real = Date.now;
  let t = 1000;
  Date.now = () => t++;
  try {
    for (let i = 0; i < MAX_CONVS + 3; i++) convStore.save("c" + i, msgs("q" + i, "a" + i));
  } finally { Date.now = real; }
  const l = listConvs();
  assert.equal(l.length, MAX_CONVS);
  assert.ok(!l.some((e) => e.id === "c0") && l.some((e) => e.id === "c22"));
  assert.equal(m.has("conv:c0"), false);
  assert.equal(m.has("conv:c2"), false);
  assert.equal(m.has("conv:c3"), true);
  convStore.save("big", { messages: Array.from({ length: 55 }, (_, i) => ({ role: "user", text: "m" + i })), suggests: [] });
  assert.equal(convStore.load("big").messages.length, MAX_MSGS);
});

test("migra la conversación vieja conv:main una sola vez", () => {
  const m = install();
  m.set("conv:main", JSON.stringify({ ...msgs("vieja pregunta", "vieja respuesta"), suggests: [] }));
  assert.deepEqual(listConvs().map((e) => [e.id, e.title, e.updatedAt]), [["main", "vieja pregunta", 2]]);
  assert.equal(listConvs().length, 1);
});

test("Home: recientes en cuadrícula de 2 columnas con Ver más; abrir una conversación empuja la ruta del chat", async () => {
  install();
  const { screen, screenEvent } = await import("../src/plugin.js");
  assert.ok(!nodes(await screen({ state: {} })).some((n) => n.key === "rec-grid")); // sin conversaciones no hay Recientes
  for (let i = 0; i < 6; i++) convStore.save("c" + i, msgs("pregunta " + i, "respuesta " + i));
  const tree = await screen({ state: {} });
  const ns = nodes(tree);
  const grid = ns.find((n) => n.key === "rec-grid");
  assert.equal(grid.columns, 2);
  assert.equal(grid.children.length, 4);
  assert.equal(grid.children[0].onTap.arg, "c5");
  assert.ok(ns.some((n) => n.key === "rec-more" && n.onPressed.event === "history"));
  assert.equal(ns.filter((n) => n.onTap && n.onTap.event === "openCat").length, 6);
  assert.ok(ns.some((n) => n.key === "homeMsg" && n.maxLength > 0) && ns.some((n) => n.key === "tabbar"));
  const out = await screenEvent({ name: "openConv", arg: "c2", state: {} });
  assert.equal(out.state.convId, "c2");
  assert.deepEqual(out.route, { push: "chat", params: { id: "c2" } });
  assert.equal((await screenEvent({ name: "openConv", arg: "nope", state: {} })).route, undefined);
  const hist = nodes(await screen({ state: {}, route: { name: "history", params: {} } }));
  assert.equal(hist.find((n) => n.key === "hist-grid").children.length, 6);
  assert.equal((await screenEvent({ name: "back", state: {} })).route.pop, true);
});

test("Home: enviar crea una conversación nueva, abre la ruta del chat y deja el turno pendiente", async () => {
  let calls = 0;
  const m = install(async () => { calls++; return null; });
  const { screenEvent } = await import("../src/plugin.js");
  const out = await screenEvent({ name: "homeSend", state: { inputs: { homeMsg: " ¿qué veo? " } } });
  assert.equal(calls, 0);
  assert.deepEqual(out.state.pending, { text: "¿qué veo?", convId: out.state.convId });
  assert.equal(out.state.inputs.homeMsg, "");
  assert.deepEqual(out.route, { push: "chat", params: { id: out.state.convId } });
  assert.deepEqual(convStore.load(out.state.convId).messages.map((x) => x.text), ["¿qué veo?"]);
  assert.equal(listConvs().length, 1);
  assert.equal((await screenEvent({ name: "homeSend", state: { inputs: { homeMsg: " " } } })).route, undefined);
  assert.ok(m.has("convs"));
});

test("chips de categorías del Home abren su ruta; la plantilla abre un chat nuevo con el campo prellenado", async () => {
  install();
  const { screen, screenEvent } = await import("../src/plugin.js");
  const out = await screenEvent({ name: "openCat", arg: "anime", state: {} });
  assert.deepEqual(out.route, { push: "cat", params: { id: "anime" } });
  const tree = await screen({ state: {}, route: out.route.push && { name: "cat", params: out.route.params } });
  assert.equal(tree.bottomNavigationBar, undefined);
  const card = nodes(tree).find((n) => n.onTap && n.onTap.event === "asPick");
  const pick = await screenEvent({ name: "asPick", arg: card.onTap.arg, state: out.state });
  assert.match(pick.state.inputs.msg, /anime/i);
  assert.equal(pick.route.push, "chat");
  assert.equal((await screenEvent({ name: "asFilter", arg: "movies", state: {} })).state.filter, "movies");
  assert.equal((await screenEvent({ name: "asFilter", arg: "zzz", state: {} })).state.filter, "all");
});

test("Regenerar por evento y sin compartir en TV", async () => {
  install(async (url) => ok(url.endsWith("chatCustom") ? { choices: [{ message: { content: "nueva" } }] } : { data: { data: [] } }));
  const { screen, screenEvent } = await import("../src/plugin.js");
  convStore.save("c1", msgs("q", "vieja"));
  let { state } = await screenEvent({ name: "regen", state: { convId: "c1" } });
  assert.deepEqual(state.pending, { text: "q", convId: "c1" });
  ({ state } = await screenEvent({ name: "reply", state }));
  assert.deepEqual(convStore.load("c1").messages.map((x) => x.text), ["q", "nueva"]);
  const tv = nodes(await screen({ state: { convId: "c1" }, route: { name: "chat", params: {} }, device: "tv" }));
  assert.ok(!tv.some((n) => n.onTap?.event === "share" || n.onPressed?.event === "share"));
});

test("pendiente atado a su conversación: en B no hay «escribiendo…» ni loading; el tic guarda la respuesta en A", async () => {
  install(async (url) => ok(url.endsWith("chatCustom") ? { choices: [{ message: { content: "para A" } }] } : { data: { data: ["sug"] } }));
  const { screen, screenEvent } = await import("../src/plugin.js");
  convStore.save("A", msgs("preguntaA", "resA"));
  convStore.save("B", msgs("preguntaB", "resB"));
  let { state } = await screenEvent({ name: "followup", arg: "otra A", state: { convId: "A" } });
  assert.deepEqual(state.pending, { text: "otra A", convId: "A" });
  const view = async (st) => nodes(await screen({ state: st, route: { name: "chat", params: {} } }));
  let ns = await view(state);
  assert.ok(!ns.find((n) => n.key === "typing").hidden && ns.find((n) => n.key === "input-send").loading);
  ({ state } = await screenEvent({ name: "openConv", arg: "B", state }));
  assert.equal(state.convId, "B");
  ns = await view(state);
  assert.ok(ns.find((n) => n.key === "typing").hidden && !ns.find((n) => n.key === "input-send").loading);
  ({ state } = await screenEvent({ name: "reply", state }));
  assert.deepEqual(convStore.load("A").messages.map((x) => x.text), ["preguntaA", "resA", "otra A", "para A"]);
  assert.deepEqual(convStore.load("B").messages.map((x) => x.text), ["preguntaB", "resB"]);
  ({ state } = await screenEvent({ name: "suggest", state }));
  assert.deepEqual(convStore.load("A").suggests, ["sug"]);
  assert.deepEqual(convStore.load("B").suggests, []);
});

// Kino merges an answer's state key by key and ONLY a null deletes a key (a missing key keeps its old value).
const kinoMerge = (cur, patch) => {
  const out = { ...cur };
  for (const [k, v] of Object.entries(patch || {})) {
    if (v === null) delete out[k];
    else if (v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object") out[k] = kinoMerge(out[k], v);
    else out[k] = v;
  }
  return out;
};

test("ciclo completo con la mezcla de estado de Kino: send → reply → reveal → suggest termina sin timer y con UNA respuesta", async () => {
  let chats = 0;
  const reply = "Primera frase. Segunda frase. Tercera frase. " + "Relleno largo. ".repeat(40);
  install(async (url) => { if (url.endsWith("chatCustom")) { chats++; return ok({ choices: [{ message: { content: reply } }] }); } return ok({ data: { data: ["s"] } }); });
  const { screenEvent } = await import("../src/plugin.js");
  const { everyOf } = await import("../src/chat.js");
  let state = { convId: "K", model: "GPT-4o", tab: "chat" };
  const apply = async (name, extra = {}) => {
    const out = await screenEvent({ name, state: structuredClone(state), ...extra });
    state = kinoMerge(state, out.state);
  };
  await apply("send", { value: "hola" });
  assert.deepEqual(everyOf(state), { ms: 1000, event: "reply" });
  for (let i = 0; i < 12 && everyOf(state); i++) await apply(everyOf(state).event);
  assert.equal(everyOf(state), undefined);
  assert.equal(chats, 2); // the reply and the search planner
  assert.deepEqual(convStore.load("K").messages.map((m) => m.role), ["user", "bot"]);
  assert.deepEqual(convStore.load("K").suggests, ["s"]);
  // y un error también termina
  install(async () => { throw new Error("offline"); });
  state = { convId: "E", model: "GPT-4o", tab: "chat" };
  await apply("send", { value: "hola" });
  for (let i = 0; i < 5 && everyOf(state); i++) await apply(everyOf(state).event);
  assert.equal(everyOf(state), undefined);
  assert.equal(convStore.load("E").messages.filter((m) => m.error).length, 1);
});
