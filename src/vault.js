// El secreto (jwtSecret) vive CIFRADO como blob {v,iv,data} (AES-128-CBC) en el Vault de Kino; la clave AES
// va SELLADA en el manifest (secrets.constKey, kino-sealed). Doble capa (patrón de kino-plugin-oleadatv):
// kino.vault.get() -> blob (gated por membresía), y kino.secret("constKey") -> clave para descifrarlo.
// getSecret() devuelve { jwtSecret }. Cachea el blob ~1h en kino.storage (cada get del vault es ida/vuelta).
const KEY = "vaultBlob";
const AT_KEY = "vaultBlobAt";
const FRESH_MS = 60 * 60 * 1000;

const validBlob = (b) => !!b && b.v === 1 && typeof b.iv === "string" && typeof b.data === "string";

function decrypt(blob) {
  const txt = kino.crypto.decrypt("aes-128-cbc", {
    key: kino.secret("constKey"),
    iv: blob.iv,
    ivEncoding: "hex",
    data: blob.data,
    inputEncoding: "base64",
    outputEncoding: "utf8",
  });
  const o = JSON.parse(txt);
  if (!o || typeof o.jwtSecret !== "string" || !o.jwtSecret) return null;
  return { jwtSecret: o.jwtSecret };
}

const MAX_MS = 7 * 24 * 60 * 60 * 1000;

// El blob se guarda 7 días: kino.vault.get() NO funciona en una puerta del protocolo, solo en llamadas de la persona.
function cached(maxAge) {
  try {
    const raw = kino.storage.get(KEY);
    const at = Number(kino.storage.get(AT_KEY) || 0);
    if (!raw || Date.now() - at >= maxAge) return null;
    const blob = typeof raw === "string" ? JSON.parse(raw) : raw;
    return validBlob(blob) ? decrypt(blob) : null;
  } catch (e) { return null; }
}

/** { jwtSecret } del Vault (caché < 1 h; si el vault falla, la caché < 7 días). Llamar SOLO desde una llamada de la persona. */
export async function getSecret() {
  const fresh = cached(FRESH_MS);
  if (fresh) return fresh;
  try {
    const blob = await kino.vault.get();
    if (!validBlob(blob)) throw Object.assign(new Error("vault: blob inválido"), { code: "unavailable" });
    const c = decrypt(blob);
    if (!c) throw Object.assign(new Error("vault: no descifra"), { code: "unavailable" });
    try {
      kino.storage.set(KEY, JSON.stringify({ v: 1, iv: blob.iv, data: blob.data }), { ttlMs: MAX_MS });
      kino.storage.set(AT_KEY, String(Date.now()), { ttlMs: MAX_MS });
    } catch (e) { /* sin caché: se renueva en la próxima apertura */ }
    return c;
  } catch (e) {
    const old = cached(MAX_MS);
    if (old) return old;
    throw e;
  }
}

/** Para la puerta: solo la caché (hasta 7 días), nunca el vault. */
export async function getCachedSecret() {
  const c = cached(MAX_MS);
  if (!c) throw Object.assign(new Error("Abre ClaudIA una vez para activarla."), { code: "unavailable" });
  return c;
}

export const clearSecret = () => { try { kino.storage.remove(KEY); kino.storage.remove(AT_KEY); } catch (e) {} };
