// Puerta `ai` del protocolo entre plugins: otros plugins le preguntan a ClaudIA. No hay vault aquí (solo en llamadas de la persona):
// se usa el secreto cacheado. Kino solo pasa al consumidor "provider_failed" genérico; los textos de abajo quedan en el log.
import { chat, MODELS, MODEL_LABELS } from "./api.js";
import { getCachedSecret } from "./vault.js";

const bad = (msg) => Object.assign(new Error(msg), { code: "bad_input" });

export async function proto_ai_ask(arg) {
  const label = arg.model === undefined || arg.model === null ? MODEL_LABELS[0] : arg.model;
  if (!MODEL_LABELS.includes(label)) throw bad("Modelo no disponible. Usa: " + MODEL_LABELS.join(", "));
  const history = (arg.history || []).slice(-20).map((h) => ({ role: h.role, text: h.text }));
  const { temperature, topP, json } = arg;
  const num = (v, max) => v === undefined || v === null || (typeof v === "number" && v >= 0 && v <= max);
  if (!num(temperature, 2)) throw bad("temperature debe estar entre 0 y 2");
  if (!num(topP, 1)) throw bad("topP debe estar entre 0 y 1");
  const { jwtSecret } = await getCachedSecret();
  let text;
  try { text = await chat(jwtSecret, arg.prompt, MODELS[label], history, {
    system: arg.system, temperature: temperature ?? undefined, topP: topP ?? undefined, json: json === true,
  }); }
  catch (e) { throw Object.assign(new Error("ClaudIA no pudo responder ahora."), { code: "unavailable" }); }
  return { text, model: label };
}
