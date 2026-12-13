import test from "node:test";
import assert from "node:assert/strict";
import { CATEGORIES, assistantView, pickPrompt } from "../src/assistant.js";

const walk = (n, f) => { if (n && typeof n === "object") { f(n); Object.values(n).forEach((v) => walk(v, f)); } };
const nodes = (t) => { const a = []; walk(t, (n) => a.push(n)); return a; };

test("assistantView lista las categorias esperadas", () => {
  const labels = nodes(assistantView({})).map((n) => n.textEn);
  for (const l of ["Social", "Email", "Business & Marketing", "Education"]) assert.ok(labels.includes(l), l);
});

test("pickPrompt resuelve args validos y rechaza invalidos", () => {
  assert.equal(pickPrompt("social:0").textEn, CATEGORIES[0].prompts[0].textEn);
  assert.equal(pickPrompt("nope:0"), null);
  assert.equal(pickPrompt("social:99"), null);
  assert.equal(pickPrompt(undefined), null);
});

test("cada plantilla tocable usa asPick con arg resoluble", () => {
  const taps = nodes(assistantView({})).filter((n) => n.onTap);
  assert.equal(taps.length, CATEGORIES.reduce((s, c) => s + c.prompts.length, 0));
  for (const t of taps) { assert.equal(t.onTap.event, "asPick"); assert.ok(pickPrompt(t.onTap.arg)); }
});
