// Home (main route of the Chat tab) and the full conversations list (route "history").
import { MODEL_LABELS } from "./api.js";
import { HOME_CATS } from "./assistant.js";
import { listConvs } from "./convs.js";
import { isImmersive, topSpace, bottomSpace, pic, inputBar, LOGO } from "./ui.js";

const RECENT = 4;
const twin = (es, en) => ({ text: es, textEn: en });

const convCard = (e, k) => ({ type: "Card", key: "rc-" + k, variant: "filled", radius: "large", padding: 12, onTap: { event: "openConv", arg: e.id }, children: [
  { type: "Column", key: "rc-c" + k, gap: 8, children: [
    pic("rc-i" + k, "recent", 32, { alignSelf: "start" }),
    { type: "Text", key: "rc-t" + k, style: "p", bold: true, maxLines: 2, text: e.title },
    ...(e.preview ? [{ type: "Text", key: "rc-p" + k, style: "caption", color: "muted", maxLines: 2, text: e.preview }] : []),
  ] },
] });

// Once, on a phone: invite the person to pin ClaudIA to Android's home screen (Kino's go.addShortcut; the launcher confirms).
export const askHome = (ctx = {}) => ctx.device !== "tv" && !kino.storage.get("homeAsked");
const homeInvite = () => ({ type: "Card", key: "home-pin", variant: "filled", background: "surfaceVariant", radius: "large", padding: 16, margin: { x: 12, y: 4 }, children: [
  { type: "Column", key: "home-pin-c", gap: 12, children: [
    { type: "Row", key: "home-pin-r", crossAxisAlignment: "center", gap: 12, children: [
      { type: "CircleAvatar", key: "home-pin-av", image: LOGO, radius: 20, labelText: "ClaudIA" },
      { type: "Column", key: "home-pin-t", weight: 1, gap: 4, children: [
        { type: "Text", key: "home-pin-h", style: "p", bold: true, ...twin("Agrega ClaudIA a tu pantalla de inicio", "Add ClaudIA to your home screen") },
        { type: "Text", key: "home-pin-s", style: "caption", color: "muted", ...twin("Ábrela de un toque, sin buscarla en Kino.", "Open it with one tap, without looking for it in Kino.") },
      ] },
    ] },
    { type: "Row", key: "home-pin-b", fill: true, justify: "end", gap: 8, children: [
      { type: "TextButton", key: "home-pin-no", labelText: "Ahora no", labelTextEn: "Not now", onPressed: { event: "homeNo" } },
      { type: "Button", variant: "primary", key: "home-pin-yes", icon: "add", labelText: "Agregar", labelTextEn: "Add", onPressed: { event: "homeYes" } },
    ] },
  ] },
] });

const section = (key, es, en, extra = []) => ({ type: "Row", key, crossAxisAlignment: "center", padding: { x: 16, y: 4 }, children: [
  { type: "Text", key: key + "-t", style: "h5", bold: true, weight: 1, ...twin(es, en) }, ...extra,
] });

