import test from "node:test";
import assert from "node:assert/strict";
import { parseTitles, cardFrom, matchPlugins, resolveCards } from "../src/cards.js";
import { convStore } from "../src/convs.js";
import { chatView, runCards, everyOf } from "../src/chat.js";

const walk = (n, f) => { if (n && typeof n === "object") { f(n); Object.values(n).forEach((v) => walk(v, f)); } };
const nodes = (t) => { const a = []; walk(t, (n) => a.push(n)); return a; };
const ok = (json) => ({ ok: true, status: 200, json: async () => json });

const SEARCH = { results: [
  { id: 1, media_type: "person", name: "Alguien" },
  { id: 2, media_type: "movie", title: "Adulto", adult: true, release_date: "2015-01-01" },
  { id: 3, media_type: "movie", title: "Remake", release_date: "2000-05-01", vote_average: 5 },
  { id: 4, media_type: "movie", title: "Mad Max: Fury Road", release_date: "2015-05-13", vote_average: 7.8123, poster_path: "/p.jpg", overview: "o" },
  { id: 5, media_type: "tv", name: "Mad Max serie", first_air_date: "2015-01-01" },
] };

function install(extra = {}) {
  const m = new Map();
  globalThis.kino = {
    storage: { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) },
    fetch: async (url) => ok(url.endsWith("chatCustom") ? { choices: [{ message: { content: "Mira estas.\n[[titulos: Mad Max Fury Road (2015, película)]]" } }] } : { data: { data: [] } }),
    vault: { get: async () => ({ v: 1, iv: "00", data: "x" }) },
    secret: () => "k",
    crypto: { ...(globalThis.kino && globalThis.kino.crypto), decrypt: () => '{"jwtSecret":"s"}' },
    tmdb: async () => SEARCH,
    plugins: { callAll: async () => [{ id: "xuper", name: "Xuper", ok: true, value: [{ id: "x", ref: "r", title: "Mad Max Fury Road", kind: "movie", year: 2015 }] }, { name: "Otro", ok: false, code: "timeout" }] },
    ...extra,
  };
}

test("parseTitles quita la marca (variantes de espacios y mayúsculas) y guarda título, año y tipo; máx. 6", () => {
  const r = parseTitles("Te recomiendo estas.\n\n[[ TITULOS :  Dark (2017, serie) | Parásitos (2019)|Sin año | ]]  ");
  assert.equal(r.text, "Te recomiendo estas.");
  assert.deepEqual(r.titles, [{ q: "Dark", year: 2017, kind: "tv" }, { q: "Parásitos", year: 2019 }, { q: "Sin año" }]);
  assert.deepEqual(parseTitles("hola [[TITLES: A (2001, movie)]]").titles, [{ q: "A", year: 2001, kind: "movie" }]);
  assert.equal(parseTitles("Sin marca").titles.length, 0);
  assert.equal(parseTitles("x [[TITULOS: " + Array.from({ length: 9 }, (_, i) => "T" + i).join(" | ") + "]]").titles.length, 6);
});

test("cardFrom arma la tarjeta del mejor resultado no adulto, prefiriendo el año; null si no hay", () => {
  const c = cardFrom(SEARCH, { q: "Mad Max", year: 2015, kind: "movie" });
  assert.deepEqual(c, { tmdb: 4, kind: "movie", title: "Mad Max: Fury Road", year: 2015, rating: 7.8, poster: "https://image.tmdb.org/t/p/w342/p.jpg", overview: "o" });
  assert.equal(cardFrom(SEARCH, { q: "x" }).tmdb, 3); // sin año: el primero válido (el adulto y la persona se saltan)
  assert.equal(cardFrom(SEARCH, { q: "x", kind: "tv" }).kind, "series");
  assert.equal(cardFrom({ results: [] }, { q: "x" }), null);
});

test("matchPlugins: mismo tmdb, o título + año; ignora entradas fallidas", () => {
  const card = { tmdb: 4, title: "Mad Max: Fury Road", year: 2015 };
  const e = (name, value, okk = true) => ({ name, ok: okk, value });
  assert.deepEqual(matchPlugins(card, [e("A", [{ tmdb: 4, title: "otro" }]), e("B", [{ title: "Mad Max Fury Road", year: 2015 }]), e("C", [{ title: "Mad Max Fury Road", year: 1979 }]), e("D", [], false), e("E", [{ tmdb: 9, title: "x" }])]), ["A", "B"]);
});

