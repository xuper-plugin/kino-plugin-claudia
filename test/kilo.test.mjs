import test from "node:test";
import assert from "node:assert/strict";
import { kiloReady, kiloAsk } from "../src/kilo.js";
import { planTool } from "../src/tools.js";
import { proto_ai_ask, proto_ai_agent } from "../src/door.js";

const ok = (body) => ({ status: 200, ok: true, headers: {}, json: async () => body, text: async () => JSON.stringify(body) });
const MOVIE = (id, title, year) => ({ id, title, media_type: "movie", release_date: `${year}-01-01`, vote_average: 7, poster_path: "/p.jpg" });

// ai: async (req) => answer (or undefined to leave kino.ai out); chat: what begamob answers (a string) or an Error to throw.
function install({ ai, chat = "de begamob", tmdb = async () => ({ results: [] }) } = {}) {
  const m = new Map([["vaultBlob", JSON.stringify({ v: 1, iv: "00", data: "AA==" })], ["vaultBlobAt", String(Date.now())], ["identity", JSON.stringify({ userId: "u", deviceId: "d" })]]);
  const seen = { ai: [], chat: 0 };
  globalThis.kino = {
    storage: { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) },
    vault: { get: async () => ({ v: 1, iv: "00", data: "x" }) },
    secret: () => "k",
    crypto: { ...(globalThis.kino && globalThis.kino.crypto), decrypt: () => '{"jwtSecret":"s"}', convert: (s) => Buffer.from(s).toString("base64") },
    fetch: async () => { seen.chat++; if (chat instanceof Error) throw chat; return ok({ choices: [{ message: { content: chat } }] }); },
    tmdb,
    sleep: async (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 50))),
    ...(ai ? { ai: { tools: true, ask: async (req) => { seen.ai.push(req); return ai(req); } } } : {}),
  };
  return seen;
}

test("Kilo listo solo con kino.ai.tools; un rate_limited lo pausa el tiempo que diga Kino", async () => {
  install();
  assert.equal(kiloReady(), false);
  install({ ai: async () => ({ ok: false, error: "rate_limited", message: "x", retryAfterMs: 60000 }) });
  assert.equal(kiloReady(), true);
  assert.equal(await kiloAsk({ prompt: "hola" }), null);
  assert.equal(kiloReady(), false); // paused: nobody asks again before the minute
});

test("Kilo lento se corta en el tope y devuelve null", async () => {
  install({ ai: () => new Promise((r) => setTimeout(() => r({ ok: true, text: "tarde", model: "m" }), 400)) });
  assert.equal(await kiloAsk({ prompt: "hola" }, 60), null);
});

test("buscador: Kilo elige con herramienta real; sin herramienta no busca; si falla, etiquetas de begamob; con begamob nunca Kilo", async () => {
  let seen = install({ ai: async () => ({ ok: true, text: "", model: "m", toolCalls: [{ id: "c1", name: "descubrir", arguments: '{"tipo":"serie","genero":"Comedia","anio":2023,"orden":"mejor"}' }] }) });
  assert.deepEqual(await planTool("s", "comedias buenas de 2023", []), { tool: "descubrir", kind: "tv", genre: "comedia", year: 2023, order: "best" });
  assert.equal(seen.chat, 0);
  assert.equal(seen.ai[0].tools.length, 3);
  seen = install({ ai: async () => ({ ok: true, text: "ninguna", model: "m" }) });
  assert.equal(await planTool("s", "hola", []), null);
  assert.equal(seen.chat, 0);
  seen = install({ ai: async () => ({ ok: false, error: "unavailable", message: "x" }), chat: "[[TMDB_BUSCAR: Matrix]]" });
  assert.deepEqual(await planTool("s", "háblame de Matrix", []), { tool: "buscar", queries: ["Matrix"] });
  assert.equal(seen.chat, 1);
  seen = install({ ai: async () => { throw new Error("no debía llamarse"); }, chat: "[[NINGUNA]]" });
  assert.equal(await planTool("s", "hola", [], "begamob"), null);
  assert.equal(seen.ai.length, 0);
});

test("puerta ask: engine kilo usa Kilo; auto cae a Kilo si begamob falla; begamob nunca usa Kilo; engine inválido -> bad_input", async () => {
  let seen = install({ ai: async () => ({ ok: true, text: "de kilo", model: "m" }) });
  assert.deepEqual(await proto_ai_ask({ prompt: "p", engine: "kilo" }), { text: "de kilo", model: "Kilo" });
  assert.equal(seen.chat, 0);
  install({ ai: async () => ({ ok: true, text: "respaldo", model: "m" }), chat: new Error("caído") });
  assert.equal((await proto_ai_ask({ prompt: "p" })).text, "respaldo");
  seen = install({ ai: async () => ({ ok: true, text: "no", model: "m" }), chat: new Error("caído") });
  await assert.rejects(() => proto_ai_ask({ prompt: "p", engine: "begamob" }), (e) => e.code === "unavailable");
  assert.equal(seen.ai.length, 0);
  await assert.rejects(() => proto_ai_ask({ prompt: "p", engine: "otro" }), (e) => e.code === "bad_input");
});

test("agent: con builtin tmdb ClaudIA ejecuta la búsqueda y sigue; las herramientas del consumidor vuelven como toolCalls", async () => {
  let n = 0;
  install({
    ai: async () => (n++ === 0
      ? { ok: true, text: "", model: "nemotron", toolCalls: [{ id: "t1", name: "tendencias", arguments: '{"tipo":"pelicula","periodo":"semana"}' }] }
      : { ok: true, text: "Esto es lo más visto.", model: "nemotron" }),
    tmdb: async () => ({ results: [MOVIE(7, "Siete", 2025)] }),
  });
  const out = await proto_ai_agent({ prompt: "¿qué está de moda?", builtin: ["tmdb"] });
  assert.equal(out.text, "Esto es lo más visto.");
  assert.deepEqual(out.cards.map((c) => c.tmdb), [7]);
  assert.deepEqual(out.toolCalls, []);
  install({ ai: async () => ({ ok: true, text: "", model: "m", toolCalls: [{ id: "x1", name: "agregar_lista", arguments: '{"tmdb":7}' }] }) });
  const out2 = await proto_ai_agent({ prompt: "guárdala", tools: [{ name: "agregar_lista", parameters: '{"type":"object","properties":{"tmdb":{"type":"integer"}}}' }] });
  assert.deepEqual(out2.toolCalls, [{ id: "x1", name: "agregar_lista", arguments: '{"tmdb":7}' }]);
});

test("agent: sin Kilo -> unavailable; parameters que no es JSON -> bad_input; sin herramientas -> bad_input", async () => {
  install();
  await assert.rejects(() => proto_ai_agent({ prompt: "p", builtin: ["tmdb"] }), (e) => e.code === "unavailable");
  install({ ai: async () => ({ ok: true, text: "", model: "m" }) });
  await assert.rejects(() => proto_ai_agent({ prompt: "p", tools: [{ name: "x", parameters: "no json" }] }), (e) => e.code === "bad_input");
  await assert.rejects(() => proto_ai_agent({ prompt: "p" }), (e) => e.code === "bad_input");
});
