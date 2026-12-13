export const MODELS = { "Gemini 2.0": "gemini-2.0-flash", "GPT-4o": "gpt-4o", "GPT-4o mini": "gpt-4o-mini", "DeepSeek AI": "deepseek" };
export const MODEL_LABELS = Object.keys(MODELS);

const BASE = "https://chatapi.begamob.com";
const BUNDLE = "com.chatbot.ai.aichat.openaibot.chat";
const VERSION = "35.0.2";

const toUrl = (b64) => b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
// base64 de un texto utf8 para base64url: kino.crypto.convert es lo que existe en el runtime (apiV13+);
// btoa no existe en el QuickJS de Kino, solo sirve de último recurso en los tests de node.
const strUrl = (s) => toUrl(
  kino.crypto.convert ? kino.crypto.convert(s, "utf8", "base64")
  : kino.crypto.base64Encode ? kino.crypto.base64Encode(s)
  : btoa(unescape(encodeURIComponent(s)))
);

export function signJwt(secret, payload) {
  const input = strUrl('{"alg":"HS256","typ":"JWT"}') + "." + strUrl(JSON.stringify(payload));
  return input + "." + toUrl(kino.crypto.hmac("sha256", secret, input, { outputEncoding: "base64" }));
}

export function mintJwt(secret, nowMs = Date.now()) {
  return signJwt(secret, { iat: nowMs, exp: Math.floor(nowMs / 1000) + 900, bundleId: BUNDLE, os: "Android", versionApp: VERSION });
}

export function identity() {
  let id = null;
  try { id = JSON.parse(kino.storage.get("identity") || "null"); } catch (e) { id = null; }
  if (!id || !id.userId || !id.deviceId) {
    id = { userId: kino.crypto.uuid(), deviceId: kino.crypto.uuid().replace(/-/g, "").slice(0, 16) };
    kino.storage.set("identity", JSON.stringify(id));
  }
  return id;
}

const fail = (code, msg) => (typeof kino.error === "function" ? kino.error(code, msg) : Object.assign(new Error(msg), { code }));

function headers(secret) {
  const { userId, deviceId } = identity();
  return {
    "user-header": `bundleId:${BUNDLE}/versionApp:${VERSION}/OS:Android/osVersion:31/userId:${userId}/deviceId:${deviceId}`,
    authorization: "Bearer " + mintJwt(secret),
    "content-type": "application/json; charset=UTF-8",
  };
}

const msg = (role, text) => ({ content: [{ text, type: "text" }], role });

async function post(secret, path, { headers, body }) {
  let res;
  try {
    res = await kino.fetch(BASE + path, { method: "POST", headers, body });
  } catch (e) {
    throw fail("network", String((e && e.message) || e));
  }
  if (!res || !res.ok) throw fail(res && (res.status === 401 || res.status === 403) ? "unauthorized" : res && res.status === 400 ? "bad_request" : "http_error", "begamob HTTP " + (res && res.status));
  let json;
  try { json = await res.json(); } catch (e) { json = null; }
  if (!json) throw fail("bad_response", "begamob sin JSON");
  return json;
}

// history: [{role:"user"|"bot"|"assistant"|"system", text}]; bot replies go back as "system".
// opts opcional: { system, temperature, topP, json }; solo se manda lo definido.
export const STREAM_URL = BASE + "/api/v2/chatStream";
// Headers + JSON body shared by chatCustom and chatStream.
export function chatRequest(secret, prompt, model, history = [], opts = {}) {
  const messages = history.map((h) => msg(h.role === "user" ? "user" : "system", h.text));
  if (opts.system) messages.unshift(msg("system", opts.system));
  messages.push(msg("user", prompt));
  const body = { max_tokens: opts.maxTokens || 1250, messages, model };
  if (opts.temperature !== undefined) body.temperature = opts.temperature;
  if (opts.topP !== undefined) body.top_p = opts.topP;
  if (opts.json) body.response_format = { type: "json_object" };
  return { headers: headers(secret), body: JSON.stringify(body) };
}

export async function chat(secret, prompt, model, history = [], opts = {}) {
  const json = await post(secret, "/api/v2/chatCustom", chatRequest(secret, prompt, model, history, opts));
  const text = json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
  if (typeof text !== "string" || !text) throw fail("bad_response", "respuesta sin contenido");
  return text;
}

// The service answers in the language of a leading system message (it defaults to English without one).
export async function suggest(secret, answerText, model, lang = "es") {
  const ask = lang === "en" ? "Write the suggested questions in English." : "Escribe las preguntas sugeridas en español.";
  const json = await post(secret, "/api/v1/suggestChatQuestion", { headers: headers(secret), body: JSON.stringify({ messages: [msg("system", ask), msg("assistant", answerText)], model }) });
  const list = json.data && json.data.data;
  return Array.isArray(list) ? list.filter((s) => typeof s === "string") : [];
}
