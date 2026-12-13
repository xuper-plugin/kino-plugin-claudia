// The existing tests exercise the plugin as a supporter's: every kino a test installs reports a verified supporter, unless the
// test sets globalThis.__realSupporter (the paywall tests do).
import nodeCrypto from "node:crypto";
// Real Kino feature (kino.crypto), only imitated here for tests.
const crypto = {
  hmac: (alg, key, data, o = {}) => nodeCrypto.createHmac(alg, key).update(data).digest(o.outputEncoding === "hex" ? "hex" : "base64"),
  uuid: () => nodeCrypto.randomUUID(),
};
let current = { crypto };
Object.defineProperty(globalThis, "kino", {
  configurable: true,
  get: () => current,
  set(v) {
    if (!v || !v.storage) { current = v; return; }
    const get = v.storage.get;
    current = { crypto, ...v, storage: { ...v.storage, get: (k) => (k === "supporter" && !globalThis.__realSupporter ? { at: 1 } : get(k)) } };
  },
});
