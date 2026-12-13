// The parallel search: while the reply streams, a second, plain call picks ONE TMDB search as a text tag (the service strips
// real tool calls), ClaudIA runs it with kino.tmdb (Kino's key) and the cards show under the reply.
import { chat } from "./api.js";
import { isEs } from "./strings.js";
import { toCard, screenable, cardFrom, labelled, within } from "./cards.js";
import { kiloAllowed, kiloAsk } from "./kilo.js";

export const MAX_TOOL_CARDS = 8;
const PLANNER_MODEL = "gpt-4o-mini"; // fast and follows the tag format; the reply keeps the person's model

const PLANNER_ES = "Eres el buscador de ClaudIA dentro de la app Kino. Lee el último mensaje de la persona (y el contexto) y decide qué buscar en TMDB para mostrarle fichas de películas o series. Responde SOLO con una de estas líneas, sin nada más:\n" +
  "[[TMDB_BUSCAR: título]] para títulos concretos que se nombran o de los que se habla (varios separados por |, como mucho 6)\n" +
  "[[TMDB_DESCUBRIR: tipo=pelicula; genero=accion; anio=2024; orden=popular]] para recomendaciones por género, año o calidad (tipo pelicula o serie; anio y genero opcionales; orden popular o mejor)\n" +
  "[[TMDB_TENDENCIAS: tipo=pelicula; periodo=semana]] para lo que está de moda, estrenos o lo más visto (tipo pelicula, serie o todo; periodo dia o semana)\n" +
  "[[NINGUNA]] si no hace falta mostrar títulos.";
const PLANNER_EN = "You are ClaudIA's search step inside the Kino app. Read the person's last message (and the context) and decide what to look up on TMDB to show movie or series cards. Reply ONLY with one of these lines, nothing else:\n" +
  "[[TMDB_BUSCAR: title]] for specific titles named or discussed (several separated by |, at most 6)\n" +
  "[[TMDB_DESCUBRIR: tipo=pelicula; genero=action; anio=2024; orden=popular]] for recommendations by genre, year or quality (tipo pelicula or serie; anio and genero optional; orden popular or mejor)\n" +
  "[[TMDB_TENDENCIAS: tipo=pelicula; periodo=semana]] for what is trending, new or most watched (tipo pelicula, serie or todo; periodo dia or semana)\n" +
  "[[NINGUNA]] when no titles need showing.";

const TAG = /\[\[\s*(TMDB_BUSCAR|TMDB_DESCUBRIR|TMDB_TENDENCIAS|NINGUNA)\s*:?\s*([^\]]*)\]\]/i;
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
const kindOf = (v, all = false) => (/serie|tv|show/.test(v) ? "tv" : all && /todo|all|ambos/.test(v) ? "all" : "movie");

/** The planner's answer as a search, or null (none asked, or nothing readable). */
export function parseTool(text) {
  const m = TAG.exec(String(text || ""));
  if (!m) return null;
  const name = m[1].toUpperCase();
  const body = m[2].trim();
  const o = Object.fromEntries(body.split(";").map((p) => p.split("=").map(norm)).filter((p) => p.length === 2 && p[0] && p[1]));
  if (name === "TMDB_BUSCAR") {
    const queries = body.split("|").map((q) => q.trim().slice(0, 100)).filter(Boolean).slice(0, 6);
    return queries.length ? { tool: "buscar", queries } : null;
  }
  if (name === "TMDB_DESCUBRIR") {
    const year = +((/\b(18|19|20)\d\d\b/.exec(o.anio || o.year || "") || [])[0] || 0);
    return { tool: "descubrir", kind: kindOf(o.tipo || o.type || ""), genre: o.genero || o.genre || "", ...(year ? { year } : {}), order: /mejor|best|top|valor/.test(o.orden || o.order || "") ? "best" : "popular" };
  }
  if (name === "TMDB_TENDENCIAS") return { tool: "tendencias", kind: kindOf(o.tipo || o.type || "", true), period: /dia|day|hoy/.test(o.periodo || o.period || "") ? "day" : "week" };
  return null;
}

// The same three searches as real tools, for Kilo (Kino's kino.ai with tool calls).
export const TMDB_TOOLS = [
  { name: "buscar_tmdb", description: "Busca películas o series concretas por su título (las que se nombran o de las que se habla).",
    parameters: { type: "object", properties: { titulos: { type: "array", items: { type: "string" }, maxItems: 6 } }, required: ["titulos"] } },
  { name: "descubrir", description: "Recomendaciones por género, año o calidad.",
    parameters: { type: "object", properties: { tipo: { type: "string", enum: ["pelicula", "serie"] }, genero: { type: "string" }, anio: { type: "integer" }, orden: { type: "string", enum: ["popular", "mejor"] } } } },
  { name: "tendencias", description: "Lo que está de moda, los estrenos o lo más visto ahora.",
    parameters: { type: "object", properties: { tipo: { type: "string", enum: ["pelicula", "serie", "todo"] }, periodo: { type: "string", enum: ["dia", "semana"] } } } },
];
const KILO_SYSTEM_ES = "Eres el buscador de ClaudIA dentro de la app Kino. Si hace falta mostrar fichas de películas o series para responder el último mensaje, llama a UNA herramienta; si no, responde solo «ninguna».";
const KILO_SYSTEM_EN = "You are ClaudIA's search step inside the Kino app. If showing movie or series cards helps answer the last message, call ONE tool; otherwise reply only \"none\".";

