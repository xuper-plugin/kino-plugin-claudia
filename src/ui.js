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
