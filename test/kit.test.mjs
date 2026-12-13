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

test("kit: chat con mensajes, sin avisos", () => {
  const out = kit(sup(), ["screen"], ["--state", "{}"]);
  assert.match(out, /msgs/);
  assert.match(out, /buenas/);
});
test("kit: asistente", () => kit(sup(), ["screen"], ["--state", '{"tab":"assistant"}']));
test("kit: bienvenida phone y tv", () => {
  for (const d of ["phone", "tv"]) kit(setup({}), ["screen"], ["--context", JSON.stringify({ device: d })]);
});
test("kit: eventos", () => {
  const d = sup();
  kit(setup({}), ["screenEvent", "pwEnter"], ["--state", "{}"]);
  kit(d, ["screenEvent", "tab", "assistant"]);
  kit(d, ["screenEvent", "model", "GPT-4o"]);
  kit(d, ["screenEvent", "asPick", "social:0"]);
  kit(d, ["screenEvent", "newChat"]);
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
