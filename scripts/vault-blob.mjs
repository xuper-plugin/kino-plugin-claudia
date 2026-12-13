// Cifra .kino-vault.json como blob {v,iv,data} para el Vault de Kino (AES-128-CBC) y sella la clave AES
// en el manifest (secrets.constKey). Patrón de kino-plugin-oleadatv. Cada ejecución ROTA la clave:
// el blob anterior deja de servir. Pega el .kino-vault-blob.json en https://secrets.kinoverse.app.
import { createCipheriv, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { normalizeBinding, sealTyped } from "../sdk/seal.mjs";

const FIELDS = { jwtSecret: "string" };

export function validateInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("la entrada debe ser un objeto JSON");
  for (const [k, t] of Object.entries(FIELDS)) {
    const v = input[k];
    if (typeof v !== t || v === null || Array.isArray(v) || v === "") throw new Error(`campo "${k}" ausente o no es ${t}`);
  }
}

export function makeVaultBlob({ input, repo = "xuper-plugin/kino-plugin-claudia" }) {
  validateInput(input);
  const key = randomBytes(16), iv = randomBytes(16);
  const c = createCipheriv("aes-128-cbc", key, iv);
  const data = Buffer.concat([c.update(JSON.stringify(input), "utf8"), c.final()]).toString("base64");
  const sealedEntry = sealTyped(key.toString("hex"), normalizeBinding(repo), "constKey", "hex");
  return { blob: { v: 1, iv: iv.toString("hex"), data }, sealedEntry };
}

function main() {
  const a = { in: ".kino-vault.json", manifest: "kino-plugin.json", out: ".kino-vault-blob.json", repo: "xuper-plugin/kino-plugin-claudia" };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i].replace(/^--/, "");
    if (!(k in a) || argv[i + 1] === undefined) throw new Error(`flag inválido: ${argv[i]}`);
    a[k] = argv[i + 1];
  }
  const { blob, sealedEntry } = makeVaultBlob({ input: JSON.parse(readFileSync(a.in, "utf8")), repo: a.repo });
  const m = JSON.parse(readFileSync(a.manifest, "utf8"));
  m.secrets = { ...m.secrets, constKey: sealedEntry };
  writeFileSync(a.out, JSON.stringify(blob));
  writeFileSync(a.manifest, JSON.stringify(m, null, 2) + "\n");
  console.log(`Blob: ${a.out}\nsecrets.constKey actualizado en ${a.manifest}`);
  console.log(`Pega el contenido de ${a.out} en https://secrets.kinoverse.app y re-firma: node sdk/seal.mjs --sign --repo ${a.repo} --key <clave de autor>. Cada ejecución rota la clave.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