test("resolveCards: TMDB en el idioma de la app + etiquetas; sin kino.tmdb o sin callAll no falla", async () => {
  const calls = [];
  install({ tmdb: async (p, q) => { calls.push([p, q]); return SEARCH; }, lang: "en" });
  const [c] = await resolveCards([{ q: "Mad Max", year: 2015 }]);
  assert.equal(calls[0][0], "/search/multi");
  assert.equal(calls[0][1].language, "en-US");
  assert.deepEqual(c.plugins, ["Xuper"]);
  install({ plugins: { callAll: async () => { throw new Error("x"); } } });
  assert.equal((await resolveCards([{ q: "Mad Max" }]))[0].plugins, undefined);
  install({ plugins: undefined });
  assert.equal((await resolveCards([{ q: "Mad Max" }])).length, 1);
  install({ tmdb: undefined });
  assert.deepEqual(await resolveCards([{ q: "x" }]), []);
  install({ tmdb: async () => { throw new Error("rate_limited"); } });
  assert.deepEqual(await resolveCards([{ q: "x" }]), []);
});

test("resolveCards: kino.sleep de Kino solo acepta 0..5000 ms y aun así salen las tarjetas", async () => {
  const sleep = async (ms) => { if (ms > 5000) throw new Error("invalid_request"); await new Promise((r) => setTimeout(r, 0)); };
  install({ tmdb: async () => { await new Promise((r) => setTimeout(r, 5)); return SEARCH; }, sleep });
  assert.equal((await resolveCards([{ q: "Mad Max", year: 2015 }])).length, 1);
});

test("el tic cards guarda las tarjetas en SU conversación aunque la persona esté en otra", async () => {
  install();
  convStore.save("A", { messages: [{ role: "user", text: "q", at: 1 }, { role: "bot", text: "r", at: 2, titles: [{ q: "Mad Max", year: 2015 }] }], suggests: [] });
  convStore.save("B", { messages: [{ role: "user", text: "q", at: 1 }, { role: "bot", text: "r", at: 2 }], suggests: [] });
  const state = { convId: "B", needCards: "A", model: "GPT-4o" };
  assert.deepEqual(everyOf(state), { ms: 1000, event: "cards" });
  await runCards(state);
  assert.equal(state.needCards, null);
  assert.equal(everyOf(state), undefined);
  assert.equal(convStore.load("A").messages[1].cards[0].tmdb, 4);
  assert.equal(convStore.load("B").messages[1].cards, undefined);
});

test("vista: esqueletos mientras se resuelve; luego tarjeta con póster 2:3, título, año · ★, etiqueta y go.titleByIds (también en TV)", () => {
  install();
  const card = { tmdb: 4, kind: "movie", title: "Mad Max: Fury Road", year: 2015, rating: 7.8, poster: "https://image.tmdb.org/t/p/w342/p.jpg", plugins: ["Xuper"] };
  convStore.save("A", { messages: [{ role: "user", text: "q", at: 1 }, { role: "bot", text: "r", at: 2, titles: [{ q: "a" }, { q: "b" }] }], suggests: [] });
  const loading = nodes(chatView({ convId: "A", model: "GPT-4o", needCards: "A" }));
  assert.equal(loading.filter((n) => n.type === "Skeleton").length, 2);
  convStore.save("A", { messages: [{ role: "user", text: "q", at: 1 }, { role: "bot", text: "r", at: 2, titles: [{ q: "a" }], cards: [card] }], suggests: [] });
  for (const ctx of [{}, { device: "tv" }]) {
    const ns = nodes(chatView({ convId: "A", model: "GPT-4o" }, ctx));
    assert.ok(!ns.some((n) => n.type === "Skeleton"));
    const c = ns.find((n) => n.key === "mv-1-0");
    assert.deepEqual(c.onTap, { go: { titleByIds: { tmdb: 4, kind: "movie", title: "Mad Max: Fury Road", year: 2015 } } });
    assert.equal(ns.find((n) => n.key === "mv-p-1-0").aspect, "2:3");
    assert.equal(ns.find((n) => n.key === "mv-m-1-0").text, "2015 · ★7.8");
    assert.equal(ns.find((n) => n.key === "mv-b-1-0-0").text, "En Xuper");
    assert.deepEqual(ns.find((n) => n.key === "mv-go-1-0").onPressed, c.onTap); // «Ver»: Kino's title page, a tap from playing
    assert.equal(ns.find((n) => n.key === "mv-n-1-0").maxLines, 2);
  }
});

