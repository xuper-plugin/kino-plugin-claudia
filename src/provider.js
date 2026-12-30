// ClaudIA as Kino's AI (capability "aiProvider", apiVersion 44): Kinobot, "Para ti", the fun facts and other plugins' kino.ai are
// answered here. Kino sends the whole conversation, its own instructions included, and runs the request itself, so the text arrives
// live and this plugin's runtime stays free. No vault read by the person here: the cached key, as in the door.
import { chatRequest, STREAM_URL, MODELS } from "./api.js";
import { getCachedSecret } from "./vault.js";

// The only models whose chatStream works; the person's own choice first when it is one of them.
const LIVE = ["GPT-4o mini", "GPT-4o"];

export async function aiAnswer({ messages, tools, tried = [] }) {
  // The service drops tool calls: null leaves that ask to Kino's own AI.
  if (tools && tools.length) return null;
  const chosen = kino.storage.get("model");
  const label = [...LIVE].sort((a, b) => (b === chosen) - (a === chosen))[tried.length];
  if (!label) throw Object.assign(new Error("ClaudIA could not answer now"), { code: "unavailable" });
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  const chat = messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role, text: m.content }));
  const prompt = chat.pop().text;
  const { jwtSecret } = await getCachedSecret();
  const { headers, body } = chatRequest(jwtSecret, prompt, MODELS[label], chat, { ...(system ? { system } : {}), maxTokens: 2000 });
  return { request: { url: STREAM_URL, method: "POST", headers, body }, format: "sse", pick: "data.content", model: label };
}
