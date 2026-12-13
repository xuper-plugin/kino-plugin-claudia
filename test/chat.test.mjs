import test from "node:test";
import assert from "node:assert/strict";
import { MODEL_LABELS } from "../src/api.js";
import { convStore, chatView, onSend, runTurn, runSuggest, startTurn, everyOf } from "../src/chat.js";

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
  await runSuggest(out.state);
  const d = convStore.load("c1");
  assert.deepEqual(d.messages.map(({ at, ...m }) => m), [{ role: "user", text: "2+2?" }, { role: "bot", text: "4" }]);
  assert.ok(d.messages.every((m) => m.at > 0));
  assert.deepEqual(d.suggests, ["a"]);
});

test("runTurn con error de red guarda burbuja de error amable", async () => {
  install(async () => { throw new Error("offline"); });
  const { state } = await onSend(S(), "hola");
  const out = await runTurn(state, "hola");
  const last = convStore.load("c1").messages.at(-1);
  assert.equal(last.role, "bot");
  assert.ok(last.error && last.retry === "hola" && /Sin conexión/.test(last.text) && !/offline/.test(last.text));
});

test("chatView dibuja una burbuja por mensaje y el menú de 4 modelos", () => {
  install(async () => null);
  convStore.save("c1", { messages: [{ role: "user", text: "hi" }, { role: "bot", text: "yo" }], suggests: ["x"] });
  const ns = nodes(chatView(S()));
  assert.equal(ns.filter((n) => /^bubble-/.test(n.key || "")).length, 2);
  const menu = ns.find((n) => n.type === "PopupMenuButton");
  assert.deepEqual(menu.items.map((o) => o.label), MODEL_LABELS);
  assert.equal(menu.items.length, 4);
  assert.ok(menu.items.every((o) => o.onTap.event === "model" && o.onTap.arg === o.label));
  assert.equal(ns.find((n) => n.key === "model-btn").labelText, "GPT-4o ▾");
  assert.ok(ns.some((n) => n.onTap?.event === "followup" && n.onTap.arg === "x"));
  assert.equal(ns.find((n) => n.key === "sg-scroll").direction, "horizontal");
  const tf = ns.find((n) => n.key === "msg" && n.type === "TextField");
  assert.equal(tf.trailingIcon, undefined);
  const send = ns.find((n) => n.key === "send");
  assert.equal(send.onPressed.event, "send");
  assert.equal(send.labelText, "Enviar");
  assert.ok(!send.loading);
  assert.ok(ns.find((n) => n.key === "typing").hidden);
});

test("nueva conversación solo con mensajes", () => {
  install(async () => null);
  assert.ok(!nodes(chatView(S())).some((n) => n.key === "newchat"));
  convStore.save("c1", { messages: [{ role: "user", text: "hi" }], suggests: [] });
  assert.ok(nodes(chatView(S())).some((n) => n.key === "newchat" && n.type === "TextButton" && n.confirm && n.labelText === "Nuevo chat"));
});

test("burbuja del bot con hora cuando hay at; sin at no", () => {
  install(async () => null);
  convStore.save("c1", { messages: [{ role: "bot", text: "a", at: 1234 }, { role: "bot", text: "b" }], suggests: [] });
  const ts = nodes(chatView(S())).filter((n) => /^time-/.test(n.key || ""));
  assert.equal(ts.length, 1);
  assert.equal(ts[0].time, 1234);
  assert.equal(ts[0].timeFormat, "relative");
});

test("copiar solo si cabe (≤500 caracteres y ≤6 líneas), en el menú de la burbuja", () => {
  install(async () => null);
  convStore.save("c1", { messages: [{ role: "bot", text: "corto" }, { role: "bot", text: "x".repeat(501) }, { role: "bot", text: "l\n".repeat(7) }], suggests: [] });
  const ns = nodes(chatView(S()));
  const copies = ns.filter((n) => n.label === "Copiar");
  assert.equal(copies.length, 1);
  assert.equal(copies[0].onTap.go.copy.text, "corto");
  const menu = ns.find((n) => n.key === "menu-0");
  assert.equal(menu.anchor, "bubble-0");
  assert.deepEqual(ns.find((n) => n.key === "bubble-0").onTap.ui, [{ open: "menu-0" }]);
  assert.ok(!ns.some((n) => /^(copy|share)-/.test(n.key || "")));
});

test("compartir solo en celular, no en TV", () => {
  install(async () => null);
  convStore.save("c1", { messages: [{ role: "bot", text: "a" }], suggests: [] });
  const shares = (c) => nodes(chatView(S(), c)).filter((n) => n.onTap?.event === "share");
  assert.equal(shares({}).length, 1);
  assert.equal(shares({ device: "tv" }).length, 0);
});