// Kino merges a state patch key by key; only null deletes a key.
const kinoMerge = (cur, patch) => {
  const out = { ...cur };
  for (const [k, v] of Object.entries(patch || {})) {
    if (v === null) delete out[k];
    else if (v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object") out[k] = kinoMerge(out[k], v);
    else out[k] = v;
  }
  return out;
};

test("ciclo completo con mezcla de Kino: send → reply → reveal → cards → suggest termina sin timer; marca fuera del texto; UNA respuesta", async () => {
  install();
  let chats = 0;
  const f = globalThis.kino.fetch;
  globalThis.kino.fetch = async (u, o) => { if (u.endsWith("chatCustom")) chats++; return f(u, o); };
  const { screenEvent } = await import("../src/plugin.js");
  let state = { convId: "K", model: "GPT-4o", tab: "chat" };
  const apply = async (name, extra = {}) => { const out = await screenEvent({ name, state: structuredClone(state), ...extra }); state = kinoMerge(state, out.state); };
  await apply("send", { value: "hola" });
  const seen = [];
  for (let i = 0; i < 12 && everyOf(state); i++) { seen.push(everyOf(state).event); await apply(everyOf(state).event); }
  assert.deepEqual(seen, ["reply", "tools", "cards", "suggest"]);
  assert.equal(everyOf(state), undefined);
  assert.equal(chats, 2); // the reply and the search planner
  const bot = convStore.load("K").messages.filter((m) => m.role === "bot");
  assert.equal(bot.length, 1);
  assert.equal(bot[0].text, "Mira estas.");
  assert.equal(bot[0].cards.length, 1);
});

test("serie que tiene un plugin: Reproducir abre su capítulo 1 con go.episode en ese plugin; película: Ver", async () => {
  const { seriesSource, labelPlugins } = await import("../src/cards.js");
  const entries = [{ repo: "xuper-plugin/kino-plugin-latino", id: "latino", name: "Latino", ok: true, value: [{ id: "bb-1", ref: "/serie/breaking-bad", title: "Breaking Bad", kind: "series", tmdb: 1396 }] }];
  const serie = { tmdb: 1396, kind: "series", title: "Breaking Bad", year: 2008 };
  assert.deepEqual(seriesSource(serie, entries), { origin: "xuper-plugin/kino-plugin-latino", ref: "/serie/breaking-bad", id: "bb-1", kind: "series", name: "Latino" });
  assert.equal(seriesSource({ ...serie, kind: "movie" }, entries), null);
  assert.equal(seriesSource(serie, [{ ...entries[0], ok: false }]), null);
  assert.equal(seriesSource(serie, [{ ...entries[0], value: [{ ...entries[0].value[0], id: "no válido!" }] }]).id, undefined);
  install({ plugins: { callAll: async () => entries } });
  const card = await labelPlugins({ ...serie });
  assert.deepEqual(card.plugins, ["Latino"]);
  assert.equal(card.play.origin, "xuper-plugin/kino-plugin-latino");
  convStore.save("S", { messages: [{ role: "user", text: "q", at: 1 }, { role: "bot", text: "r", at: 2, cards: [card, { tmdb: 4, kind: "movie", title: "Mad Max" }] }], suggests: [] });
  const ns = nodes(chatView({ convId: "S", model: "GPT-4o" }, {}));
  const play = ns.find((n) => n.key === "mv-go-1-0");
  assert.equal(play.labelText, "Ep. 1");
  assert.deepEqual(play.onPressed.go.episode, { origin: "xuper-plugin/kino-plugin-latino", ref: "/serie/breaking-bad", season: 1, episode: 1, id: "bb-1", title: "Breaking Bad" });
  assert.equal(ns.find((n) => n.key === "mv-go-1-1").labelText, "Ver");
});

test("película que tiene un plugin: Ver reproduce ahí mismo (go.play de su tarjeta oculta con origin); sin plugin, abre la página", async () => {
  const { pluginSource, labelPlugins } = await import("../src/cards.js");
  const entries = [{ repo: "xuper-plugin/kino-plugin-latino", id: "latino", name: "Latino", ok: true, value: [{ id: "mm-1", ref: "/pelicula/mad-max", title: "Mad Max: Fury Road", kind: "movie", tmdb: 76341 }] }];
  const movie = { tmdb: 76341, kind: "movie", title: "Mad Max: Fury Road", year: 2015 };
  assert.deepEqual(pluginSource(movie, entries), { origin: "xuper-plugin/kino-plugin-latino", ref: "/pelicula/mad-max", id: "mm-1", kind: "movie", name: "Latino" });
  install({ plugins: { callAll: async () => entries } });
  const card = await labelPlugins({ ...movie });
  assert.equal(card.source.origin, "xuper-plugin/kino-plugin-latino");
  assert.equal(card.play, undefined);
  convStore.save("M", { messages: [{ role: "user", text: "q", at: 1 }, { role: "bot", text: "r", at: 2, cards: [card, { tmdb: 9, kind: "movie", title: "Otra" }] }], suggests: [] });
  const ns = nodes(chatView({ convId: "M", model: "GPT-4o" }, {}));
  const btn = ns.find((n) => n.key === "mv-go-1-0");
  assert.deepEqual(btn.onPressed.go.play, { ref: "/pelicula/mad-max", kind: "movie", id: "mm-1", title: "Mad Max: Fury Road" });
  const hidden = ns.find((n) => n.key === "mv-src-1-0");
  assert.equal(hidden.hidden, true);
  assert.deepEqual([hidden.item.ref, hidden.item.kind, hidden.item.id, hidden.item.origin], ["/pelicula/mad-max", "movie", "mm-1", "xuper-plugin/kino-plugin-latino"]);
  assert.ok(ns.find((n) => n.key === "mv-go-1-1").onPressed.go.titleByIds); // no plugin: Kino's title page
});
