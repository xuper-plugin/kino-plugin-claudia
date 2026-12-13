// Movie/series cards under a reply: ClaudIA ends its answer with a hidden line [[TITULOS: Título (año) | Otro (año)]];
// we strip it, keep the titles in the message, and a "cards" tic resolves them (kino.tmdb) and finds where to watch them (plugin doors).
import { isEs } from "./strings.js";

export const MAX_TITLES = 6;
const MARK = /\[\[\s*(?:TITULOS|TÍTULOS|TITLES)\s*:([\s\S]*?)\]\]/gi;

/** Strips the marker from a reply: { text, titles: [{ q, year?, kind? }] } (kind "movie"|"tv" only when the model said so). */
export function parseTitles(reply) {
  const titles = [];
  let found = false;
  let text = String(reply).replace(MARK, (_, body) => {
    for (const part of body.split("|")) {
      const m = /^\s*(.+?)\s*(?:\(([^)]*)\))?\s*$/.exec(part);
      if (!m || !m[1].trim()) continue;
      const hint = m[2] || "";
      const year = (/\b(1[89]\d\d|20\d\d)\b/.exec(hint) || [])[1];
      const kind = /serie|series|\btv\b|show/i.test(hint) ? "tv" : /pel[ií]cula|movie|film/i.test(hint) ? "movie" : undefined;
      if (titles.length < MAX_TITLES) titles.push({ q: m[1].trim().slice(0, 100), ...(year ? { year: +year } : {}), ...(kind ? { kind } : {}) });
    }
    found = true;
    return "";
  });
  if (found) text = text.replace(/\s+$/, "");
  return { text, titles };
}

const yearOf = (r) => +String(r.release_date || r.first_air_date || "").slice(0, 4) || 0;

/** The best non-adult movie/series of a TMDB /search/multi answer for a parsed title, as a card; or null. */
export function cardFrom(answer, t) {
  const ok = ((answer && answer.results) || []).filter((r) => (r.media_type === "movie" || r.media_type === "tv") && !r.adult && r.id > 0 && (!t.kind || r.media_type === t.kind));
  const r = (t.year && ok.find((x) => Math.abs(yearOf(x) - t.year) <= 1)) || ok[0];
  if (!r) return null;
  const rating = Math.round((r.vote_average || 0) * 10) / 10;
  return { tmdb: r.id, kind: r.media_type === "tv" ? "series" : "movie", title: String(r.title || r.name || t.q).slice(0, 120), year: yearOf(r) || undefined,
    ...(rating > 0 ? { rating } : {}), ...(r.poster_path ? { poster: "https://image.tmdb.org/t/p/w342" + r.poster_path } : {}), ...(r.overview ? { overview: String(r.overview).slice(0, 160) } : {}) };
}

const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Names of the plugins (callAll entries) whose results hold this card: same tmdb, or same title and year. */
export function matchPlugins(card, entries) {
  const names = [];
  for (const e of entries || []) {
    if (!e || !e.ok || !Array.isArray(e.value)) continue;
    if (e.value.some((it) => (it.tmdb && it.tmdb === card.tmdb) || (norm(it.title) === norm(card.title) && (!card.year || !it.year || +it.year === card.year)))) names.push(String(e.name || e.id || e.repo));
  }
  return names;
}

// kino.sleep takes 0..5000 ms: wait in steps; a refused sleep only drops the time limit, never the card.
const wait = async (ms) => { for (; ms > 0; ms -= 5000) await kino.sleep(Math.min(ms, 5000)); return null; };
const within = (p, ms) => (typeof kino.sleep === "function" ? Promise.race([p, wait(ms).catch(() => p)]) : p);

/** Resolves parsed titles into cards (TMDB + the user's plugin doors), in parallel and never throwing. Each title under 12 s (the tic has 20). */
export async function resolveCards(titles) {
  if (typeof kino.tmdb !== "function") return [];
  const language = isEs() ? "es-ES" : "en-US";
  const one = async (t) => {
    try {
      const card = cardFrom(await kino.tmdb("/search/multi", { query: t.q, language, include_adult: false, page: 1 }), t);
      if (!card) return null;
      try {
        if (kino.plugins && typeof kino.plugins.callAll === "function") {
          const entries = await kino.plugins.callAll("xuper", "search", { q: card.title, type: card.kind, tmdb: card.tmdb });
          const plugins = matchPlugins(card, entries);
          if (plugins.length) card.plugins = plugins.slice(0, 2);
        }
      } catch (e) { /* no labels */ }
      return card;
    } catch (e) { return null; }
  };
  const all = await Promise.all(titles.map((t) => within(one(t), 12000)));
  const seen = new Set();
  return all.filter((c) => c && !seen.has(c.tmdb) && seen.add(c.tmdb));
}
