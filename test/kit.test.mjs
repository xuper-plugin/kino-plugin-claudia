import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const run = path.join(root, "sdk", "run.mjs");

function setup(storage) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "claudia-kit-"));
  for (const f of ["plugin.js", "kino-plugin.json", "icon.png"]) fs.copyFileSync(path.join(root, f), path.join(dir, f));
  fs.writeFileSync(path.join(dir, ".kino-storage.json"), JSON.stringify(storage));
  return dir;
}
const kit = (dir, args, pre = []) => {
  const r = spawnSync(process.execPath, [run, ...pre, dir, ...args], { encoding: "utf8" });
  const out = (r.stdout || "") + (r.stderr || "");
  assert.ok(!/dropped|an empty answer/.test(out), out);
  return out;
};

const conv = { messages: [{ role: "user", text: "hola" }, { role: "bot", text: "buenas" }, { role: "user", text: "otra" },
  { role: "bot", text: "falló", textEn: "failed", error: true, retry: "otra" }, { role: "bot", text: "ok" }], suggests: ["¿Y ahora?"] };
const sup = () => setup({ supporter: JSON.stringify({ at: 1 }), "conv:main": JSON.stringify(conv) });

const IMM = JSON.stringify({ caps: ["immersive"], insets: { top: 37, bottom: 24, left: 0, right: 0 } });
const CTX = [[], ["--context", IMM], ["--context", JSON.stringify({ device: "tv" })]];

const route = (name, params = {}) => ({ route: { name, params } });
const withCtx = (ctx, extra) => ["--context", JSON.stringify({ ...(ctx[1] ? JSON.parse(ctx[1]) : {}), ...extra })];

test("kit: Home, chat vacío, chat con mensajes y pendiente, categoría, historial, asistente y bienvenida; phone inmersivo, sin caps y tv", () => {
  for (const ctx of CTX) {
    const home = kit(sup(), ["screen"], ["--state", "{}", ...ctx]);
    assert.match(home, /home-scroll/);
    assert.match(home, /rec-grid/); // conv:main migrada aparece en Recientes
    const chat = (d, state) => kit(d, ["screen"], ["--state", state, ...withCtx(ctx, route("chat"))]);
    assert.match(chat(sup(), '{"convId":"main"}'), /buenas/);
    assert.match(chat(setup({ supporter: JSON.stringify({ at: 1 }) }), '{"convId":"nuevo"}'), /ya está activo/);
    assert.match(chat(sup(), '{"convId":"main","pending":{"text":"otra"}}'), /typing/);
    kit(sup(), ["screen"], ["--state", "{}", ...withCtx(ctx, route("cat", { id: "anime" }))]);
    kit(sup(), ["screen"], ["--state", "{}", ...withCtx(ctx, route("history"))]);
    kit(sup(), ["screen"], ["--state", '{"tab":"assistant"}', ...ctx]);
    kit(sup(), ["screen"], ["--state", '{"tab":"assistant","filter":"series"}', ...ctx]);
    assert.match(kit(sup(), ["screen"], ["--state", '{"tab":"settings"}', ...ctx]), /setModel/);
    kit(setup({}), ["screen"], ctx);
  }
  assert.match(kit(sup(), ["screen"], ["--state", "{}", ...CTX[1]]), /"immersive": true/);
  assert.doesNotMatch(kit(sup(), ["screen"], ["--state", "{}", ...CTX[0]]), /immersive/);
});
test("kit: eventos", () => {
  const d = sup();
  kit(setup({}), ["screenEvent", "pwEnter"], ["--state", "{}"]);
  kit(d, ["screenEvent", "tab", "assistant"]);
  kit(d, ["screenEvent", "tab", "settings"]);
  kit(d, ["screenEvent", "setCards", "false"]);
  kit(d, ["screenEvent", "setStream", "true"]);
  kit(d, ["screenEvent", "delAll"]);
  kit(d, ["screenEvent", "asFilter", "anime"]);
  kit(d, ["screenEvent", "model", "GPT-4o"]);
  kit(d, ["screenEvent", "asPick", "watch:0"]);
  kit(d, ["screenEvent", "openCat", "anime"]);
  kit(d, ["screenEvent", "openConv", "main"]);
  kit(d, ["screenEvent", "history"]);
  kit(d, ["screenEvent", "back"]);
  kit(d, ["screenEvent", "share", "1"]);
  kit(d, ["screenEvent", "newChat"]);
  kit(d, ["screenEvent", "homeSend", "", '"hola"']);
  kit(d, ["screenEvent", "regen"], ["--state", '{"convId":"main"}']);
  kit(d, ["screenEvent", "reveal"], ["--state", '{"reveal":{"conv":"main","at":4,"step":1,"steps":2}}']);
  kit(d, ["screenEvent", "reply"], ["--state", '{"pending":{"text":"x"}}']);
  kit(d, ["screenEvent", "suggest"], ["--state", '{"needSuggest":true}']);
});

