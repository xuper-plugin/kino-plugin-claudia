import test from "node:test";
import assert from "node:assert/strict";
import { parseTool, toolCards } from "../src/tools.js";
import { convStore, runTools, startTurn, chatView } from "../src/chat.js";

const ok = (body) => ({ status: 200, ok: true, headers: {}, json: async () => body, text: async () => JSON.stringify(body), body: JSON.stringify(body) });
const nodes = (n, out = []) => { if (!n || typeof n !== "object") return out; out.push(n); for (const v of Object.values(n)) (Array.isArray(v) ? v : [v]).forEach((c) => nodes(c, out)); return out; };
const MOVIE = (id, title, year, extra = {}) => ({ id, title, release_date: `${year}-05-01`, vote_average: 7.4, poster_path: `/p${id}.jpg`, ...extra });

function install({ planner = "[[NINGUNA]]", tmdb = async () => ({ results: [] }) } = {}) {
  const m = new Map();
  const calls = [];
  globalThis.kino = {
    storage: { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) },
    fetch: async (url) => ok(url.endsWith("chatCustom") ? { choices: [{ message: { content: planner } }] } : { data: { data: [] } }),
    vault: { get: async () => ({ v: 1, iv: "00", data: "x" }) },
    secret: () => "k",
    crypto: { ...(globalThis.kino && globalThis.kino.crypto), decrypt: () => '{"jwtSecret":"s"}' },
    tmdb: async (path, params) => { calls.push([path, params]); return tmdb(path, params); },
    plugins: { callAll: async () => [] },
  };
  return calls;
}

test("parseTool: lee las cuatro etiquetas y descarta lo que no entiende", () => {
  assert.deepEqual(parseTool("[[TMDB_BUSCAR: Matrix | Dune ]]"), { tool: "buscar", queries: ["Matrix", "Dune"] });
  assert.deepEqual(parseTool("Claro: [[TMDB_DESCUBRIR: tipo=serie; genero=Comedia; anio=2023; orden=mejor]]"), { tool: "descubrir", kind: "tv", genre: "comedia", year: 2023, order: "best" });
  assert.deepEqual(parseTool("[[TMDB_DESCUBRIR: genero=acción]]"), { tool: "descubrir", kind: "movie", genre: "accion", order: "popular" });
  assert.deepEqual(parseTool("[[TMDB_TENDENCIAS: tipo=todo; periodo=dia]]"), { tool: "tendencias", kind: "all", period: "day" });
  assert.equal(parseTool("[[NINGUNA]]"), null);
  assert.equal(parseTool("no sé"), null);
  assert.equal(parseTool("[[TMDB_BUSCAR: ]]"), null);
});

test("toolCards: descubrir mapea el género por nombre y ordena; tendencias deja solo películas y series", async () => {
  const calls = install({ tmdb: async (path) => {
    if (path === "/genre/movie/list") return { genres: [{ id: 28, name: "Acción" }, { id: 878, name: "Ciencia ficción" }] };
    if (path === "/discover/movie") return { results: [MOVIE(1, "Uno", 2024), MOVIE(2, "Dos", 2024, { adult: true })] };
    if (path === "/trending/all/week") return { results: [{ ...MOVIE(3, "Tres", 2025), media_type: "movie" }, { id: 9, name: "Alguien", media_type: "person" }] };
    return { results: [] };
  } });
  const d = await toolCards({ tool: "descubrir", kind: "movie", genre: "accion", year: 2024, order: "best" });
  assert.deepEqual(d.map((c) => [c.tmdb, c.kind, c.title, c.year]), [[1, "movie", "Uno", 2024]]); // the adult one is left out
  const params = calls.find((c) => c[0] === "/discover/movie")[1];
  assert.equal(params.with_genres, 28);
  assert.equal(params.primary_release_year, 2024);
  assert.equal(params.sort_by, "vote_average.desc");
  const t = await toolCards({ tool: "tendencias", kind: "all", period: "week" });
  assert.deepEqual(t.map((c) => c.tmdb), [3]);
});

test("toolCards: un título trae sus mejores coincidencias; varios, la mejor de cada uno; TMDB caído no lanza", async () => {
  install({ tmdb: async (_, p) => ({ results: [{ ...MOVIE(p.query.length, p.query, 2000), media_type: "movie" }, { ...MOVIE(100 + p.query.length, p.query + " 2", 2003), media_type: "movie" }] }) });
  assert.equal((await toolCards({ tool: "buscar", queries: ["Matrix"] })).length, 2);
  assert.deepEqual((await toolCards({ tool: "buscar", queries: ["Up", "Dune"] })).map((c) => c.title), ["Up", "Dune"]);
  install({ tmdb: async () => { throw new Error("network"); } });
  assert.deepEqual(await toolCards({ tool: "tendencias", kind: "movie", period: "week" }), []);
});

test("tic tools: con la respuesta aún en vivo deja las tarjetas en el estado y la burbuja live las muestra; al guardar van al mensaje", async () => {
  install({ planner: "[[TMDB_TENDENCIAS: tipo=pelicula; periodo=semana]]", tmdb: async () => ({ results: [{ ...MOVIE(7, "Siete", 2025), media_type: "movie" }] }) });
  const { state } = await startTurn({ convId: "T", model: "GPT-4o" }, "qué está de moda", true, { caps: ["stream"] });
  assert.ok(state.live && state.needTools);
  const loading = nodes(chatView(state, { caps: ["stream"] }));
  assert.ok(loading.some((n) => n.type === "Skeleton")); // searching: skeletons under the live text
  await runTools(state);
  assert.equal(state.needTools, null);
  assert.deepEqual(state.toolCards.cards.map((c) => c.tmdb), [7]);
  assert.ok(nodes(chatView(state, { caps: ["stream"] })).some((n) => n.key === "mv-live-0"));
  const { streamDone } = await import("../src/chat.js");
  streamDone(state, { text: "Esto es lo más visto esta semana." });
  const bot = convStore.load("T").messages.at(-1);
  assert.deepEqual(bot.cards.map((c) => c.tmdb), [7]);
  assert.equal(state.toolCards, null);
});

test("tic tools: si la respuesta ya se guardó, las tarjetas van directo a ese mensaje; sin tarjetas no toca nada", async () => {
  install({ planner: "[[TMDB_BUSCAR: Matrix]]", tmdb: async () => ({ results: [{ ...MOVIE(603, "Matrix", 1999), media_type: "movie" }] }) });
  const state = { convId: "U", model: "Gemini 2.0", needTools: { convId: "U", text: "háblame de Matrix", at: 1 } };
  convStore.save("U", { messages: [{ role: "user", text: "háblame de Matrix", at: 1 }, { role: "bot", text: "Es de 1999.", at: 2 }], suggests: [] });
  await runTools(state);
  assert.deepEqual(convStore.load("U").messages.at(-1).cards.map((c) => c.tmdb), [603]);
  install({ planner: "[[NINGUNA]]" });
  const s2 = { convId: "U", needTools: { convId: "U", text: "hola", at: 1 } };
  await runTools(s2);
  assert.ok(!s2.toolCards && !s2.needTools);
});

test("con las tarjetas apagadas en Configuración no se lanza el buscador", async () => {
  install();
  globalThis.kino.storage.set("set:cards", "off");
  const { state } = await startTurn({ convId: "V", model: "Gemini 2.0" }, "recomiéndame algo", true);
  assert.equal(state.needTools, null);
});
