// Shared bits of the modern layout: logo, immersive helpers.
export const LOGO = "https://raw.githubusercontent.com/xuper-plugin/kino-plugin-claudia/main/icon.png";
export const isImmersive = (ctx) => !!(ctx && Array.isArray(ctx.caps) && ctx.caps.includes("immersive"));
const SIZES = [16, 24, 32, 40, 48, 64, 80, 96];
// Spacer under the status bar (sizes live on Kino's scale, so round up).
export const topSpace = (ctx, key) => {
  const t = (ctx && ctx.insets && ctx.insets.top) || 0;
  return { type: "SizedBox", key, h: SIZES.find((s) => s >= t) || 96 };
};
