import test from "node:test";
import assert from "node:assert/strict";
import { getSecret, clearSecret } from "../src/vault.js";

const BLOB = { v: 1, iv: "00112233445566778899aabbccddeeff", data: "Y2lwaGVydGV4dA==" };

function setup({ blob = BLOB, decryptJson = '{"jwtSecret":"test-secret"}', vaultErr = null } = {}) {
  const store = new Map();
  let vaultCalls = 0;
  globalThis.kino = {
    vault: { get: async () => { vaultCalls++; if (vaultErr) throw vaultErr; return blob; } },
    secret: () => "SEALED_KEY_MARKER",
    crypto: { decrypt: () => decryptJson },
    storage: {
      get: (k) => (store.has(k) ? store.get(k) : null),
      set: (k, v) => void store.set(k, v),
      remove: (k) => void store.delete(k),
    },
  };
  return { store, calls: () => vaultCalls };
}

test("getSecret trae el blob del vault y lo descifra a { jwtSecret }", async () => {
  setup();
  clearSecret();
  const s = await getSecret();
  assert.equal(s.jwtSecret, "test-secret");
});

test("getSecret cachea el blob: la 2a llamada no vuelve al vault", async () => {
  const h = setup();
  clearSecret();
  await getSecret();
  await getSecret();
  assert.equal(h.calls(), 1);
});

test("getSecret propaga el code del error del vault (not_member) y no cachea", async () => {
  const h = setup({ vaultErr: Object.assign(new Error("fuera del grupo"), { code: "not_member" }) });
  clearSecret();
  await assert.rejects(() => getSecret(), (e) => e.code === "not_member");
  assert.equal(h.store.has("vaultBlob"), false);
});

test("blob que no descifra a jwtSecret -> unavailable", async () => {
  setup({ decryptJson: '{"otra":"cosa"}' });
  clearSecret();
  await assert.rejects(() => getSecret(), (e) => e.code === "unavailable");
});

import { getCachedSecret } from "../src/vault.js";
const H = 60 * 60 * 1000, D = 24 * H;
const age = (h, ms) => h.store.set("vaultBlobAt", String(Date.now() - ms));

test("tras 1 h la caché se refresca del vault", async () => {
  const h = setup(); clearSecret();
  await getSecret(); age(h, 2 * H);
  await getSecret();
  assert.equal(h.calls(), 2);
});

test("la puerta usa la caché de hasta 7 días sin tocar el vault", async () => {
  const h = setup(); clearSecret();
  await getSecret(); age(h, 6 * D);
  assert.equal((await getCachedSecret()).jwtSecret, "test-secret");
  assert.equal(h.calls(), 1);
  age(h, 8 * D);
  globalThis.kino.vault.get = async () => { throw Object.assign(new Error("x"), { code: "permission_denied" }); }; // Kino viejo
  await assert.rejects(() => getCachedSecret(), /Abre ClaudIA/);
});

test("vault caído con caché < 7 días: getSecret usa la caché", async () => {
  const h = setup(); clearSecret();
  await getSecret(); age(h, 2 * D);
  globalThis.kino.vault.get = async () => { throw Object.assign(new Error("x"), { code: "unavailable" }); };
  assert.equal((await getSecret()).jwtSecret, "test-secret");
});
