import test from "node:test";
import assert from "node:assert/strict";
import { proto_ai_ask } from "../src/door.js";

function setup({ cache = true } = {}) {
  const store = new Map(cache ? [["vaultBlob", JSON.stringify({ v: 1, iv: "00", data: "AA==" })], ["vaultBlobAt", String(Date.now())], ["identity", JSON.stringify({ userId: "u", deviceId: "d" })]] : []);
  const seen = { vault: 0, fetch: 0, body: null };
  globalThis.kino = {
    vault: { get: async () => { seen.vault++; throw new Error("no"); } },
    secret: () => "K",
    crypto: { ...kino.crypto, decrypt: () => '{"jwtSecret":"s"}', convert: (s) => Buffer.from(s).toString("base64") },
    storage: { get: (k) => (store.has(k) ? store.get(k) : null), set: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) },
    fetch: async (url, o) => { seen.fetch++; seen.body = JSON.parse(o.body); return { ok: true, json: async () => ({ choices: [{ message: { content: "hola" } }] }) }; },
  };
  return seen;
}

test("responde con el modelo por defecto", async () => {
  const s = setup();
  assert.deepEqual(await proto_ai_ask({ prompt: "p" }), { text: "hola", model: "Gemini 2.0" });
  assert.equal(s.body.model, "gemini-2.0-flash");
  assert.equal(s.vault, 0);
});
test("modelo elegido", async () => {
  const s = setup();
  assert.equal((await proto_ai_ask({ prompt: "p", model: "GPT-4o" })).model, "GPT-4o");
  assert.equal(s.body.model, "gpt-4o");
});
test("modelo inválido -> bad_input", async () => {
  setup();
  await assert.rejects(() => proto_ai_ask({ prompt: "p", model: "nope" }), (e) => e.code === "bad_input");
});
test("history recortado a 20 y system primero", async () => {
  const s = setup();
  const history = Array.from({ length: 30 }, (_, i) => ({ role: "user", text: "m" + i }));
  await proto_ai_ask({ prompt: "p", system: "sé breve", history });
  const m = s.body.messages;
  assert.equal(m.length, 22); // system + 20 + prompt
  assert.equal(m[0].role, "system");
  assert.equal(m[0].content[0].text, "sé breve");
  assert.equal(m[1].content[0].text, "m10");
});
test("sin caché: intenta kino.vault.get una vez; si falla, error 'Abre ClaudIA' sin fetch", async () => {
  const s = setup({ cache: false });
  await assert.rejects(() => proto_ai_ask({ prompt: "p" }), /Abre ClaudIA/);
  assert.equal(s.vault, 1);
  assert.equal(s.fetch, 0);
});
test("pasa temperature, topP y json al cuerpo", async () => {
  const s = setup();
  await proto_ai_ask({ prompt: "p", system: "s", temperature: 0.2, topP: 0.9, json: true });
  assert.equal(s.body.temperature, 0.2);
  assert.equal(s.body.top_p, 0.9);
  assert.deepEqual(s.body.response_format, { type: "json_object" });
  assert.equal(s.body.messages[0].role, "system");
  await proto_ai_ask({ prompt: "p" });
  assert.equal(s.body.temperature, undefined);
  assert.equal(s.body.response_format, undefined);
});
test("temperature/topP fuera de rango -> bad_input", async () => {
  setup();
  for (const a of [{ temperature: 2.1 }, { temperature: -1 }, { topP: 1.5 }, { topP: -0.1 }, { temperature: "x" }])
    await assert.rejects(() => proto_ai_ask({ prompt: "p", ...a }), (e) => e.code === "bad_input");
});

import { proto_ai_models, proto_ai_askJson, proto_ai_discover, proto_ai_recommend } from "../src/door.js";
import { spawnSync } from "node:child_process";

