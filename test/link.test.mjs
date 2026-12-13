import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { pastedLink, linkStream, linkCard, RESOLVER } from "../src/link.js";
import { startTurn, convStore, chatView } from "../src/chat.js";

const nodes = (n, out = []) => { if (!n || typeof n !== "object") return out; out.push(n); for (const v of Object.values(n)) (Array.isArray(v) ? v : [v]).forEach((c) => nodes(c, out)); return out; };

test("pastedLink: un enlace solo o con pocas palabras sí; una pregunta larga que lo menciona no", () => {
  assert.equal(pastedLink("https://ok.ru/video/123"), "https://ok.ru/video/123");
  assert.equal(pastedLink("mira esto https://streamtape.com/e/abc)."), "https://streamtape.com/e/abc");
  assert.equal(pastedLink("hola"), null);
  assert.equal(pastedLink("¿me explicas por qué este enlace https://x.com/a no carga en mi televisor de la sala?"), null);
});

test("resolve de un enlace: lo entrega al resolver como embed; otro ref -> not_found", () => {
  assert.deepEqual(linkStream("url:https://ok.ru/video/123"), { url: "", embed: "https://ok.ru/video/123", label: "ok.ru" });
  assert.throws(() => linkStream("algo"), (e) => e.code === "not_found");
  assert.throws(() => linkStream("url:javascript:alert(1)"), (e) => e.code === "not_found");
});

test("tarjeta: Reproducir con go.play; sin Kino Resolver instalado, Instalar Kino Resolver", () => {
  const play = nodes(linkCard("https://ok.ru/video/1", 3, { [RESOLVER]: true })).find((n) => n.key === "ln-b-3");
  assert.equal(play.onPressed.go.play.ref, "url:https://ok.ru/video/1");
  assert.equal(play.onPressed.go.play.kind, "movie");
  assert.match(play.onPressed.go.play.id, /^[A-Za-z0-9._~-]{1,128}$/);
  const inst = nodes(linkCard("https://ok.ru/video/1", 3, { [RESOLVER]: false })).find((n) => n.key === "ln-b-3");
  assert.deepEqual(inst.onPressed.go, { installPlugin: { repo: RESOLVER } });
});

test("pegar un enlace en el chat no llama a la IA: responde con la tarjeta del enlace", async () => {
  const m = new Map();
  let fetches = 0;
  globalThis.kino = { storage: { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) }, fetch: async () => { fetches++; throw new Error("no"); } };
  const { state } = await startTurn({ convId: "L", model: "GPT-4o" }, "https://ok.ru/video/9", true, { caps: ["stream"] });
  assert.equal(fetches, 0);
  assert.ok(!state.pending && !state.live && !state.needTools);
  const bot = convStore.load("L").messages.at(-1);
  assert.equal(bot.link, "https://ok.ru/video/9");
  assert.ok(nodes(chatView(state, { installed: { [RESOLVER]: true } })).some((n) => n.key === "ln-b-1" && n.onPressed.go.play));
});

test("kit: Kino acepta el resolve con embed", () => {
  const r = spawnSync(process.execPath, ["sdk/run.mjs", ".", "resolve", "url:https://ok.ru/video/123"], { encoding: "utf8" });
  const out = (r.stdout || "") + (r.stderr || "");
  assert.equal(r.status, 0, out);
  assert.match(out, /ok\.ru/);
});
