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
