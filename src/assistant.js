// Assistant tab: curated prompt templates. Tapping one fires asPick with arg "<categoryId>:<index>".
import { isImmersive, topSpace, bottomSpace, pic } from "./ui.js";
const P = (title, titleEn, text, textEn) => ({ title, titleEn, text, textEn });

export const CATEGORIES = [
  { id: "watch", label: "Qué ver", labelEn: "What to watch", icon: "cat-watch", prompts: [
    P("Qué ver esta noche", "What to watch tonight", "Recomiéndame 5 películas para ver esta noche. Antes pregúntame qué género me apetece y con quién la voy a ver.", "Recommend 5 movies for tonight. First ask me what genre I feel like and who I'm watching with."),
    P("Algo parecido a…", "Something like…", "Recomiéndame 5 películas o series parecidas a [título] y dime en qué se parecen.", "Recommend 5 movies or series similar to [title] and tell me how they are alike."),
    P("Series para maratón", "Series to binge", "Recomiéndame 5 series cortas (máximo 2 temporadas) ideales para ver en un fin de semana.", "Recommend 5 short series (2 seasons at most) perfect for a weekend."),
    P("Joyas escondidas", "Hidden gems", "Recomiéndame 5 películas poco conocidas pero muy bien valoradas de [género].", "Recommend 5 little-known but highly rated [genre] movies."),
  ] },
  { id: "movies", label: "Películas", labelEn: "Movies", icon: "cat-movies", prompts: [
    P("Explícame el final", "Explain the ending", "Explícame el final de la película [título]. Avísame antes de dar spoilers.", "Explain the ending of the movie [title]. Warn me before any spoilers."),
    P("¿Vale la pena?", "Is it worth it?", "¿Vale la pena ver [título]? Dame una opinión sin spoilers: de qué trata, para quién es y qué tal está.", "Is [title] worth watching? Give me a spoiler-free opinion: what it is about, who it is for and how good it is."),
    P("Datos curiosos", "Fun facts", "Cuéntame 7 datos curiosos del rodaje de [título].", "Tell me 7 fun facts about the making of [title]."),
    P("La saga en orden", "The saga in order", "¿En qué orden debo ver la saga [saga]? Dame la lista y una línea de cada película, sin spoilers.", "In what order should I watch the [saga] saga? Give me the list and one line per movie, no spoilers."),
  ] },
  { id: "series", label: "Series", labelEn: "Series", icon: "cat-series", prompts: [
    P("Resumen sin spoilers", "Spoiler-free recap", "Hazme un resumen de la temporada [número] de [serie] para retomarla, sin adelantar nada de lo que viene después.", "Give me a recap of season [number] of [series] so I can pick it up again, without revealing anything that comes after."),
    P("¿Por dónde empiezo?", "Where do I start?", "Quiero empezar [serie]. ¿Qué debo saber antes y vale la pena desde el principio?", "I want to start [series]. What should I know first, and is it worth it from the beginning?"),
    P("Episodios imprescindibles", "Must-watch episodes", "¿Cuáles son los 5 mejores episodios de [serie] y por qué?", "What are the 5 best episodes of [series] and why?"),
  ] },
  { id: "anime", label: "Anime", labelEn: "Anime", icon: "cat-anime", prompts: [
    P("Para empezar", "To get started", "Soy nuevo en el anime. Recomiéndame 5 animes para empezar, de géneros distintos.", "I'm new to anime. Recommend 5 animes to start with, from different genres."),
    P("Orden para verlo", "Watch order", "¿En qué orden debo ver [anime], incluyendo películas y OVAs?", "In what order should I watch [anime], including movies and OVAs?"),
    P("Rellenos que puedo saltar", "Skippable fillers", "¿Qué episodios de relleno de [anime] puedo saltarme?", "Which filler episodes of [anime] can I skip?"),
  ] },
  { id: "trivia", label: "Trivia y juegos", labelEn: "Trivia & games", icon: "cat-trivia", prompts: [
    P("Quiz de cine", "Movie quiz", "Hazme un quiz de 10 preguntas de cine con opciones, una por una, y al final dime mi puntaje.", "Give me a 10-question movie quiz with options, one at a time, and tell me my score at the end."),
    P("Adivina la película", "Guess the movie", "Juguemos: descríbeme una película famosa solo con emojis y yo adivino. Dame una pista si fallo.", "Let's play: describe a famous movie to me using only emojis and I'll guess. Give me a hint if I miss."),
    P("Frases célebres", "Famous quotes", "Dime una frase célebre del cine y yo adivino de qué película es. Llevemos la cuenta.", "Tell me a famous movie quote and I'll guess the movie. Let's keep score."),
  ] },
  { id: "night", label: "Noche de pelis", labelEn: "Movie night", icon: "cat-night", prompts: [
    P("Plan con amigos", "Plan with friends", "Organiza una noche de películas para [número] amigos a los que nos gusta [género]: 2 películas, snacks y un juego.", "Plan a movie night for [number] friends who like [genre]: 2 movies, snacks and a game."),
    P("Cita en casa", "Date night in", "Recomiéndame 3 películas para una cita en casa, con algo de romance pero no empalagosas.", "Recommend 3 movies for a date night in, with some romance but not too sappy."),
    P("En familia", "Family time", "Recomiéndame 5 películas para ver en familia con niños de [edad] años.", "Recommend 5 movies to watch as a family with kids aged [age]."),
  ] },
  { id: "writing", label: "Escritura", labelEn: "Writing", icon: "cat-writing", prompts: [
    P("Mejorar un texto", "Improve my text", "Mejora la redacción, claridad y ortografía de este texto sin cambiar su sentido:\n\n[pega el texto aquí]", "Improve the wording, clarity and spelling of this text without changing its meaning:\n\n[paste the text here]"),
    P("Resumir", "Summarize", "Resume el siguiente texto en 5 puntos clave:\n\n[pega el texto aquí]", "Summarize the following text in 5 key points:\n\n[paste the text here]"),
  ] },
  { id: "life", label: "Vida diaria", labelEn: "Daily life", icon: "cat-life", prompts: [
    P("Receta con lo que tengo", "Recipe from what I have", "Sugiere una receta sencilla con estos ingredientes: [ingredientes]. Incluye pasos y tiempo.", "Suggest a simple recipe using these ingredients: [ingredients]. Include steps and time."),
    P("Itinerario de viaje", "Travel itinerary", "Arma un itinerario de [N] días para visitar [ciudad], con presupuesto medio y consejos locales.", "Build a [N]-day itinerary to visit [city], mid-range budget, with local tips."),
  ] },
];
/** The six movie categories shown as chips on the Home. */
export const HOME_CATS = CATEGORIES.slice(0, 6);

