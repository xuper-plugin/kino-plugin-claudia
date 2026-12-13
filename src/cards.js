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

/** A TMDB movie or series result as a card (`kind` when the answer has no media_type, as /discover's). */
export function toCard(r, kind = r.media_type, q = "") {
  const rating = Math.round((r.vote_average || 0) * 10) / 10;
  return { tmdb: r.id, kind: kind === "tv" ? "series" : "movie", title: String(r.title || r.name || q).slice(0, 120), year: yearOf(r) || undefined,
    ...(rating > 0 ? { rating } : {}), ...(r.poster_path ? { poster: "https://image.tmdb.org/t/p/w342" + r.poster_path } : {}), ...(r.overview ? { overview: String(r.overview).slice(0, 160) } : {}) };
}

/** The non-adult movies/series of a TMDB answer (`kind` stands in for a missing media_type). */
export const screenable = (answer, kind) => ((answer && answer.results) || [])
  .map((r) => (r.media_type ? r : { ...r, media_type: kind }))
  .filter((r) => (r.media_type === "movie" || r.media_type === "tv") && !r.adult && r.id > 0);

/** The best non-adult movie/series of a TMDB /search/multi answer for a parsed title, as a card; or null. */
export function cardFrom(answer, t) {
  const ok = screenable(answer).filter((r) => !t.kind || r.media_type === t.kind);
  const r = (t.year && ok.find((x) => Math.abs(yearOf(x) - t.year) <= 1)) || ok[0];
  return r ? toCard(r, r.media_type, t.q) : null;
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
export const within = (p, ms) => (typeof kino.sleep === "function" ? Promise.race([p, wait(ms).catch(() => p)]) : p);

const EPISODE_ID = /^[A-Za-z0-9._~-]{1,128}$/;

/**
 * The first installed plugin whose catalog door has this card's title, as Kino needs it to play there: that plugin's repo as
 * `origin`, its own `ref`, `id` and `kind`. null when no plugin has it.
 */
export function pluginSource(card, entries) {
  if (!card) return null;
  for (const e of entries || []) {
    if (!e || !e.ok || !Array.isArray(e.value) || !e.repo) continue;
    const it = e.value.find((x) => x && x.ref && ((x.tmdb && x.tmdb === card.tmdb) || norm(x.title) === norm(card.title)));
    if (it) return { origin: String(e.repo), ref: String(it.ref).slice(0, 4096), ...(EPISODE_ID.test(String(it.id || "")) ? { id: String(it.id) } : {}),
      kind: it.kind === "series" || it.kind === "movie" ? it.kind : card.kind === "series" ? "series" : "movie", name: String(e.name || e.repo) };
  }
  return null;
}

/** A series card's source, for go.episode (its first chapter plays in that plugin); null for a movie. */
export const seriesSource = (card, entries) => (card && card.kind === "series" ? pluginSource(card, entries) : null);

/** Adds where to watch a card (the plugins whose catalog door has it, at most 2); never throws. */
export async function labelPlugins(card) {
  try {
    if (kino.plugins && typeof kino.plugins.callAll === "function") {
      const entries = await kino.plugins.callAll("xuper", "search", { q: card.title, type: card.kind, tmdb: card.tmdb });
      const plugins = matchPlugins(card, entries);
      if (plugins.length) card.plugins = plugins.slice(0, 2);
      const src = pluginSource(card, entries);
      // A series plays its first chapter there (go.episode); a movie plays at once there (go.play of its card with `origin`).
      if (src && card.kind === "series") card.play = src;
      else if (src) card.source = src;
    }
  } catch (e) { /* no labels */ }
  return card;
}

/** Cards without repeats, each labelled with its plugins in parallel (each under 12 s: the tic has 20). */
export async function labelled(cards) {
  const seen = new Set();
  const unique = cards.filter((c) => c && !seen.has(c.tmdb) && seen.add(c.tmdb));
  return (await Promise.all(unique.map((c) => within(labelPlugins(c), 12000)))).filter(Boolean);
}

/** Resolves parsed titles into cards (TMDB + the user's plugin doors), in parallel and never throwing. */
export async function resolveCards(titles) {
  if (typeof kino.tmdb !== "function") return [];
  const language = isEs() ? "es-ES" : "en-US";
  const one = async (t) => {
    try { return cardFrom(await kino.tmdb("/search/multi", { query: t.q, language, include_adult: false, page: 1 }), t); } catch (e) { return null; }
  };
  return labelled(await Promise.all(titles.map((t) => within(one(t), 12000))));
}
