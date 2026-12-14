// Door `ai` of Kino's plugin protocol: other plugins use ClaudIA as their AI. No vault here (only in the person's calls): the
// cached secret is used. Kino hands the consumer only generic codes (provider_failed...); the messages below stay in the log.
// Kino cuts every call between plugins at 10 s, so the searches here use the fast model and skip the plugin labels.
import { chat, chatRequest, STREAM_URL, MODELS, MODEL_LABELS } from "./api.js";
import { getCachedSecret } from "./vault.js";
import { planTool, toolCards, parseTool, TMDB_TOOLS, toolFromCall } from "./tools.js";
import { kiloReady, kiloAsk } from "./kilo.js";
import { cardFrom, within } from "./cards.js";
import { isEs } from "./strings.js";

const fail = (code, msg) => Object.assign(new Error(msg), { code });
const bad = (msg) => fail("bad_input", msg);
const FAST = "GPT-4o mini";

// What each model is good for (the door's `models` call). `stream`: live replies (ClaudIA's own chat and the door's askStream).
const KILO = "Kilo";
const ENGINES = ["auto", "begamob", "kilo"];
const MODEL_INFO = {
  "Gemini 2.0": { stream: false, speed: "rápido", note: "Bueno para conversar y resumir." },
  "GPT-4o": { stream: true, speed: "medio", note: "El más capaz: sigue mejor las instrucciones y los formatos." },
  "GPT-4o mini": { stream: true, speed: "rápido", note: "Liviano: respuestas cortas, clasificar, extraer datos." },
  "DeepSeek AI": { stream: false, speed: "lento", note: "Razona bien, pero puede pasarse de los 10 s de una llamada entre plugins." },
};
const KILO_INFO = { name: KILO, id: "kilo", default: false, stream: false, speed: "rápido", engine: "kilo", note: "Modelos gratis de Kino con herramientas (auxiliar): la llamada agent y el respaldo automático. Solo en un Kino con kino.ai.tools." };

export function proto_ai_models() {
  const own = MODEL_LABELS.map((name, i) => ({ name, id: MODELS[name], default: i === 0, engine: "begamob", ...MODEL_INFO[name] }));
  return { models: kiloReady() ? [...own, KILO_INFO] : own, default: MODEL_LABELS[0] };
}

const modelOf = (m) => {
  const label = m === undefined || m === null ? MODEL_LABELS[0] : m;
  if (!MODEL_LABELS.includes(label) && label !== KILO) throw bad("Modelo no disponible. Usa: " + MODEL_LABELS.join(", ") + ", " + KILO + " (o pide la llamada models)");
  return label;
};
const engineOf = (e, label) => {
  if (e != null && !ENGINES.includes(e)) throw bad("engine es auto, begamob o kilo");
  return label === KILO ? "kilo" : e || "auto";
};
const inRange = (v, min, max) => v === undefined || v === null || (typeof v === "number" && v >= min && v <= max);
const history = (h) => (h || []).slice(-20).map((x) => ({ role: x.role, text: x.text }));

// The common options of ask and askJson, checked: Kino already checked the types, ClaudIA checks the ranges.
function options(arg) {
  const { temperature, topP, maxTokens, language } = arg;
  if (!inRange(temperature, 0, 2)) throw bad("temperature debe estar entre 0 y 2");
  if (!inRange(topP, 0, 1)) throw bad("topP debe estar entre 0 y 1");
  if (!inRange(maxTokens, 16, 2000) || (maxTokens != null && !Number.isInteger(maxTokens))) throw bad("maxTokens debe ser un entero entre 16 y 2000");
  if (language != null && !/^[a-z]{2}$/i.test(language)) throw bad("language es un código de dos letras, como es o en");
  const lang = language ? `Responde en el idioma con código ${language.toLowerCase()}.` : "";
  const plain = arg.plain ? "Escribe texto plano, sin markdown." : "";
  const system = [arg.system, lang, plain].filter(Boolean).join("\n") || undefined;
  return { system, temperature: temperature ?? undefined, topP: topP ?? undefined, maxTokens: maxTokens ?? undefined };
}

const secret = async () => (await getCachedSecret()).jwtSecret; // its own error says "Abre ClaudIA una vez"

// Kilo for the door: one ask within the call's 10 s (8 s here), or null.
async function viaKilo(prompt, hist, opts) {
  const messages = [...hist.map((h) => ({ role: h.role === "user" ? "user" : "assistant", content: String(h.text || "").slice(0, 2000) })), { role: "user", content: String(prompt).slice(0, 8000) }];
  const r = await kiloAsk({ ...(opts.system ? { system: opts.system.slice(0, 2000) } : {}), messages, ...(opts.json ? { json: true } : {}), maxChars: Math.min(4096, (opts.maxTokens || 1000) * 4) }, 8000);
  return r && r.text ? { text: r.text, model: KILO } : null;
}

