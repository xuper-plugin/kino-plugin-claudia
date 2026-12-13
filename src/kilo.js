// Kilo, through Kino's kino.ai (free models with real tool calls): ClaudIA's AUXILIARY engine. begamob stays the main one and
// writes what the person reads; Kilo decides fast (which search, with what). Every ask has a hard time cap and any failure,
// pause or older Kino just answers null, so the caller carries on with begamob without the person noticing.
import { within } from "./cards.js";

const PAUSE_KEY = "kiloPauseUntil";
export const KILO_STEP_MS = 5000; // the search runs beside the live reply: waiting a bit more lets Kilo decide more often

/** Whether Kino offers kino.ai with tools and Kilo is not paused after a rate limit. */
export function kiloReady() {
  if (!kino.ai || typeof kino.ai.ask !== "function" || kino.ai.tools !== true) return false;
  const until = +kino.storage.get(PAUSE_KEY) || 0;
  return Date.now() >= until;
}

/** Engine choice: "auto" (default) and "kilo" may use Kilo; "begamob" never does. */
export const kiloAllowed = (engine) => engine !== "begamob" && kiloReady();

/**
 * One ask to Kilo: `{ text, model, toolCalls }`, or null (not ready, too slow, paused, refused, unavailable). A
 * `rate_limited` answer pauses Kilo for its `retryAfterMs` (60 s when it names none).
 */
export async function kiloAsk(req, ms = KILO_STEP_MS) {
  if (!kiloReady()) return null;
  let r;
  try { r = await within(kino.ai.ask(req), ms); } catch (e) { return null; }
  if (r && r.ok === true) return r;
  // kino.ai answers its errors as { ok: false, error, retryAfterMs? } (it never throws them).
  if (r && r.error === "rate_limited") kino.storage.set(PAUSE_KEY, String(Date.now() + (+r.retryAfterMs > 0 ? +r.retryAfterMs : 60000)));
  return null;
}