/** A tool call of Kilo (untrusted JSON) as the same search parseTool gives, or null. */
export function toolFromCall(call) {
  if (!call || typeof call.name !== "string") return null;
  let a = {};
  try { a = JSON.parse(call.arguments || "{}") || {}; } catch (e) { return null; }
  const str = (v) => (typeof v === "string" ? v : "");
  if (call.name === "buscar_tmdb") {
    const queries = (Array.isArray(a.titulos) ? a.titulos : [a.titulos]).filter((q) => typeof q === "string" && q.trim()).map((q) => q.trim().slice(0, 100)).slice(0, 6);
    return queries.length ? { tool: "buscar", queries } : null;
  }
  if (call.name === "descubrir") {
    const year = Number.isInteger(a.anio) && a.anio >= 1870 && a.anio <= 2100 ? a.anio : 0;
    return { tool: "descubrir", kind: kindOf(norm(str(a.tipo))), genre: norm(str(a.genero)), ...(year ? { year } : {}), order: norm(str(a.orden)) === "mejor" ? "best" : "popular" };
  }
  if (call.name === "tendencias") return { tool: "tendencias", kind: kindOf(norm(str(a.tipo)), true), period: norm(str(a.periodo)) === "dia" ? "day" : "week" };
  return null;
}

/**
 * Which search fits the last message. Kilo first (auxiliary, fast, real tool calls; `engine` "begamob" skips it); when Kilo is not
 * ready, too slow or failing, begamob's text tags. null when no search is needed (or every way failed).
 */
export async function planTool(secret, text, history = [], engine = "auto") {
  if (kiloAllowed(engine)) {
    const messages = [...history.slice(-6).map((h) => ({ role: h.role === "user" ? "user" : "assistant", content: String(h.text || "").slice(0, 2000) })), { role: "user", content: String(text).slice(0, 2000) }];
    const r = await kiloAsk({ system: isEs() ? KILO_SYSTEM_ES : KILO_SYSTEM_EN, messages, tools: TMDB_TOOLS, toolChoice: "auto", maxChars: 200 });
    if (r) return r.toolCalls && r.toolCalls.length ? toolFromCall(r.toolCalls[0]) : null;
    if (engine === "kilo") return null;
  }
  try { return parseTool(await chat(secret, text, PLANNER_MODEL, history.slice(-6), { system: isEs() ? PLANNER_ES : PLANNER_EN, temperature: 0 })); } catch (e) { return null; }
}

// TMDB's genre id for a name in either language ("acción", "action", "ciencia ficción"...), through Kino's cached list.
async function genreId(kind, name, language) {
  if (!name) return null;
  const want = norm(name);
  const list = ((await kino.tmdb(`/genre/${kind}/list`, { language })) || {}).genres || [];
  const g = list.find((x) => norm(x.name) === want) || list.find((x) => norm(x.name).includes(want) || want.includes(norm(x.name)));
  return g ? g.id : null;
}

/**
 * Runs one search on TMDB and answers its cards (at most MAX_TOOL_CARDS); never throws. `labels` asks the person's plugins where
 * to watch each one (off for the door: a call between plugins has 10 s, and that ask alone may take them).
 */
export async function toolCards(t, { labels = true } = {}) {
  if (!t || typeof kino.tmdb !== "function") return [];
  const language = isEs() ? "es-ES" : "en-US";
  try {
    let cards = [];
    if (t.tool === "buscar") {
      const one = async (q) => { try { return await kino.tmdb("/search/multi", { query: q, language, include_adult: false, page: 1 }); } catch (e) { return null; } };
      const answers = await Promise.all(t.queries.map((q) => within(one(q), 8000)));
      // One title: its best few matches; several: the best match of each.
      cards = t.queries.length === 1 ? screenable(answers[0]).slice(0, 4).map((r) => toCard(r)) : answers.map((a, i) => a && cardFrom(a, { q: t.queries[i] }));
    } else if (t.tool === "descubrir") {
      const g = await genreId(t.kind, t.genre, language);
      const params = { language, include_adult: false, page: 1, sort_by: t.order === "best" ? "vote_average.desc" : "popularity.desc", "vote_count.gte": t.order === "best" ? 300 : 50,
        ...(g ? { with_genres: g } : {}), ...(t.year ? { [t.kind === "tv" ? "first_air_date_year" : "primary_release_year"]: t.year } : {}) };
      cards = screenable(await kino.tmdb(`/discover/${t.kind}`, params), t.kind).map((r) => toCard(r));
    } else if (t.tool === "tendencias") {
      cards = screenable(await kino.tmdb(`/trending/${t.kind}/${t.period}`, { language })).map((r) => toCard(r));
    }
    const seen = new Set();
    const top = cards.filter((c) => c && !seen.has(c.tmdb) && seen.add(c.tmdb)).slice(0, MAX_TOOL_CARDS);
    return labels ? labelled(top) : top;
  } catch (e) { return []; }
}
