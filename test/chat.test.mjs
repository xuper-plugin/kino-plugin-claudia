import test from "node:test";
import assert from "node:assert/strict";
import { MODEL_LABELS } from "../src/api.js";
import { convStore, chatView, onSend, runTurn } from "../src/chat.js";

const walk = (n, f) => { if (n && typeof n === "object") { f(n); Object.values(n).forEach((v) => walk(v, f)); } };
const nodes = (t) => { const a = []; walk(t, (n) => a.push(n)); return a; };
const S = () => ({ tab: "chat", convId: "c1", model: "GPT-4o" });

function install(fetchImpl) {
  const m = new Map();
  globalThis.kino = {
    storage: { get: (k) => m.get(k), set: (k, v) => m.set(k, v), remove: (k) => m.delete(k) },
    fetch: fetchImpl,
    vault: { get: async () => ({ v: 1, iv: "00", data: "x" }) },
    secret: () => "k",
    crypto: { ...(globalThis.kino && globalThis.kino.crypto), decrypt: () => '{"jwtSecret":"s3cret"}' },
  };
}
const ok = (json) => ({ ok: true, status: 200, json: async () => json });

test("runTurn agrega respuesta del bot y follow-ups al historial (storage)", async () => {
  install(async (url) => ok(url.endsWith("chatCustom") ? { choices: [{ message: { content: "4" } }] } : { data: { data: ["a"] } }));
  const s = S();
  const { state } = await onSend(s, "2+2?");
  const out = await runTurn(state, "2+2?");
  assert.ok(out.state);
  assert.deepEqual(convStore.load("c1"), { messages: [{ role: "user", text: "2+2?" }, { role: "bot", text: "4" }], suggests: ["a"] });
});

test("runTurn con error de red guarda burbuja de error amable", async () => {
  install(async () => { throw new Error("offline"); });
  const { state } = await onSend(S(), "hola");
  const out = await runTurn(state, "hola");
  const last = convStore.load("c1").messages.at(-1);
  assert.equal(last.role, "bot");
  assert.ok(last.error && last.retry === "hola" && /Sin conexión/.test(last.text) && !/offline/.test(last.text));
});

test("chatView dibuja una burbuja por mensaje y el dropdown de 4 modelos", () => {
  install(async () => null);
  convStore.save("c1", { messages: [{ role: "user", text: "hi" }, { role: "bot", text: "yo" }], suggests: ["x"] });
  const ns = nodes(chatView(S()));
  assert.equal(ns.filter((n) => /^bubble-/.test(n.key || "")).length, 2);
  const dd = ns.find((n) => n.type === "DropdownButton");
  assert.deepEqual(dd.options.map((o) => o.label), MODEL_LABELS);
  assert.equal(dd.options.length, 4);
  assert.equal(dd.value, "GPT-4o");
  assert.ok(ns.some((n) => n.onTap?.event === "followup" && n.onTap.arg === "x"));
  assert.ok(ns.some((n) => n.key === "msg" && n.type === "TextField"));
});

test("historial vive en storage, no en state", async () => {
  install(async () => { throw new Error("x"); });
  const { state } = await onSend(S(), "hola");
  assert.deepEqual(Object.keys(state).sort(), ["convId", "model", "tab"]);
  assert.ok(!JSON.stringify(state).includes("hola"));
});

test("save guarda como maximo 40 mensajes", () => {
  install(async () => null);
  convStore.save("c9", { messages: Array.from({ length: 55 }, (_, i) => ({ role: "user", text: "m" + i })), suggests: [] });
  const { messages } = convStore.load("c9");
  assert.equal(messages.length, 40);
  assert.equal(messages[0].text, "m15");
});

test("chunks parte textos largos en trozos de max 2000 sin perder nada", async () => {
  const { chunks } = await import("../src/chat.js");
  const para = "a".repeat(1500) + "\n";
  const long = para.repeat(3) + "b".repeat(4500);
  const parts = chunks(long);
  assert.equal(parts.join(""), long);
  assert.ok(parts.every((p) => p.length <= 2000));
  assert.equal(parts[0], para); // corta en el salto de línea, no a mitad de párrafo
  assert.deepEqual(chunks("hola"), ["hola"]);
  assert.deepEqual(chunks(""), [""]);
});

test("respuesta larga se dibuja completa en varios Text de la misma burbuja", () => {
  install(async () => null);
  const reply = ("x".repeat(1900) + "\n").repeat(3);
  convStore.save("c1", { messages: [{ role: "bot", text: reply }], suggests: [] });
  const ts = nodes(chatView(S())).filter((n) => /^bt-0-/.test(n.key || ""));
  assert.equal(ts.length, 3);
  assert.equal(ts.map((t) => t.text).join(""), reply);
});

test("reintentar quita la burbuja de error vieja (con éxito o con otro error)", async () => {
  install(async () => { throw new Error("offline"); });
  await onSend(S(), "hola");
  await runTurn(S(), "hola");
  await runTurn(S(), "hola");
  assert.equal(convStore.load("c1").messages.filter((m) => m.error).length, 1);
  install(async (url) => ok(url.endsWith("chatCustom") ? { choices: [{ message: { content: "ya" } }] } : { data: { data: [] } }));
  convStore.save("c1", { messages: [{ role: "user", text: "hola" }, { role: "bot", text: "x", error: true, retry: "hola" }], suggests: [] });
  await runTurn(S(), "hola");
  assert.deepEqual(convStore.load("c1").messages, [{ role: "user", text: "hola" }, { role: "bot", text: "ya" }]);
});

test("chat vacío muestra una invitación", () => {
  install(async () => null);
  const list = nodes(chatView(S())).find((n) => n.key === "msgs");
  assert.equal(list.items.length, 0);
  assert.equal(list.empty.textEn, "Ask me anything, or pick a template in Assistant.");
});
