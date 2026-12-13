// A link pasted in the chat plays through Kino Resolver: ClaudIA's resolve() hands the page to the installed resolver as
// `embed` (apiVersion 34) and Kino plays what the resolver finds. ClaudIA itself never fetches the link.
export const RESOLVER = "xuper-plugin/kino-plugin-kino-resolver";
const URL_RE = /https?:\/\/[^\s<>"']{4,2000}/i;
const REF = "url:";

/** The pasted link when the message is basically one link (a few words around it at most); else null. */
export function pastedLink(text) {
  const s = String(text || "").trim();
  const m = URL_RE.exec(s);
  if (!m) return null;
  const url = m[0].replace(/[).,;!?]+$/, "");
  return s.replace(m[0], "").trim().split(/\s+/).filter(Boolean).length <= 6 ? url : null;
}

export const hostOf = (url) => (/^https?:\/\/([^/?#:]+)/i.exec(url) || [])[1] || "enlace";
// A short stable id for the link (go.play needs one: 1 to 128 of A-Z a-z 0-9 . _ ~ -).
const idOf = (url) => { let h = 0; for (const c of url) h = (h * 31 + c.codePointAt(0)) >>> 0; return "u" + h.toString(36); };

/** What ClaudIA's resolve() answers for a link ref: the page, for the installed resolver. */
export function linkStream(ref) {
  const url = String(ref || "").startsWith(REF) ? String(ref).slice(REF.length) : "";
  if (!/^https?:\/\/[^\s]{4,2000}$/i.test(url)) throw Object.assign(new Error("Enlace no válido"), { code: "not_found" });
  return { url: "", embed: url, label: hostOf(url) };
}

/** The link card under ClaudIA's answer: play it, or install Kino Resolver first when Kino says it is missing. */
export function linkCard(url, i, installed) {
  const missing = installed && installed[RESOLVER] === false;
  const host = hostOf(url);
  return { type: "Card", key: `ln-${i}`, variant: "filled", background: "surfaceVariant", radius: "large", padding: 16, fill: true, children: [
    { type: "Column", key: `ln-c-${i}`, gap: 8, children: [
      { type: "Text", key: `ln-h-${i}`, style: "p", bold: true, text: host },
      { type: "Text", key: `ln-u-${i}`, style: "caption", color: "muted", maxLines: 2, text: url },
      missing
        ? { type: "Button", key: `ln-b-${i}`, variant: "primary", icon: "download", labelText: "Instalar Kino Resolver", labelTextEn: "Install Kino Resolver", onPressed: { go: { installPlugin: { repo: RESOLVER } } } }
        : { type: "Button", key: `ln-b-${i}`, variant: "primary", icon: "play", labelText: "Reproducir", labelTextEn: "Play",
          onPressed: { go: { play: { ref: REF + url, kind: "movie", id: idOf(url), title: host.slice(0, 200) } } } },
    ] },
  ] };
}
