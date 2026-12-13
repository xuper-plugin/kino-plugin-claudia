// Dev script: renders ClaudIA's own icons (white glyph on a colored circle) into icons/*.png. Run: npm run icons
// Glyphs: lucide-static (ISC). Rasterizer: @resvg/resvg-js. Both are devDependencies; see icons/LICENSE.md.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SIZE = 128;
// file name -> [lucide glyph, background color]. Models get generic glyphs, never brand logos.
export const ICONS = {
  "cat-watch": ["popcorn", "#F2994A"], "cat-movies": ["clapperboard", "#2F80ED"], "cat-series": ["tv", "#9B51E0"],
  "cat-anime": ["sparkles", "#E5457A"], "cat-trivia": ["trophy", "#F2C94C"], "cat-night": ["sofa", "#EB5757"],
  "cat-writing": ["pen-line", "#27AE60"], "cat-life": ["coffee", "#00A9B5"],
  recent: ["message-square", "#5C6BC0"], "new-chat": ["square-pen", "#26A69A"],
  "model-1": ["orbit", "#3F51B5"], "model-2": ["brain", "#00897B"], "model-3": ["zap", "#F9A825"], "model-4": ["cpu", "#D81B60"],
};

export function svgFor(glyph, color) {
  const raw = fs.readFileSync(path.join(root, "node_modules", "lucide-static", "icons", glyph + ".svg"), "utf8");
  const inner = raw.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">` +
    `<circle cx="64" cy="64" r="64" fill="${color}"/>` +
    `<g transform="translate(34 34) scale(2.5)" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</g></svg>`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(path.join(root, "icons"), { recursive: true });
  for (const [name, [glyph, color]] of Object.entries(ICONS)) {
    fs.writeFileSync(path.join(root, "icons", name + ".png"), new Resvg(svgFor(glyph, color), { fitTo: { mode: "width", value: SIZE } }).render().asPng());
    console.log("icons/" + name + ".png");
  }
}
