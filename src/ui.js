// Shared bits of the modern layout: logo, immersive helpers.
export const LOGO = "https://raw.githubusercontent.com/xuper-plugin/kino-plugin-claudia/main/icon.png";
export const isImmersive = (ctx) => !!(ctx && Array.isArray(ctx.caps) && ctx.caps.includes("immersive"));
const SIZES = [16, 24, 32, 40, 48, 64, 80, 96];
// Spacer under the status bar (sizes live on Kino's scale, so round up).
export const topSpace = (ctx, key) => {
  const t = (ctx && ctx.insets && ctx.insets.top) || 0;
  return { type: "SizedBox", key, h: SIZES.find((s) => s >= t) || 96 };
};
const ICON_BASE = "https://raw.githubusercontent.com/xuper-plugin/kino-plugin-claudia/main/icons/";
export const iconUrl = (name) => ICON_BASE + name + ".png";
// Our own colored icon (a PNG in icons/); size must be on Kino's scale.
export const pic = (key, name, size = 40, extra = {}) => ({ type: "Image", key, url: iconUrl(name), alt: "", aspect: "1:1", w: size, h: size, ...extra });
// Spacer over the system gesture/navigation bar (immersive screens without Kino's NavigationBar; with one Kino lifts it already).
export const bottomSpace = (ctx, key) => {
  const b = (ctx && ctx.insets && ctx.insets.bottom) || 0;
  return isImmersive(ctx) && b > 0 ? [{ type: "SizedBox", key, h: SIZES.find((s) => s >= b) || 96 }] : [];
};

// A round tappable icon (a circle on its own surface): the message bar's "+" and send.
const roundBtn = (key, icon, es, en, onTap, loading = false) => ({ type: "Card", key, radius: "full", background: "surfaceVariant", padding: 8, onTap, loading,
  tooltip: es, tooltipEn: en, children: [{ type: "Icon", key: key + "-i", name: icon }] });

/**
 * The message bar: one pill holding "+" (its menu), the field and the round send button. The field's own box is drawn
 * borderless on the pill's surface (a Kino that predates that just shows its usual outline inside the pill).
 */
export const inputBar = (key, { field, send, loading = false, menu = [] }) => ({ type: "Card", key, variant: "outlined", radius: "full", background: "surface", padding: 4, children: [
  { type: "Row", key: key + "-r", crossAxisAlignment: "center", gap: 4, children: [
    roundBtn(key + "-plus", "add", "Más opciones", "More options", { ui: [{ open: key + "-menu" }] }),
    { ...field, weight: 1, radius: "full", background: "surface", border: { width: 0 } },
    roundBtn(key + "-send", "send", "Enviar", "Send", send, loading),
    { type: "PopupMenuButton", key: key + "-menu", anchor: key + "-plus", items: menu },
  ] },
] });

export const TABS = [
  { key: "chat", icon: "magic", es: "Chat", en: "Chat" },
  { key: "assistant", icon: "list", es: "Asistente", en: "Assistant" },
  { key: "settings", icon: "settings", es: "Configuración", en: "Settings" },
];

// Our own bottom bar: icons only, the open tab in a pill (Kino's NavigationBar always prints labels).
export const tabBar = (tab, ctx) => ({ type: "Column", key: "tabbar", children: [
  { type: "Row", key: "tabbar-r", fill: true, justify: "spaceAround", padding: { x: 16, y: 8 }, children: TABS.map((t) => (
    { type: "Card", key: "tab-" + t.key, radius: "full", padding: { x: 24, y: 8 }, onTap: { event: "tab", arg: t.key }, tooltip: t.es, tooltipEn: t.en,
      ...(tab === t.key ? { background: "surfaceVariant" } : { variant: "outlined", border: { width: 0 } }),
      children: [{ type: "Icon", key: "tab-i-" + t.key, name: t.icon, ...(tab === t.key ? {} : { color: "muted" }) }] })) },
  ...bottomSpace(ctx, "tab-bottom"),
] });
