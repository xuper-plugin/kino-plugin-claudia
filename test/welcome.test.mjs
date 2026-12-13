import test from "node:test";
import assert from "node:assert/strict";
import { isSupporter, enter, welcomeView } from "../src/welcome.js";

globalThis.__realSupporter = true; // preload otherwise fakes a supporter
const mem = {};
globalThis.kino = { lang: "es", storage: { get: (k) => mem[k] ?? null, set: (k, v) => { mem[k] = v; } } };

const found = (n, out = new Set()) => {
  if (Array.isArray(n)) n.forEach((x) => found(x, out));
  else if (n && typeof n === "object") { if (n.onPressed) out.add(n.onPressed); Object.values(n).forEach((x) => found(x, out)); }
  return out;
};

test("isSupporter false until enter()", () => {
  assert.equal(isSupporter(), false);
  enter();
  assert.equal(isSupporter(), true);
});

test("phone welcome has Ko-fi, Cafecito and Ingresar buttons", () => {
  const s = found(welcomeView({ device: "phone" }));
  for (const k of ["pwEnter", "pwKofi", "pwCafecito"]) assert.ok(s.has(k), k);
});

test("tv welcome uses QR and keeps Ingresar", () => {
  const v = welcomeView({ device: "tv" });
  const s = found(v);
  assert.ok(s.has("pwEnter") && !s.has("pwKofi"));
  assert.match(JSON.stringify(v), /QrImage/);
});

test("welcome: logo arriba e inmersiva solo con caps", () => {
  const imm = welcomeView({ caps: ["immersive"], insets: { top: 37 } });
  assert.equal(imm.immersive, true);
  assert.match(JSON.stringify(imm), /"key":"pwLogo"/);
  assert.equal(welcomeView({}).immersive, undefined);
});
