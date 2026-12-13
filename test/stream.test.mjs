import test from "node:test";
import assert from "node:assert/strict";
import { convStore, chatView, everyOf } from "../src/chat.js";
import { proto_ai_ask } from "../src/door.js";

const walk = (n, f) => { if (n && typeof n === "object") { f(n); Object.values(n).forEach((v) => walk(v, f)); } };
const nodes = (t) => { const a = []; walk(t, (n) => a.push(n)); return a; };
const ok = (json) => ({ ok: true, status: 200, json: async () => json });
const CAPS = ["immersive", "stream", "lifecycle"];

function install(fetchImpl = async () => ok({ data: { data: ["s"] } })) {
  const m = new Map();
  globalThis.kino = {
    storage: { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) },
    fetch: fetchImpl,
    vault: { get: async () => ({ v: 1, iv: "00", data: "x" }) },
    secret: () => "k",
    crypto: { ...(globalThis.kino && globalThis.kino.crypto), decrypt: () => '{"jwtSecret":"s3cret"}' },
  };
  return m;
}
// Kino merges an answer's state key by key and ONLY a null deletes a key.
const kinoMerge = (cur, patch) => {
  const out = { ...cur };
  for (const [k, v] of Object.entries(patch || {})) {
    if (v === null) delete out[k];
    else if (v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object") out[k] = kinoMerge(out[k], v);
    else out[k] = v;
  }
  return out;
};
const driver = async (state, ctx = {}) => {
  const { screenEvent } = await import("../src/plugin.js");
  const h = { state, last: null };
  h.apply = async (name, extra = {}) => { h.last = await screenEvent({ name, state: structuredClone(h.state), ...ctx, ...extra }); h.state = kinoMerge(h.state, h.last.state); return h.last; };
  return h;
};

test("send con caps stream y GPT responde con stream hacia chatStream, burbuja live y el tic tools en paralelo", async () => {
  install();
  const h = await driver({ convId: "S1", model: "GPT-4o", tab: "chat" }, { caps: CAPS });
  const out = await h.apply("send", { value: "hola" });
  assert.equal(out.stream.key, "live");
  assert.equal(out.stream.request.url, "https://chatapi.begamob.com/api/v2/chatStream");
  assert.equal(out.stream.request.method, "POST");
  assert.equal(out.stream.pick, "data.content");
  assert.equal(out.stream.done, "streamDone");
  const body = JSON.parse(out.stream.request.body);
  assert.equal(body.model, "gpt-4o");
  assert.equal(body.messages.at(-1).content[0].text, "hola");
  assert.match(out.stream.request.headers.authorization, /^Bearer /);
  assert.deepEqual(everyOf(h.state), { ms: 1000, event: "tools" }); // the TMDB search runs while Kino streams
  const ns = nodes(chatView(h.state, { caps: CAPS }));
  assert.ok(ns.some((n) => n.type === "Text" && n.key === "live"));
  assert.equal(ns.find((n) => n.key === "typing").hidden, true);
});

test("sin caps stream o con Gemini/DeepSeek: flujo clásico con tic reply", async () => {
  for (const [model, caps] of [["GPT-4o", ["immersive"]], ["Gemini 2.0", CAPS], ["DeepSeek AI", CAPS]]) {
    install();
    const h = await driver({ convId: "S2", model, tab: "chat" }, { caps });
    const out = await h.apply("send", { value: "hola" });
    assert.equal(out.stream, undefined);
    assert.deepEqual(everyOf(h.state), { ms: 1000, event: "reply" });
  }
});

test("streamDone OK guarda la respuesta (titles, sin markdown) y sigue con cards/suggest, sin every al final", async () => {
  install(async (url) => (url.endsWith("suggestChatQuestion") ? ok({ data: { data: ["otra"] } }) : ok({ results: [] })));
  const h = await driver({ convId: "S3", model: "GPT-4o mini", tab: "chat" }, { caps: CAPS });
  await h.apply("send", { value: "hola" });
  await h.apply("streamDone", { value: { key: "live", text: "**Hola** mundo.\n[[TITULOS: Alien (1979)]]" }, arg: { key: "live", text: "**Hola** mundo.\n[[TITULOS: Alien (1979)]]" } });
  const m = convStore.load("S3").messages;
  assert.deepEqual(m.map((x) => x.role), ["user", "bot"]);
  assert.equal(m[1].text, "Hola mundo.");
  assert.deepEqual(m[1].titles, [{ q: "Alien", year: 1979 }]);
  assert.equal(h.state.live, undefined);
  assert.equal(h.state.reveal, undefined);
  assert.equal(h.state.needCards, "S3");
  for (let i = 0; i < 6 && everyOf(h.state); i++) await h.apply(everyOf(h.state).event);
  assert.equal(everyOf(h.state), undefined);
  assert.deepEqual(convStore.load("S3").suggests, ["otra"]);
});

test("streamDone cancelled con texto parcial lo guarda", async () => {
  install();
  const h = await driver({ convId: "S4", model: "GPT-4o", tab: "chat" }, { caps: CAPS });
  await h.apply("send", { value: "hola" });
  await h.apply("streamDone", { arg: { key: "live", text: "Parcial", error: "cancelled" } });
  assert.equal(convStore.load("S4").messages.at(-1).text, "Parcial");
});

test("streamDone con error y sin texto cae al reply clásico y termina sin every", async () => {
  install(async (url) => (url.endsWith("chatCustom") ? ok({ choices: [{ message: { content: "Respuesta clásica." } }] }) : ok({ data: { data: ["s"] } })));
  const h = await driver({ convId: "S5", model: "GPT-4o", tab: "chat" }, { caps: CAPS });
  await h.apply("send", { value: "hola" });
  await h.apply("streamDone", { arg: { key: "live", text: "", error: "http", status: 500 } });
  assert.deepEqual(everyOf(h.state), { ms: 1000, event: "reply" });
  for (let i = 0; i < 12 && everyOf(h.state); i++) await h.apply(everyOf(h.state).event);
  assert.equal(everyOf(h.state), undefined);
  assert.deepEqual(convStore.load("S5").messages.map((x) => x.role), ["user", "bot"]);
  assert.equal(convStore.load("S5").messages[1].text, "Respuesta clásica.");
});

test("lifecycle: la raíz lo declara solo con caps; lcShow cambia el estado; lcClose guarda borrador y openConv lo restaura", async () => {
  install();
  const { screen } = await import("../src/plugin.js");
  assert.deepEqual((await screen({ state: {}, caps: CAPS })).lifecycle, { show: "lcShow", close: "lcClose" }) ;
  assert.equal((await screen({ state: {}, caps: ["immersive"] })).lifecycle, undefined);
  convStore.save("D1", { messages: [{ role: "user", text: "q", at: 1 }, { role: "bot", text: "a", at: 2 }], suggests: [] });
  const h = await driver({ convId: "D1", model: "GPT-4o", tab: "chat", inputs: { msg: "a medias" } }, { caps: CAPS });
  await h.apply("lcShow");
  assert.equal(h.state.seen, 1);
  await h.apply("lcClose");
  assert.equal(kino.storage.get("draft:D1"), "a medias");
  h.state.inputs = { msg: "" };
  h.state.convId = "other";
  await h.apply("openConv", { value: "D1" });
  assert.equal(h.state.inputs.msg, "a medias");
  await h.apply("send", { value: "enviado" });
  assert.equal(kino.storage.get("draft:D1"), null);
  assert.equal(h.state.inputs.msg, "");
});

test("puerta: sin caché propia usa kino.vault.get como respaldo; si falla, pide abrir ClaudIA", async () => {
  const m = install(async () => ok({ choices: [{ message: { content: "hola" } }] }));
  m.set("identity", JSON.stringify({ userId: "u", deviceId: "d" }));
  assert.deepEqual(await proto_ai_ask({ prompt: "p" }), { text: "hola", model: "Gemini 2.0" });
  const m2 = install();
  kino.vault.get = async () => { throw Object.assign(new Error("x"), { code: "permission_denied" }); };
  await assert.rejects(() => proto_ai_ask({ prompt: "p" }), (e) => /Abre ClaudIA/.test(e.message));
  assert.equal(m2.has("vaultBlob"), false);
});