// fetch answers in turn: each call to chatCustom takes the next reply.
function replies(list, extra = {}) {
  const seen = setup();
  let i = 0;
  globalThis.kino.fetch = async (url, o) => { seen.fetch++; seen.body = JSON.parse(o.body); return { ok: true, json: async () => ({ choices: [{ message: { content: list[Math.min(i++, list.length - 1)] } }] }) }; };
  Object.assign(globalThis.kino, extra);
  return seen;
}
const R = (id, title, year, kind = "movie") => ({ id, media_type: kind, ...(kind === "tv" ? { name: title, first_air_date: `${year}-01-01` } : { title, release_date: `${year}-01-01` }), vote_average: 7, poster_path: "/x.jpg" });

test("models: los cuatro con su id, cuál responde por defecto y quién hace streaming", () => {
  const { models, default: def } = proto_ai_models();
  assert.equal(def, "Gemini 2.0");
  assert.deepEqual(models.map((m) => [m.name, m.id, m.stream, m.default]), [["Gemini 2.0", "gemini-2.0-flash", false, true], ["GPT-4o", "gpt-4o", true, false], ["GPT-4o mini", "gpt-4o-mini", true, false], ["DeepSeek AI", "deepseek", false, false]]);
});

test("ask: maxTokens, language y plain llegan a la petición; fuera de rango -> bad_input", async () => {
  const s = setup();
  await proto_ai_ask({ prompt: "p", maxTokens: 300, language: "en", plain: true, system: "sé breve" });
  assert.equal(s.body.max_tokens, 300);
  assert.match(s.body.messages[0].content[0].text, /sé breve[\s\S]*código en[\s\S]*sin markdown/);
  await assert.rejects(() => proto_ai_ask({ prompt: "p", maxTokens: 5000 }), (e) => e.code === "bad_input");
  await assert.rejects(() => proto_ai_ask({ prompt: "p", language: "español" }), (e) => e.code === "bad_input");
});

test("askJson: devuelve JSON que parsea (quita ```), reintenta una vez y si no, unavailable", async () => {
  let s = replies(['```json\n{"a":1}\n```']);
  const out = await proto_ai_askJson({ prompt: "p", schema: '{"a":number}' });
  assert.deepEqual(JSON.parse(out.json), { a: 1 });
  assert.equal(out.model, "GPT-4o mini");
  assert.deepEqual(s.body.response_format, { type: "json_object" });
  assert.match(s.body.messages[0].content[0].text, /\{"a":number\}/);
  s = replies(["no es json", '{"ok":true}']);
  assert.equal((await proto_ai_askJson({ prompt: "p" })).json, '{"ok":true}');
  assert.equal(s.fetch, 2);
  replies(["nada", "tampoco"]);
  await assert.rejects(() => proto_ai_askJson({ prompt: "p" }), (e) => e.code === "unavailable");
});

test("discover: el buscador elige la búsqueda y vuelven títulos de TMDB sin preguntar a otros plugins", async () => {
  let asked = 0;
  replies(["[[TMDB_TENDENCIAS: tipo=serie; periodo=semana]]"], {
    tmdb: async (path) => (path === "/trending/tv/week" ? { results: [R(1, "Uno", 2025, "tv"), R(2, "Dos", 2024, "tv")] } : { results: [] }),
    plugins: { callAll: async () => { asked++; return []; } },
  });
  const out = await proto_ai_discover({ query: "series de moda", count: 1 });
  assert.equal(out.search, "tendencias");
  assert.deepEqual(out.items, [{ tmdb: 1, kind: "series", title: "Uno", year: 2025, poster: "https://image.tmdb.org/t/p/w342/x.jpg", rating: 7 }]);
  assert.equal(asked, 0);
  await assert.rejects(() => proto_ai_discover({ query: "  " }), (e) => e.code === "bad_input");
  await assert.rejects(() => proto_ai_discover({ query: "x", count: 50 }), (e) => e.code === "bad_input");
});