/** One answer by `engine`: begamob (Kilo backs it up on "auto"), or Kilo first on "kilo" (begamob backs it up). */
async function call(prompt, label, hist, opts, engine = "auto") {
  if (engine === "kilo") { const k = await viaKilo(prompt, hist, opts); if (k) return k; if (label === KILO) throw fail("unavailable", "Kilo no respondió a tiempo."); }
  const key = await secret();
  const model = label === KILO ? MODEL_LABELS[0] : label;
  try { return { text: await chat(key, prompt, MODELS[model], hist, opts), model }; }
  catch (e) { const k = engine === "auto" ? await viaKilo(prompt, hist, opts) : null; if (k) return k; throw fail("unavailable", "ClaudIA no pudo responder ahora."); }
}

/** `ask`: one answer, with the model and the options the consumer picked. */
export async function proto_ai_ask(arg) {
  const label = modelOf(arg.model);
  const opts = options(arg);
  return call(arg.prompt, label, history(arg.history), { ...opts, json: arg.json === true }, engineOf(arg.engine, label));
}

/**
 * `askStream` (`"out": "stream"`, Kino 0.9.99): the consumer's screen asks for it with `stream: { door }` and Kino runs this SSE
 * request itself, painting the text live; the request (with ClaudIA's key) never reaches the consumer. Only the models whose
 * chatStream works (GPT-4o, GPT-4o mini; GPT-4o mini when none is given).
 */
export async function proto_ai_askStream(arg) {
  const label = arg.model == null ? FAST : modelOf(arg.model);
  if (!MODEL_INFO[label] || !MODEL_INFO[label].stream) throw bad("askStream solo con GPT-4o o GPT-4o mini");
  const { headers, body } = chatRequest(await secret(), arg.prompt, MODELS[label], history(arg.history), options(arg));
  return { request: { url: STREAM_URL, method: "POST", headers, body }, format: "sse", pick: "data.content" };
}

const jsonText = (t) => { const s = String(t).trim().replace(/^```(?:json)?\s*|\s*```$/g, ""); JSON.parse(s); return s; };

/** `askJson`: a JSON answer (as text, already checked to parse), shaped by `schema` when given; one retry if it does not parse. */
export async function proto_ai_askJson(arg) {
  const label = modelOf(arg.model ?? FAST);
  const opts = options(arg);
  const shape = arg.schema ? `Responde SOLO con un objeto JSON válido con esta forma: ${arg.schema}` : "Responde SOLO con un objeto JSON válido.";
  const sys = [opts.system, shape].filter(Boolean).join("\n");
  for (let i = 0; i < 2; i++) {
    const r = await call(arg.prompt, label, history(arg.history), { ...opts, system: sys, json: true }, engineOf(arg.engine, label));
    try { return { json: jsonText(r.text), model: r.model }; } catch (e) { /* once more */ }
  }
  throw fail("unavailable", "El modelo no devolvió un JSON válido.");
}

const count = (n, def) => {
  if (!inRange(n, 1, 20) || (n != null && !Number.isInteger(n))) throw bad("count debe ser un entero entre 1 y 20");
  return n ?? def;
};
const title = (c, reason) => ({ tmdb: c.tmdb, kind: c.kind, title: c.title, ...(c.year ? { year: c.year } : {}), ...(c.poster ? { poster: c.poster } : {}),
  ...(c.rating ? { rating: c.rating } : {}), ...(c.overview ? { overview: c.overview } : {}), ...(reason ? { reason: String(reason).slice(0, 160) } : {}) });

/** `discover`: a request in words ("comedias de los 90 para ver en familia", "lo más visto esta semana") as real TMDB titles. */
export async function proto_ai_discover(arg) {
  const n = count(arg.count, 8);
  const query = String(arg.query || "").trim();
  if (!query) throw bad("query no puede estar vacío");
  const tool = (await planTool(await secret(), query, [], engineOf(arg.engine))) || parseTool(`[[TMDB_BUSCAR: ${query.slice(0, 100)}]]`);
  const items = (await toolCards(tool, { labels: false })).slice(0, n).map((c) => title(c));
  return { items, search: tool.tool };
}

