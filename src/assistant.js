// Assistant tab: curated prompt templates. Tapping one fires asPick with arg "<categoryId>:<index>".
import { isImmersive, topSpace } from "./ui.js";
const P = (title, titleEn, text, textEn) => ({ title, titleEn, text, textEn });

export const CATEGORIES = [
  { id: "social", label: "Social", labelEn: "Social", icon: "share", prompts: [
    P("Publicación para Instagram", "Instagram post", "Escribe una publicación atractiva para Instagram sobre: [tema]. Incluye un gancho inicial, un llamado a la acción y 5 hashtags relevantes.", "Write an engaging Instagram post about: [topic]. Include a hook, a call to action and 5 relevant hashtags."),
    P("Hilo para X/Twitter", "X/Twitter thread", "Crea un hilo de 6 tuits sobre [tema]: el primero debe captar la atención y el último cerrar con una conclusión.", "Create a 6-tweet thread about [topic]: the first must grab attention and the last must close with a takeaway."),
    P("Ideas de contenido", "Content ideas", "Dame 10 ideas de contenido para redes sociales sobre [nicho], con formato sugerido (video, carrusel o texto).", "Give me 10 social media content ideas for [niche], with a suggested format (video, carousel or text)."),
  ] },
  { id: "email", label: "Email", labelEn: "Email", icon: "send", prompts: [
    P("Correo profesional", "Professional email", "Redacta un correo profesional y cordial para [destinatario] sobre [asunto]. Tono claro y conciso.", "Draft a professional, courteous email to [recipient] about [subject]. Clear and concise tone."),
    P("Responder un correo", "Reply to an email", "Ayúdame a responder este correo de forma amable y directa:\n\n[pega el correo aquí]", "Help me reply to this email in a kind, direct way:\n\n[paste the email here]"),
    P("Seguimiento sin respuesta", "Follow-up", "Escribe un correo de seguimiento breve para alguien que no ha respondido a mi mensaje sobre [tema], sin sonar insistente.", "Write a short follow-up email to someone who has not replied to my message about [topic], without sounding pushy."),
  ] },
  { id: "business", label: "Negocios y Marketing", labelEn: "Business & Marketing", icon: "bolt", prompts: [
    P("Plan de marketing", "Marketing plan", "Crea un plan de marketing de 30 días para [producto/servicio] dirigido a [público], con canales, acciones semanales y métricas.", "Create a 30-day marketing plan for [product/service] aimed at [audience], with channels, weekly actions and metrics."),
    P("Descripción de producto", "Product description", "Escribe una descripción persuasiva para [producto], destacando beneficios, no solo características.", "Write a persuasive description for [product], highlighting benefits rather than just features."),
    P("Análisis FODA", "SWOT analysis", "Haz un análisis FODA (fortalezas, oportunidades, debilidades, amenazas) para [negocio o idea].", "Do a SWOT analysis (strengths, weaknesses, opportunities, threats) for [business or idea]."),
  ] },
  { id: "education", label: "Educación", labelEn: "Education", icon: "help", prompts: [
    P("Explícamelo fácil", "Explain it simply", "Explícame [concepto] como si tuviera 12 años, con un ejemplo cotidiano.", "Explain [concept] to me as if I were 12, with an everyday example."),
    P("Plan de estudio", "Study plan", "Diseña un plan de estudio de 4 semanas para aprender [materia], con objetivos semanales y ejercicios.", "Design a 4-week study plan to learn [subject], with weekly goals and exercises."),
    P("Preguntas de práctica", "Practice questions", "Genera 10 preguntas de práctica sobre [tema] con sus respuestas al final.", "Generate 10 practice questions about [topic] with the answers at the end."),
  ] },
  { id: "writing", label: "Escritura", labelEn: "Writing", icon: "edit", prompts: [
    P("Mejorar un texto", "Improve my text", "Mejora la redacción, claridad y ortografía de este texto sin cambiar su sentido:\n\n[pega el texto aquí]", "Improve the wording, clarity and spelling of this text without changing its meaning:\n\n[paste the text here]"),
    P("Resumir", "Summarize", "Resume el siguiente texto en 5 puntos clave:\n\n[pega el texto aquí]", "Summarize the following text in 5 key points:\n\n[paste the text here]"),
  ] },
  { id: "life", label: "Vida diaria", labelEn: "Daily life", icon: "mood", prompts: [
    P("Receta con lo que tengo", "Recipe from what I have", "Sugiere una receta sencilla con estos ingredientes: [ingredientes]. Incluye pasos y tiempo.", "Suggest a simple recipe using these ingredients: [ingredients]. Include steps and time."),
    P("Itinerario de viaje", "Travel itinerary", "Arma un itinerario de [N] días para visitar [ciudad], con presupuesto medio y consejos locales.", "Build a [N]-day itinerary to visit [city], mid-range budget, with local tips."),
  ] },
];

const twin = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });

/** Resolves an `asPick` arg ("social:0") to the template's starting text, or null. */
export function pickPrompt(arg) {
  const m = /^([a-z]+):(\d+)$/.exec(String(arg ?? ""));
  const p = m && CATEGORIES.find((c) => c.id === m[1])?.prompts[+m[2]];
  return p ? { text: p.text, textEn: p.textEn } : null;
}

export function assistantView(state, ctx = {}) {
  const children = isImmersive(ctx) ? [topSpace(ctx, "as-top")] : [];
  for (const c of CATEGORIES) {
    children.push({ type: "Text", key: "cat-" + c.id, style: "h5", bold: true, padding: { x: 16, y: 8 }, ...twin(c.label, c.labelEn) });
    children.push({ type: "GridView", key: "grid-" + c.id, columns: 2, gap: 8, padding: { x: 12 }, children: c.prompts.map((p, i) => (
      { type: "Card", key: `pick-${c.id}-${i}`, variant: "outlined", padding: 12, onTap: { event: "asPick", arg: `${c.id}:${i}` }, children: [
        { type: "Column", key: `pick-c-${c.id}-${i}`, gap: 4, children: [
          { type: "Icon", key: `ic-${c.id}-${i}`, name: c.icon, color: "primary" },
          { type: "Text", key: `pt-${c.id}-${i}`, style: "p", bold: true, maxLines: 2, ...twin(p.title, p.titleEn) },
          { type: "Text", key: `pp-${c.id}-${i}`, style: "caption", color: "muted", maxLines: 2, ...twin(p.text, p.textEn) },
        ] },
      ] })) });
  }
  return { type: "Scaffold", key: "assistant", body: { type: "SingleChildScrollView", key: "assistant-scroll", children } };
}