test("kit: consumidor llama a la puerta ai sin caché -> 'Abre ClaudIA'", () => {
  const prov = setup({});
  const cons = fs.mkdtempSync(path.join(os.tmpdir(), "claudia-cons-"));
  fs.copyFileSync(path.join(root, "icon.png"), path.join(cons, "icon.png"));
  fs.writeFileSync(path.join(cons, "kino-plugin.json"), JSON.stringify({
    id: "consumer", name: "Consumer", version: "1.0.0", apiVersion: 37, entry: "plugin.js", icon: "icon.png", description: "x", author: "t",
    capabilities: ["screen"], hosts: [], screen: { label: "C", labelEn: "C", icon: "magic", menuOpens: "screen" },
    recommends: ["xuper-plugin/kino-plugin-claudia"],
    consumes: { ia: { repo: "xuper-plugin/kino-plugin-claudia", door: "ai", calls: ["ask"] } },
  }));
  fs.writeFileSync(path.join(cons, "plugin.js"),
    `export async function screenEvent(){ try { const r = await kino.plugins.call("ia","ask",{prompt:"hola"}); return {state:{r}}; } catch(e){ return {state:{err:String(e.code)+": "+e.message}}; } }\nexport function screen(){return {};}\n`);
  const r = spawnSync(process.execPath, [run, "--provider", prov, cons, "screenEvent", "ev"], { encoding: "utf8" });
  const out = (r.stdout || "") + (r.stderr || "");
  assert.match(out, /Abre ClaudIA/);
});

test("kit: tarjetas de películas (esqueletos y tarjetas) y tic cards, sin dropped en los tres contextos", () => {
  const card = { tmdb: 4, kind: "movie", title: "Mad Max: Fury Road", year: 2015, rating: 7.8, poster: "https://image.tmdb.org/t/p/w342/p.jpg", plugins: ["Xuper", "GnulaHD"] };
  const mk = (cards) => setup({ supporter: JSON.stringify({ at: 1 }), "conv:k": JSON.stringify({ messages: [{ role: "user", text: "q", at: 1 }, { role: "bot", text: "Mira.", at: 2, titles: [{ q: "a" }, { q: "b" }], ...(cards ? { cards: [card, { ...card, tmdb: 5, poster: undefined, plugins: undefined }] } : {}) }], suggests: [] }) });
  for (const ctx of CTX) {
    const withCards = kit(mk(true), ["screen"], ["--state", '{"convId":"k"}', ...withCtx(ctx, route("chat"))]);
    assert.match(withCards, /titleByIds/);
    assert.match(withCards, /"aspect": "2:3"/);
    assert.match(kit(mk(false), ["screen"], ["--state", '{"convId":"k","needCards":"k"}', ...withCtx(ctx, route("chat"))]), /skeleton/i);
  }
  kit(mk(false), ["screenEvent", "cards"], ["--state", '{"convId":"k","needCards":"k"}']);
});
