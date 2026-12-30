import test from "node:test";
import assert from "node:assert/strict";
import { aiAnswer } from "../src/provider.js";

function setup(model) {
  const store = new Map([["vaultBlob", JSON.stringify({ v: 1, iv: "00", data: "AA==" })], ["vaultBlobAt", String(Date.now())], ["identity", JSON.stringify({ userId: "u", deviceId: "d" })]]);
  if (model) store.set("model", model);
  globalThis.kino = {
    vault: { get: async () => { throw new Error("no"); } },
    secret: () => "K",
    crypto: { ...kino.crypto, decrypt: () => '{"jwtSecret":"s"}', convert: (s) => Buffer.from(s).toString("base64") },
    storage: { get: (k) => (store.has(k) ? store.get(k) : null), set: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) },
    fetch: async () => { throw new Error("Kino runs the request, not ClaudIA"); },
  };
}
const messages = [{ role: "system", content: "Eres Kinobot" }, { role: "user", content: "hola" }, { role: "assistant", content: "¡hola!" }, { role: "user", content: "¿qué veo?" }];
const sent = (a) => JSON.parse(a.request.body);

test("aiAnswer: una petición para que Kino la corra en vivo, con las instrucciones y la conversación de Kino", async () => {
  setup();
  const a = await aiAnswer({ messages, live: true, tried: [] });
  assert.equal(a.request.url, "https://chatapi.begamob.com/api/v2/chatStream");
  assert.deepEqual([a.format, a.pick, a.model], ["sse", "data.content", "GPT-4o mini"]);
  assert.deepEqual(sent(a).messages.map((m) => [m.role, m.content[0].text]), [["system", "Eres Kinobot"], ["user", "hola"], ["system", "¡hola!"], ["user", "¿qué veo?"]]);
});
test("aiAnswer: respeta el modelo elegido si responde en vivo; si no, el liviano", async () => {
  setup("GPT-4o");
  assert.equal((await aiAnswer({ messages })).model, "GPT-4o");
  setup("DeepSeek AI");
  assert.equal((await aiAnswer({ messages })).model, "GPT-4o mini");
});
test("aiAnswer: si uno no dio nada prueba el otro, y después se rinde", async () => {
  setup("GPT-4o");
  assert.equal((await aiAnswer({ messages, tried: [{ model: "GPT-4o", error: "http", status: 500 }] })).model, "GPT-4o mini");
  await assert.rejects(() => aiAnswer({ messages, tried: [{ model: "GPT-4o" }, { model: "GPT-4o mini" }] }), (e) => e.code === "unavailable");
});
test("aiAnswer: con herramientas deja la pregunta a la IA de Kino", async () => {
  setup();
  assert.equal(await aiAnswer({ messages, tools: [{ name: "buscar", parameters: {} }] }), null);
});
