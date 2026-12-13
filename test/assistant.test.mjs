import test from "node:test";
import assert from "node:assert/strict";
import { CATEGORIES, assistantView, pickPrompt } from "../src/assistant.js";

const walk = (n, f) => { if (n && typeof n === "object") { f(n); Object.values(n).forEach((v) => walk(v, f)); } };
const nodes = (t) => { const a = []; walk(t, (n) => a.push(n)); return a; };

test("assistantView lista las categorias esperadas", () => {
  const labels = nodes(assistantView({})).map((n) => n.textEn);
  for (const l of ["What to watch", "Movies", "Series", "Anime", "Trivia & games", "Movie night", "Writing", "Daily life"]) assert.ok(labels.includes(l), l);
});

test("pickPrompt resuelve args validos y rechaza invalidos", () => {
  assert.equal(pickPrompt("watch:0").textEn, CATEGORIES[0].prompts[0].textEn);
  assert.equal(pickPrompt("nope:0"), null);
  assert.equal(pickPrompt("social:99"), null);
  assert.equal(pickPrompt(undefined), null);
});

test("cada plantilla tocable usa asPick con arg resoluble", () => {
  const taps = nodes(assistantView({})).filter((n) => n.onTap);
  assert.equal(taps.length, CATEGORIES.length * 2); // «Todo»: 2 por categoría
  const one = nodes(assistantView({ filter: "anime" })).filter((n) => n.onTap);
  assert.equal(one.length, CATEGORIES.find((c) => c.id === "anime").prompts.length);
  assert.equal(nodes(assistantView({ filter: "anime" })).find((n) => n.key === "flt-anime").type, "ElevatedButton");
  assert.equal(nodes(assistantView({})).find((n) => n.key === "flt-all").type, "ElevatedButton");
  for (const t of taps) { assert.equal(t.onTap.event, "asPick"); assert.ok(pickPrompt(t.onTap.arg)); }
});
