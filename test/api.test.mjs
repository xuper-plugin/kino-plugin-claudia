import test from "node:test";
import assert from "node:assert/strict";
import { signJwt, mintJwt, identity, chat, suggest, MODELS, MODEL_LABELS } from "../src/api.js";

const mem = new Map();
globalThis.kino = {
  storage: { get: (k) => mem.get(k) ?? null, set: (k, v) => mem.set(k, v) },
  fetch: async () => ({ ok: true, status: 200, json: () => ({}) }),
};

test("signJwt firma HS256 como el app (vector con secreto de prueba)", () => {
  const payload = { iat: 1797135462325, exp: 1797136362, bundleId: "com.chatbot.ai.aichat.openaibot.chat", os: "Android", versionApp: "35.0.2" };
  const jwt = signJwt("test-secret", payload);
  assert.equal(jwt.split(".")[2], "NEw3oP4NgcmMQZGdrcaxDZinaqFVabhaKZcFFN6wIMg");
  assert.equal(jwt.split(".")[0], "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9");
});

test("mintJwt usa exp = iat/1000 + 900 y identity persiste", () => {
  const p = JSON.parse(Buffer.from(mintJwt("s", 1797135462325).split(".")[1], "base64url"));
  assert.equal(p.exp, 1797136362);
  assert.deepEqual(identity(), identity());
  assert.equal(MODEL_LABELS.length, Object.keys(MODELS).length);
});

test("chat parsea choices[0].message.content y manda historial como system", async () => {
  let sent;
  kino.fetch = async (u, o) => { sent = JSON.parse(o.body); return { ok: true, status: 200, json: () => ({ choices: [{ message: { content: "hola!" } }] }) }; };
  assert.equal(await chat("s", "hi", "gpt-4o", [{ role: "user", text: "a" }, { role: "bot", text: "b" }]), "hola!");
  assert.deepEqual(sent.messages.map((m) => m.role), ["user", "system", "user"]);
  assert.equal(sent.max_tokens, 1250);
});

test("suggest parsea data.data", async () => {
  let sent;
  kino.fetch = async (u, o) => { sent = JSON.parse(o.body); return { ok: true, status: 200, json: () => ({ data: { data: ["a", "b"] } }) }; };
  assert.deepEqual(await suggest("s", "resp", "gpt-4o"), ["a", "b"]);
  assert.deepEqual(sent.messages.map((m) => m.role), ["system", "assistant"]);
  await suggest("s", "resp", "gpt-4o", "en");
  assert.match(sent.messages[0].content[0].text, /English/);
});

test("chat con respuesta mala lanza error", async () => {
  kino.fetch = async () => ({ ok: true, status: 200, json: () => ({}) });
  await assert.rejects(() => chat("s", "hi", "gpt-4o", []), (e) => e.code === "bad_response");
});

test("chat 400 -> error con code", async () => {
  kino.fetch = async () => ({ ok: false, status: 400, json: () => ({}) });
  await assert.rejects(() => chat("s", "hi", "gpt-4o", []), (e) => e.code === "bad_request");
});

test("chat con opts: system primero, temperature, top_p y response_format solo si vienen", async () => {
  let sent;
  kino.fetch = async (u, o) => { sent = JSON.parse(o.body); return { ok: true, status: 200, json: () => ({ choices: [{ message: { content: "x" } }] }) }; };
  await chat("s", "hi", "gpt-4o", [{ role: "user", text: "a" }], { system: "sys", temperature: 0, topP: 0.5, json: true });
  assert.deepEqual(sent.messages.map((m) => m.role), ["system", "user", "user"]);
  assert.equal(sent.messages[0].content[0].text, "sys");
  assert.equal(sent.temperature, 0);
  assert.equal(sent.top_p, 0.5);
  assert.deepEqual(sent.response_format, { type: "json_object" });
  await chat("s", "hi", "gpt-4o");
  assert.deepEqual(Object.keys(sent).sort(), ["max_tokens", "messages", "model"]);
});