const twin = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });

/** Resolves an `asPick` arg ("social:0") to the template's starting text, or null. */
export function pickPrompt(arg) {
  const m = /^([a-z]+):(\d+)$/.exec(String(arg ?? ""));
  const p = m && CATEGORIES.find((c) => c.id === m[1])?.prompts[+m[2]];
  return p ? { text: p.text, textEn: p.textEn } : null;
}

const catById = (id) => CATEGORIES.find((c) => c.id === id);

const card = (c, i, p) => ({ type: "Card", key: `pick-${c.id}-${i}`, variant: "filled", radius: "large", padding: 12, onTap: { event: "asPick", arg: `${c.id}:${i}` }, children: [
  { type: "Column", key: `pick-c-${c.id}-${i}`, gap: 8, children: [
    pic(`ic-${c.id}-${i}`, c.icon, 40, { alignSelf: "start" }),
    { type: "Text", key: `pt-${c.id}-${i}`, style: "p", bold: true, maxLines: 3, ...twin(p.title, p.titleEn) },
  ] },
] });
const grid = (c, n) => ({ type: "GridView", key: "grid-" + c.id, columns: 2, gap: 8, padding: { x: 12 }, children: c.prompts.slice(0, n).map((p, i) => card(c, i, p)) });

/** One category's templates (the Home chips open it as a route). */
export function catView(id, ctx = {}) {
  const c = catById(id) || CATEGORIES[0];
  return { body: { type: "Column", key: "cat-col", children: [
    ...(isImmersive(ctx) ? [topSpace(ctx, "cat-top")] : []),
    { type: "Row", key: "cat-head", crossAxisAlignment: "center", gap: 8, padding: { x: 12, y: 4 }, children: [
      { type: "IconButton", key: "back", icon: "arrow_back", labelText: "Atrás", labelTextEn: "Back", onPressed: { event: "back" } },
      { type: "Text", key: "cat-title", style: "h5", bold: true, weight: 1, ...twin(c.label, c.labelEn) },
      ...(isImmersive(ctx) ? [{ type: "SizedBox", key: "cat-close", w: 48 }] : []),
    ] },
    { type: "SingleChildScrollView", key: "cat-scroll", weight: 1, children: [grid(c, 99)] },
    ...bottomSpace(ctx, "cat-bottom"),
  ] } };
}

export function assistantView(state, ctx = {}) {
  const f = catById(state && state.filter) ? state.filter : "all";
  const children = isImmersive(ctx) ? [topSpace(ctx, "as-top")] : [];
  const chip = (id, es, en) => ({ type: f === id ? "ElevatedButton" : "Button", ...(f === id ? {} : { variant: "secondary" }), key: "flt-" + id, labelText: es, labelTextEn: en, onPressed: { event: "asFilter", arg: id } });
  children.push({ type: "SingleChildScrollView", key: "flt-scroll", direction: "horizontal", padding: { x: 12, y: 4 }, children: [{ type: "Row", key: "flt-row", gap: 8, children: [chip("all", "Todo", "All"), ...CATEGORIES.map((c) => chip(c.id, c.label, c.labelEn))] }] });
  for (const c of CATEGORIES.filter((x) => f === "all" || x.id === f)) {
    children.push({ type: "Row", key: "head-" + c.id, crossAxisAlignment: "center", padding: { x: 16, y: 4 }, children: [
      { type: "Text", key: "cat-" + c.id, style: "h5", bold: true, weight: 1, ...twin(c.label, c.labelEn) },
      ...(f === "all" ? [{ type: "IconButton", key: "more-" + c.id, icon: "arrow_forward", labelText: "Ver " + c.label, labelTextEn: "See " + c.labelEn, onPressed: { event: "asFilter", arg: c.id } }] : []),
    ] });
    children.push(grid(c, f === "all" ? 2 : 99));
  }
  return { type: "Scaffold", key: "assistant", body: { type: "SingleChildScrollView", key: "assistant-scroll", children } };
}