/** `recommend`: titles like the ones the person watched (and `query`, if given), each with its TMDB card and a short reason. */
export async function proto_ai_recommend(arg) {
  const n = count(arg.count, 6);
  const seen = (arg.watched || []).slice(0, 30).map((w) => `${w.title}${w.year ? ` (${w.year})` : ""}`).join("; ");
  if (!seen && !arg.query) throw bad("pasa watched (lo que vio) o query");
  const kind = arg.kind === "series" ? "series" : arg.kind === "movie" ? "películas" : "películas o series";
  const prompt = `${seen ? `La persona vio: ${seen}.` : ""} ${arg.query ? `Pide: ${arg.query}.` : ""} Recomienda ${n} ${kind} que no estén en esa lista.`;
  const schema = '{"items":[{"title":"título conocido","year":2020,"kind":"movie o series","reason":"por qué, en una frase corta"}]}';
  const { json } = await proto_ai_askJson({ prompt, schema, ...(arg.engine ? { engine: arg.engine } : {}), system: isEs() ? "Eres experta en cine y series. Las razones van en español." : "You are a movie and series expert. Reasons in English." });
  const picks = ((JSON.parse(json) || {}).items || []).slice(0, n);
  const language = isEs() ? "es-ES" : "en-US";
  const one = async (p) => {
    try {
      const t = { q: String(p.title || "").slice(0, 100), ...(p.year ? { year: +p.year } : {}), ...(p.kind ? { kind: p.kind === "series" ? "tv" : "movie" } : {}) };
      const c = t.q && cardFrom(await kino.tmdb("/search/multi", { query: t.q, language, include_adult: false, page: 1 }), t);
      return c ? title(c, p.reason) : null;
    } catch (e) { return null; }
  };
  const found = await Promise.all(picks.map((p) => within(one(p), 4000)));
  const ids = new Set();
  return { items: found.filter((c) => c && !ids.has(c.tmdb) && ids.add(c.tmdb)) };
}

const TMDB_NAMES = new Set(TMDB_TOOLS.map((t) => t.name));
const ROLES = ["user", "assistant", "tool"];

/**
 * `agent`: tool calling as a service, on Kilo. The consumer passes its own `tools` (parameters as JSON Schema text) and/or
 * `builtin: ["tmdb"]` (ClaudIA's TMDB searches, which ClaudIA runs itself, up to 3 rounds). Answers the model's text and the
 * consumer's tool calls to run (send their results back in `messages` with role "tool"), plus the TMDB `cards` found.
 */
export async function proto_ai_agent(arg) {
  if (!kiloReady()) throw fail("unavailable", "agent necesita Kilo (kino.ai con herramientas) en este Kino, y que no esté en pausa.");
  const own = (arg.tools || []).slice(0, 12).map((t) => {
    let p = null;
    try { p = JSON.parse(t.parameters); } catch (e) { p = null; }
    if (!p || typeof p !== "object" || Array.isArray(p)) throw bad(`parameters de ${t.name} debe ser un JSON Schema (objeto) en texto`);
    return { name: t.name, ...(t.description ? { description: t.description } : {}), parameters: p };
  });
  const useTmdb = (arg.builtin || []).includes("tmdb");
  const tools = [...own, ...(useTmdb ? TMDB_TOOLS.filter((t) => !own.some((o) => o.name === t.name)) : [])];
  if (!tools.length) throw bad('pasa tools o builtin: ["tmdb"]');
  const given = arg.messages || [];
  if (!given.length && !arg.prompt) throw bad("pasa prompt o messages");
  if (given.some((m) => !ROLES.includes(m.role))) throw bad("role es user, assistant o tool");
  let messages = given.length ? given.slice(-40).map((m) => ({ role: m.role, content: m.content, ...(m.toolCallId ? { toolCallId: m.toolCallId } : {}), ...(m.toolCalls ? { toolCalls: m.toolCalls } : {}) }))
    : [{ role: "user", content: String(arg.prompt).slice(0, 8000) }];
  const deadline = Date.now() + 8000;
  let cards = [];
  let model = KILO;
  for (let round = 0; round < 3; round++) {
    const left = deadline - Date.now();
    if (left < 1000) break;
    const r = await kiloAsk({ ...(arg.system ? { system: arg.system.slice(0, 2000) } : {}), messages, tools, toolChoice: arg.toolChoice === "none" || arg.toolChoice === "required" ? arg.toolChoice : "auto", maxChars: 4000 }, left);
    if (!r) throw fail("unavailable", "Kilo no respondió a tiempo.");
    model = r.model || KILO;
    const calls = r.toolCalls || [];
    const mine = useTmdb ? calls.filter((c) => TMDB_NAMES.has(c.name) && !own.some((o) => o.name === c.name)) : [];
    const theirs = calls.filter((c) => !mine.includes(c));
    if (theirs.length || !mine.length) return { text: r.text || "", toolCalls: theirs, model, cards };
    messages = [...messages, { role: "assistant", content: r.text || "", toolCalls: mine }];
    for (const c of mine) {
      const found = (await toolCards(toolFromCall(c), { labels: false })).map((x) => title(x));
      cards = cards.concat(found.filter((f) => !cards.some((k) => k.tmdb === f.tmdb)));
      messages.push({ role: "tool", toolCallId: c.id, content: JSON.stringify(found.map((f) => ({ tmdb: f.tmdb, kind: f.kind, title: f.title, year: f.year, rating: f.rating }))).slice(0, 6000) });
    }
  }
  return { text: "", toolCalls: [], model, cards };
}
