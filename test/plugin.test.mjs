import test from "node:test";
import assert from "node:assert/strict";

const walk = (n, f) => { if (n && typeof n === "object") { f(n); Object.values(n).forEach((v) => walk(v, f)); } };
const nodes = (t) => { const a = []; walk(t, (n) => a.push(n)); return a; };
const CHAT = { name: "chat", params: {} };
const ok = (json) => ({ ok: true, status: 200, json: async () => json });

function install(fetchImpl) {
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

test("sin supporter: bienvenida con pwEnter", async () => {
  install(async () => null);
  globalThis.__realSupporter = true;
  const { screen } = await import("../src/plugin.js");
  assert.ok(nodes(await screen({ state: {} })).some((n) => n.key === "pwEnter"));
  delete globalThis.__realSupporter;
});

test("tras pwEnter: chat con su barra de pestañas (chat, asistente, configuración); send deja la respuesta del bot", async () => {
  install(async (url) => ok(url.endsWith("chatCustom") ? { choices: [{ message: { content: "hola!" } }] } : { data: { data: [] } }));
  const { screen, screenEvent } = await import("../src/plugin.js");
  let { state } = await screenEvent({ name: "pwEnter", state: {} });
  const ns = nodes(await screen({ state }));
  assert.ok(ns.some((n) => n.key === "tab-settings"));
  ({ state } = await screenEvent({ name: "send", value: "hi", state }));
  ({ state } = await screenEvent({ name: "reply", state }));
  const texts = nodes(await screen({ state, route: CHAT })).filter((n) => n.type === "Text").map((n) => n.text);
  assert.ok(texts.includes("hola!"));
});

test("vault not_member no lanza y se ve en el chat", async () => {
  install(async () => null);
  globalThis.kino.storage.set("vaultSecret", null);
  globalThis.kino.vault = { get: async () => { throw { code: "not_member" }; } };
  const { screen, screenEvent } = await import("../src/plugin.js");
  const { state } = await screenEvent({ name: "send", value: "hi", state: { tab: "chat" } });
  assert.ok(nodes(await screen({ state, route: CHAT })).some((n) => n.type === "Text" && /no está disponible/.test(n.text || "")));
});

const convOf = (m) => JSON.parse(m.get("conv:" + JSON.parse(m.get("convs"))[0].id));

test("send sin value usa state.inputs.msg y vacia el campo", async () => {
  const m = install(async (url) => ok(url.endsWith("chatCustom") ? { choices: [{ message: { content: "**r**" } }] } : { data: { data: [] } }));
  const { screenEvent } = await import("../src/plugin.js");
  let calls = 0;
  const f = globalThis.kino.fetch; globalThis.kino.fetch = async (...a) => { calls++; return f(...a); };
  let { state } = await screenEvent({ name: "send", state: { inputs: { msg: " hola " } } });
  assert.equal(state.inputs.msg, "");
  assert.equal(calls, 0);
  assert.deepEqual(state.pending, { text: "hola", convId: state.convId });
  assert.deepEqual(convOf(m).messages.map((x) => x.text), ["hola"]);
  ({ state } = await screenEvent({ name: "reply", state }));
  assert.deepEqual(convOf(m).messages.map((x) => x.text), ["hola", "r"]);
  assert.ok(!state.pending);
  const { screen } = await import("../src/plugin.js");
  assert.deepEqual((await screen({ state: { pending: { text: "z" } } })).every, { ms: 1000, event: "reply" });
});

test("asPick prellena inputs.msg y no llama a fetch", async () => {
  let calls = 0;
  install(async () => { calls++; return null; });
  const { screenEvent } = await import("../src/plugin.js");
  const { state, route } = await screenEvent({ name: "asPick", arg: "watch:1", state: {} });
  assert.equal(state.tab, "chat");
  assert.match(state.inputs.msg, /parecidas/);
  assert.deepEqual(route, { push: "chat", params: { id: state.convId } });
  assert.equal(calls, 0);
});

test("newChat cambia a una conversación nueva sin borrar la anterior", async () => {
  const m = install(async () => null);
  m.set("conv:abc", JSON.stringify({ messages: [{ role: "user", text: "x" }], suggests: [] }));
  const { screenEvent } = await import("../src/plugin.js");
  const { state } = await screenEvent({ name: "newChat", state: { convId: "abc" } });
  assert.notEqual(state.convId, "abc");
  assert.equal(m.has("conv:abc"), true);
});

test("tras muchos turnos se guardan maximo 40 mensajes", async () => {
  const m = install(async (url) => ok(url.endsWith("chatCustom") ? { choices: [{ message: { content: "r" } }] } : { data: { data: [] } }));
  const { screenEvent } = await import("../src/plugin.js");
  let state = {};
  for (let i = 0; i < 30; i++) { ({ state } = await screenEvent({ name: "send", value: "q" + i, state })); ({ state } = await screenEvent({ name: "reply", state })); }
  assert.equal(convOf(m).messages.length, 40);
});

test("401 borra vaultSecret y muestra mensaje amable", async () => {
  const m = install(async () => ({ ok: false, status: 401, json: async () => ({}) }));
  const { screenEvent } = await import("../src/plugin.js");
  const { state } = await screenEvent({ name: "send", value: "hi", state: {} });
  await screenEvent({ name: "reply", state });
  assert.equal(m.has("vaultBlob"), false);
  assert.match(convOf(m).messages.at(-1).text, /no está disponible/);
});

test("Scaffold inmersivo solo con caps immersive", async () => {
  install(async () => null);
  const { screen } = await import("../src/plugin.js");
  assert.equal((await screen({ state: {} })).immersive, undefined);
  assert.equal((await screen({ state: {}, route: CHAT, caps: ["immersive"] })).immersive, true);
  assert.equal((await screen({ state: {}, caps: ["x"] })).immersive, undefined);
  assert.equal((await screen({ state: {}, caps: ["immersive"], insets: { top: 37 } })).immersive, true);
  assert.equal((await screen({ state: { tab: "assistant" }, caps: ["immersive"] })).immersive, true);
});

test("evento model cambia el modelo; share responde la burbuja salvo en TV", async () => {
  install(async () => null);
  const { screenEvent } = await import("../src/plugin.js");
  assert.equal((await screenEvent({ name: "model", arg: "DeepSeek AI", state: {} })).state.model, "DeepSeek AI");
  assert.deepEqual((await screenEvent({ name: "share", arg: "3", state: {} })).share, { key: "bubble-3" });
  assert.equal((await screenEvent({ name: "share", arg: "3", state: {}, device: "tv" })).share, undefined);
});