test("recommend: el modelo propone (JSON) y cada título se resuelve en TMDB con su razón; sin datos -> bad_input", async () => {
  const s = replies(['{"items":[{"title":"Dune","year":2021,"kind":"movie","reason":"Ciencia ficción épica"},{"title":"Inexistente","year":1900}]}'], {
    tmdb: async (_, p) => ({ results: p.query === "Dune" ? [R(438631, "Dune", 2021)] : [] }),
  });
  const out = await proto_ai_recommend({ watched: [{ title: "Interstellar", year: 2014 }], count: 2 });
  assert.deepEqual(out.items.map((i) => [i.tmdb, i.title, i.reason]), [[438631, "Dune", "Ciencia ficción épica"]]);
  assert.match(s.body.messages.at(-1).content[0].text, /Interstellar \(2014\)/);
  await assert.rejects(() => proto_ai_recommend({}), (e) => e.code === "bad_input");
});

test("kit: Kino valida la respuesta de models contra el out declarado", () => {
  const r = spawnSync(process.execPath, ["sdk/run.mjs", ".", "proto", "ai.models"], { encoding: "utf8" });
  const out = (r.stdout || "") + (r.stderr || "");
  assert.equal(r.status, 0, out);
  assert.doesNotMatch(out, /bad_output|dropped/);
  assert.match(out, /GPT-4o mini/);
});

import { proto_ai_askStream } from "../src/door.js";
import { readFileSync } from "node:fs";
test("askStream: la petición SSE de chatStream con GPT-4o mini por defecto, sin fetch", async () => {
  const s = setup();
  const r = await proto_ai_askStream({ prompt: "p", system: "sé breve", language: "en", history: [{ role: "user", text: "a" }] });
  assert.equal(s.fetch, 0);
  assert.equal(r.request.url, "https://chatapi.begamob.com/api/v2/chatStream");
  assert.equal(r.request.method, "POST");
  assert.match(r.request.headers.authorization, /^Bearer /);
  assert.deepEqual([r.format, r.pick], ["sse", "data.content"]);
  const body = JSON.parse(r.request.body);
  assert.equal(body.model, "gpt-4o-mini");
  assert.equal(body.messages.length, 3); // system + history + prompt
  assert.match(body.messages[0].content[0].text, /sé breve[\s\S]*código en/);
});
test("askStream: GPT-4o sí; Gemini, DeepSeek, Kilo y rangos malos -> bad_input", async () => {
  setup();
  assert.equal(JSON.parse((await proto_ai_askStream({ prompt: "p", model: "GPT-4o" })).request.body).model, "gpt-4o");
  for (const a of [{ model: "Gemini 2.0" }, { model: "DeepSeek AI" }, { model: "Kilo" }, { model: "nope" }, { maxTokens: 5000 }])
    await assert.rejects(() => proto_ai_askStream({ prompt: "p", ...a }), (e) => e.code === "bad_input");
});
test("askStream solo en enhancements 38: un Kino sin llamadas de stream no rechaza el manifiesto", () => {
  const m = JSON.parse(readFileSync(new URL("../kino-plugin.json", import.meta.url), "utf8"));
  assert.equal(m.provides.ai.calls.askStream, undefined);
  const e = m.enhancements["38"].provides.ai.calls;
  assert.equal(e.askStream.out, "stream");
  assert.deepEqual(Object.keys(e).filter((k) => k !== "askStream"), Object.keys(m.provides.ai.calls));
  assert.deepEqual(m.enhancements["38"].provides.ai.types, m.provides.ai.types);
});
test("askStream pasa las reglas del kit: bloque provides de enhancements 38 y la respuesta como petición de stream", async () => {
  const { parseProvides, streamRequestOf } = await import("../sdk/protocol.mjs");
  const m = JSON.parse(readFileSync(new URL("../kino-plugin.json", import.meta.url), "utf8"));
  const [door] = parseProvides(m.enhancements["38"].provides);
  assert.equal(door.calls.askStream.isStream, true);
  setup();
  const r = await proto_ai_askStream({ prompt: "p" });
  assert.equal(typeof streamRequestOf(r.request, r.pick), "object"); // a string is the error
});