export function homeView(state, ctx = {}) {
  const imm = isImmersive(ctx);
  const recents = listConvs();
  const tip = (k, cat, i, es, en) => ({ type: "Card", key: "tip-" + k, variant: "filled", radius: "large", padding: 12, onTap: { event: "asPick", arg: `${cat}:${i}` }, children: [
    { type: "Column", key: "tip-c" + k, gap: 8, children: [pic("tip-i" + k, "cat-" + cat, 40, { alignSelf: "start" }), { type: "Text", key: "tip-t" + k, style: "p", bold: true, maxLines: 2, ...twin(es, en) }] },
  ] });
  const children = [
    ...(imm ? [topSpace(ctx, "home-top")] : []),
    { type: "Row", key: "home-head", crossAxisAlignment: "center", gap: 8, padding: { x: 12, y: 4 }, children: [
      { type: "Button", variant: "secondary", key: "home-model", labelText: state.model + " ▾", onPressed: { ui: [{ open: "home-model-menu" }] } },
      { type: "SizedBox", key: "home-sp", weight: 1 },
      { type: "IconButton", key: "home-hist", icon: "list", labelText: "Conversaciones", labelTextEn: "Conversations", onPressed: { event: "history" } },
      ...(imm ? [{ type: "SizedBox", key: "home-close", w: 48 }] : []),
    ] },
    { type: "PopupMenuButton", key: "home-model-menu", anchor: "home-model", items: MODEL_LABELS.map((l) => ({ label: l, onTap: { event: "model", arg: l } })) },
    ...(askHome(ctx) ? [homeInvite()] : []),
    { type: "Text", key: "home-h", style: "h3", bold: true, padding: { x: 16, y: 8 }, ...twin("¿En qué te ayudo hoy?", "How can I help you today?") },
    { type: "Column", key: "home-input", padding: { x: 12, y: 4 }, children: [inputBar("home-in", {
      field: { type: "TextField", key: "homeMsg", maxLength: 2000, hint: "Escribe tu pregunta", hintEn: "Ask anything", onSubmitted: { event: "homeSend", timeoutMs: 30000 } },
      send: { event: "homeSend", timeoutMs: 30000 },
      menu: [
        { label: "Conversaciones", labelEn: "Conversations", icon: "list", onTap: { event: "history" } },
        { label: "Ideas para preguntar", labelEn: "Prompt ideas", icon: "search", onTap: { event: "tab", arg: "assistant" } },
        { label: "Configuración", labelEn: "Settings", icon: "settings", onTap: { event: "tab", arg: "settings" } },
      ],
    })] },
    { type: "SingleChildScrollView", key: "home-cats", direction: "horizontal", padding: { x: 12, y: 4 }, children: [{ type: "Row", key: "home-cats-row", gap: 8, children: HOME_CATS.map((c) => (
      { type: "Card", key: "hc-" + c.id, variant: "outlined", radius: "large", padding: 8, onTap: { event: "openCat", arg: c.id }, children: [
        { type: "Row", key: "hc-r" + c.id, crossAxisAlignment: "center", gap: 8, children: [pic("hc-i" + c.id, c.icon, 32), { type: "Text", key: "hc-t" + c.id, style: "p", bold: true, text: c.label, textEn: c.labelEn }] },
      ] })) }] },
    section("sg", "Sugerencias para ti", "Suggested for you"),
    { type: "GridView", key: "sg-grid", columns: 2, gap: 8, padding: { x: 12 }, children: [
      tip("a", "watch", 0, "Qué ver esta noche", "What to watch tonight"),
      tip("b", "movies", 0, "Explícame un final", "Explain an ending to me"),
    ] },
  ];
  if (recents.length) {
    children.push(section("rec", "Recientes", "Recent", [{ type: "TextButton", key: "rec-more", labelText: "Ver más", labelTextEn: "View more", onPressed: { event: "history" } }]));
    children.push({ type: "GridView", key: "rec-grid", columns: 2, gap: 8, padding: { x: 12, y: 4 }, children: recents.slice(0, RECENT).map(convCard) });
  }
  return { body: { type: "SingleChildScrollView", key: "home-scroll", children } };
}

export function historyView(ctx = {}) {
  const imm = isImmersive(ctx);
  return { body: { type: "Column", key: "hist-col", children: [
    ...(imm ? [topSpace(ctx, "hist-top")] : []),
    { type: "Row", key: "hist-head", crossAxisAlignment: "center", gap: 8, padding: { x: 12, y: 4 }, children: [
      { type: "IconButton", key: "back", icon: "arrow_back", labelText: "Atrás", labelTextEn: "Back", onPressed: { event: "back" } },
      { type: "Text", key: "hist-title", style: "h5", bold: true, weight: 1, ...twin("Conversaciones", "Conversations") },
      ...(imm ? [{ type: "SizedBox", key: "hist-close", w: 48 }] : []),
    ] },
    { type: "SingleChildScrollView", key: "hist-scroll", weight: 1, children: [
      { type: "GridView", key: "hist-grid", columns: 2, gap: 8, padding: { x: 12, y: 4 }, children: listConvs().map(convCard) },
    ] },
    ...bottomSpace(ctx, "hist-bottom"),
  ] } };
}
