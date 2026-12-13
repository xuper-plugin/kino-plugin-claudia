import test from "node:test";
import assert from "node:assert/strict";
import { proto_ai_ask } from "../src/door.js";

function setup({ cache = true } = {}) {
  const store = new Map(cache ? [["vaultBlob", JSON.stringify({ v: 1, iv: "00", data: "AA==" })], ["vaultBlobAt", String(Date.now())], ["identity", JSON.stringify({ userId: "u", deviceId: "d" })]] : []);
  const seen = { vault: 0, fetch: 0, body: null };
  globalThis.kino = {
    vault: { get: async () => { seen.vault++; throw new Error("no"); } },
    secret: () => "K",
    crypto: { ...kino.crypto, decrypt: () => '{"jwtSecret":"s"}', convert: (s) => Buffer.from(s).toString("base64") },
    storage: { get: (k) => (store.has(k) ? store.get(k) : null), set: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) },
    fetch: async (url, o) => { seen.fetch++; seen.body = JSON.parse(o.body); return { ok: true, json: async () => ({ choices: [{ message: { content: "hola" } }] }) }; },
  };
  return seen;
}

test("responde con el modelo por defecto", async () => {
  const s = setup();
  assert.deepEqual(await proto_ai_ask({ prompt: "p" }), { text: "hola", model: "Gemini 2.0" });
  assert.equal(s.body.model, "gemini-2.0-flash");
  assert.equal(s.vault, 0);
});
test("modelo elegido", async () => {
  const s = setup();
  assert.equal((await proto_ai_ask({ prompt: "p", model: "GPT-4o" })).model, "GPT-4o");
  assert.equal(s.body.model, "gpt-4o");
});
test("modelo inválido -> bad_input", async () => {
  setup();
  await assert.rejects(() => proto_ai_ask({ prompt: "p", model: "nope" }), (e) => e.code === "bad_input");
});
test("history recortado a 20 y system primero", async () => {
  const s = setup();
  const history = Array.from({ length: 30 }, (_, i) => ({ role: "user", text: "m" + i }));
  await proto_ai_ask({ prompt: "p", system: "sé breve", history });
  const m = s.body.messages;
  assert.equal(m.length, 22); // system + 20 + prompt
  assert.equal(m[0].role, "system");
  assert.equal(m[0].content[0].text, "sé breve");
  assert.equal(m[1].content[0].text, "m10");
});
test("sin caché: error 'Abre ClaudIA' sin vault ni fetch", async () => {
  const s = setup({ cache: false });
  await assert.rejects(() => proto_ai_ask({ prompt: "p" }), /Abre ClaudIA/);
  assert.equal(s.vault + s.fetch, 0);
});