test("fila del usuario alineada a la derecha", () => {
  install(async () => null);
  convStore.save("c1", { messages: [{ role: "user", text: "hi" }], suggests: [] });
  const row = nodes(chatView(S())).find((n) => n.key === "row-0");
  assert.equal(row.type, "Row");
  assert.equal(row.justify, "end");
});

test("startTurn deja pendiente sin llamar a chat; árbol con every, loading y typing visible", async () => {
  let calls = 0;
  install(async () => { calls++; return null; });
  const { state } = await startTurn(S(), "hola", true);
  assert.equal(calls, 0);
  assert.deepEqual(state.pending, { text: "hola" });
  assert.deepEqual(everyOf(state), { ms: 1000, event: "reply" });
  const ns = nodes(chatView(state));
  assert.equal(ns.find((n) => n.key === "send").loading, true);
  assert.ok(!ns.find((n) => n.key === "typing").hidden);
  assert.deepEqual(ns.find((n) => n.key === "send").onPressed.ui, [{ show: "typing" }]);
});

test("tic reply guarda la respuesta, quita pendiente y oculta typing; luego suggest con idioma", async () => {
  const sent = [];
  install(async (url, o) => { sent.push(JSON.parse(o.body)); return ok(url.endsWith("chatCustom") ? { choices: [{ message: { content: "r" } }] } : { data: { data: ["q"] } }); });
  const { state } = await startTurn(S(), "hola", true);
  await runTurn(state);
  assert.equal(state.pending, undefined);
  assert.equal(state.ui.hidden.typing, true);
  assert.deepEqual(everyOf(state), { ms: 1000, event: "suggest" });
  assert.ok(nodes(chatView(state)).find((n) => n.key === "typing").hidden);
  await runSuggest(state);
  const body = sent.at(-1);
  assert.equal(body.messages[0].role, "system");
  assert.match(body.messages[0].content[0].text, /español/);
  assert.equal(everyOf(state), undefined);
  assert.deepEqual(convStore.load("c1").suggests, ["q"]);
});

test("getSecret falla: burbuja de error y sin pendiente", async () => {
  install(async () => null);
  globalThis.kino.storage.set("vaultSecret", null);
  globalThis.kino.vault = { get: async () => { throw { code: "not_member" }; } };
  const { state } = await startTurn(S(), "hola", true);
  assert.equal(state.pending, undefined);
  assert.ok(convStore.load("c1").messages.at(-1).error);
});

test("encabezado: nombre siempre; hueco del Cerrar solo en inmersivo", () => {
  install(async () => null);
  assert.ok(nodes(chatView(S())).some((n) => n.key === "hd-name"));
  assert.ok(!nodes(chatView(S())).some((n) => n.key === "hd-close"));
  assert.ok(nodes(chatView(S(), { caps: ["immersive"], insets: { top: 37 } })).some((n) => n.key === "hd-close"));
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
  assert.deepEqual(convStore.load("c1").messages.map(({ at, ...m }) => m), [{ role: "user", text: "hola" }, { role: "bot", text: "ya" }]);
});

test("chat vacío: 4 tarjetas que mandan followup con pregunta completa", () => {
  install(async () => null);
  const list = nodes(chatView(S())).find((n) => n.key === "msgs");
  assert.equal(list.items.length, 0);
  const cards = nodes(list.empty).filter((n) => n.type === "Card");
  assert.equal(cards.length, 4);
  for (const c of cards) {
    assert.equal(c.onTap.event, "followup");
    assert.equal(c.onTap.timeoutMs, 30000);
    assert.ok(c.onTap.arg.length > 20 && !/\[/.test(c.onTap.arg));
  }
  assert.equal(nodes(list.empty).find((n) => n.key === "empty-h").textEn, "Hi, I'm ClaudIA");
});

test("el system de ClaudIA según idioma llega a la petición", async () => {
  for (const [lang, re] of [["es", /^Eres ClaudIA.*español/], ["en", /^You are ClaudIA.*English/]]) {
    const sent = [];
    install(async (url, o) => { sent.push(JSON.parse(o.body)); return ok({ choices: [{ message: { content: "r" } }] }); });
    kino.lang = lang;
    await runTurn(S(), "hola");
    assert.equal(sent[0].messages[0].role, "system");
    assert.match(sent[0].messages[0].content[0].text, re);
  }
  delete kino.lang;
});
