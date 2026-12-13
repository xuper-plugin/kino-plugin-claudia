import test from "node:test";
import assert from "node:assert/strict";
import { streamOn, cardsOn, setFlag } from "../src/settings.js";
import { convStore, listConvs, clearConvs } from "../src/convs.js";

function install() {
  const m = new Map();
  globalThis.kino = { storage: { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) } };
  return m;
}

test("configuración: streaming y tarjetas vienen encendidos; apagar guarda «off», encender lo borra", () => {
  const m = install();
  assert.ok(streamOn() && cardsOn());
  setFlag("cards", false);
  assert.equal(m.get("set:cards"), "off");
  assert.ok(!cardsOn() && streamOn());
  setFlag("cards", true);
  assert.ok(cardsOn() && !m.has("set:cards"));
});

test("Borrar todas las conversaciones deja el índice y cada conversación vacíos", () => {
  const m = install();
  convStore.save("a", { messages: [{ role: "user", text: "hola", at: 1 }], suggests: [] });
  convStore.save("b", { messages: [{ role: "user", text: "chao", at: 2 }], suggests: [] });
  assert.equal(listConvs().length, 2);
  clearConvs();
  assert.equal(listConvs().length, 0);
  assert.ok(![...m.keys()].some((k) => k.startsWith("conv:")));
});
