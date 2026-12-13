# Plugin Kino "Chat AI" — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un plugin de Kino con pantalla propia que replica la app "Chat AI" (chat con 4 modelos + follow-ups, pestaña Assistant de plantillas, y pantalla de donación), usando el backend begamob reversado, con el secreto del JWT leído del Vault de Kino.

**Architecture:** Plugin `screen` (apiVersion 37) de un solo `plugin.js` empaquetado desde `src/` con esbuild. `screen()` dibuja puro desde `state`+`kino.storage`; `screenEvent()` hace la red (begamob vía `kino.fetch`) y el Vault/identity. El secreto del JWT viene de `kino.vault.get()` (cacheado). Primera pantalla = bienvenida/donación (patrón MegaVideo); luego barra inferior con Chat y Assistant.

**Tech Stack:** JavaScript (QuickJS runtime de Kino), SDK de Kino apiVersion 37 (de `kino-plugin-kawaii`: `sdk/`, `contract.json`, `kino.d.ts`), esbuild, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-13-chatai-kino-plugin-design.md`

## Global Constraints

- **apiVersion 37**; capabilities exactas: `["screen", "vault", "identity"]`.
- Secreto del JWT: **nunca hardcodeado**; `await kino.vault.get()` → `{ jwtSecret }`, cacheado ~1h en `kino.storage`. Llamarlo solo dentro de `screenEvent` iniciado por la persona.
- JWT: HS256, payload en este orden exacto `{iat, exp, bundleId, os, versionApp}`; `iat` en ms, `exp` en s (= `iat/1000 + 900`); `bundleId="com.chatbot.ai.aichat.openaibot.chat"`, `os="Android"`, `versionApp="35.0.2"`. Firma con `kino.crypto.hmac("sha256", jwtSecret, signingInput, {outputEncoding:"base64"})`, luego base64url.
- Backend begamob: `https://chatapi.begamob.com`. `hosts: ["chatapi.begamob.com"]`.
  - `POST /api/v2/chatCustom` body `{max_tokens:1250, messages:[{content:[{text,type:"text"}],role}], model}`; respuestas previas del bot con rol `system`; respuesta en `choices[0].message.content`.
  - `POST /api/v1/suggestChatQuestion` body `{messages:[{content:[{text,type:"text"}],role:"assistant"}], model}`; follow-ups en `data.data` (array de strings).
  - Headers: `user-header: "bundleId:…/versionApp:35.0.2/OS:Android/osVersion:31/userId:<id>/deviceId:<id>"`, `authorization: "Bearer "+jwt`, `content-type: "application/json; charset=UTF-8"`.
- Modelos (etiqueta→string): `{"Gemini 2.0":"gemini-2.0-flash","GPT-4o":"gpt-4o","GPT-4o mini":"gpt-4o-mini","DeepSeek AI":"deepseek"}`.
- `state` ≤ 64 KB: historial y follow-ups en `kino.storage` por `convId`; en `state` solo `{tab, convId, model, pending}`.
- Textos en español e inglés (`text`/`textEn`), regla del proyecto: todo lo visible en español primero.
- Sin AI Art, sin subir imágenes (no hay picker en el SDK de screen).

## Review Focus

- **Vault `not_member` / `not_found`**: el chat no debe crashear ni quedar "pensando"; muestra estado claro (unirse al grupo / aún sin secreto). → Task 3 (módulo) + Task 7 (pantalla).
- **begamob 400 / offline / timeout**: la burbuja del bot muestra error + "reintentar", nunca `pending` colgado. → Task 2 (api) + Task 5 (chat).
- **Respuesta IA malformada** (sin `choices`, sin `data.data`): parseo defensivo, nada de excepción sin capturar. → Task 2.
- **JWT expirado (15 min)**: cada request mintea token fresco con la hora actual. → Task 2.
- **Historial largo**: no cabe en `state` (64 KB); vive en `kino.storage`, `state` solo lleva ids. → Task 5.

---

### Task 1: Scaffold con el SDK más nuevo + manifest

**Files:**
- Create: `kino-plugin.json`, `package.json`, `.gitignore`, `src/plugin.js` (stub), `test/preload.mjs`, `test/smoke.test.mjs`
- Copy (del plugin apiVersion 37 `C:\dev\kino-plugin-kawaii`): `sdk/` (completo), `contract.json`, `kino.d.ts`, `icon.png` (placeholder propio después)
- NO copiar: `kino-author-key.pem` (la firma la decide el usuario).

**Interfaces:**
- Produces: proyecto que compila (`npm run build` → `plugin.js`) y corre tests (`npm test`); manifest válido (`npm run validate`).

- [ ] **Step 1:** Copiar `sdk/`, `contract.json`, `kino.d.ts` de `kino-plugin-kawaii`; crear `package.json` con los scripts estándar (`build` esbuild `src/plugin.js`→`plugin.js`; `test` `node --import ./test/preload.mjs --test test/*.test.mjs`; `validate`), `devDependencies.esbuild ^0.21.0`, `"type":"module"`.
- [ ] **Step 2:** Escribir `kino-plugin.json`: `id:"chatai"`, `name:"Chat AI"`, `version:"0.1.0"`, `apiVersion:28` provisional → **ajustar a 37**, `entry:"plugin.js"`, `capabilities:["screen","vault","identity"]`, `hosts:["chatapi.begamob.com"]`, `screen:{label:"Chat AI",labelEn:"Chat AI",icon:"chat",menuOpens:"screen"}`, `discoverable:false`.
- [ ] **Step 3:** `src/plugin.js` stub: `export async function screen(){ return { type:"Scaffold", body:{ type:"Column", padding:16, children:[{type:"Text",text:"Chat AI"}] } }; }` y `export async function screenEvent(){ return null; }`.
- [ ] **Step 4:** `test/preload.mjs` (copiar de kawaii) y `test/smoke.test.mjs`: importa `../plugin.js` tras build… (más simple: test que `screen()` del stub devuelve un nodo `Scaffold`). Copiar `test/preload.mjs` de kawaii para el shim `globalThis.kino`.
- [ ] **Step 5:** Run `npm install && npm run build && npm test && npm run validate`. Expected: build genera `plugin.js`, test pasa, validate OK (apiVersion/capabilities aceptadas).
- [ ] **Step 6:** Commit `feat: scaffold chatai plugin (apiVersion 37 SDK, screen+vault+identity)`.

---

### Task 2: Cliente begamob (JWT + chat + suggest)

**Files:**
- Create: `src/api.js`, `test/api.test.mjs`

**Interfaces:**
- Consumes: `kino.crypto.hmac`, `kino.crypto.uuid`, `kino.fetch`, `kino.storage` (del shim en test).
- Produces:
  - `MODELS` (objeto etiqueta→string) y `MODEL_LABELS` (array de etiquetas en orden del app).
  - `signJwt(secret, payloadObj) -> string` (puro, sin reloj).
  - `mintJwt(secret, nowMs) -> string`.
  - `identity() -> { userId, deviceId }` (genera y persiste en `kino.storage` una vez).
  - `async chat(secret, prompt, model, history) -> string` (texto del asistente).
  - `async suggest(secret, answerText, model) -> string[]`.

- [ ] **Step 1: Test de firma JWT (vector real).**
```js
// test/api.test.mjs
test("signJwt firma HS256 como el app (vector con secreto de prueba)", () => {
  const secret = "test-secret";
  const payload = { iat:1797135462325, exp:1797136362, bundleId:"com.chatbot.ai.aichat.openaibot.chat", os:"Android", versionApp:"35.0.2" };
  const jwt = signJwt(secret, payload);
  assert.equal(jwt.split(".")[2], "NEw3oP4NgcmMQZGdrcaxDZinaqFVabhaKZcFFN6wIMg");
  assert.equal(jwt.split(".")[0], "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9");
});
```
- [ ] **Step 2:** Run `npm test -- test/api.test.mjs`. Expected: FAIL (signJwt no existe). (Si el shim no trae `kino.crypto.hmac`, añadir en `test/preload.mjs` un `hmac` con el `crypto` de node — feature real de Kino, solo se imita en test.)
- [ ] **Step 3:** Implementar en `src/api.js`: `b64url(bytes|b64)`, `signJwt(secret,payload)` (arma `b64url(header)+"."+b64url(payload)`, firma con `kino.crypto.hmac("sha256",secret,input,{outputEncoding:"base64"})`→b64url), `mintJwt(secret,nowMs=Date.now())`.
- [ ] **Step 4:** Run test. Expected: PASS.
- [ ] **Step 5: Test chat()/suggest() con fetch imitado.**
```js
test("chat parsea choices[0].message.content", async () => {
  globalThis.kino.fetch = async () => ({ ok:true, status:200, json:()=>({choices:[{message:{content:"hola!"}}]}) });
  assert.equal(await chat("s","hi","gpt-4o",[]), "hola!");
});
test("suggest parsea data.data", async () => {
  globalThis.kino.fetch = async () => ({ ok:true, status:200, json:()=>({data:{data:["a","b"]}}) });
  assert.deepEqual(await suggest("s","resp","gpt-4o"), ["a","b"]);
});
test("chat con respuesta mala lanza error de app, no crashea", async () => {
  globalThis.kino.fetch = async () => ({ ok:true, status:200, json:()=>({}) });
  await assert.rejects(() => chat("s","hi","gpt-4o",[]));
});
test("chat 400/offline -> error con code", async () => {
  globalThis.kino.fetch = async () => ({ ok:false, status:400, json:()=>({}) });
  await assert.rejects(() => chat("s","hi","gpt-4o",[]), e => e.code === "bad_request" || e.code === "http_error");
});
```
- [ ] **Step 6:** Run → FAIL. Implementar `identity()`, `headers(secret)`, `chat()`, `suggest()` (construyen el body del Global Constraints; historial → messages con rol `system` para respuestas del bot; `max_tokens:1250`; manejo de `!ok` y JSON faltante con `kino.error`). Run → PASS.
- [ ] **Step 7:** Commit `feat: begamob client (JWT via vault secret, chat, suggest)`.

---

### Task 3: Módulo Vault (secreto cacheado + estados de error)

**Files:**
- Create: `src/vault.js`, `test/vault.test.mjs`

**Interfaces:**
- Consumes: `kino.vault.get`, `kino.storage`.
- Produces: `async getSecret() -> { jwtSecret }` (cache ~1h en `kino.storage` key `vaultSecret` con `ttlMs`); relanza el error con `.code` (`not_member`/`not_found`/`rate_limited`/`not_available`) sin cachear el fallo.

- [ ] **Step 1: Tests.**
```js
test("getSecret cachea y no vuelve a llamar al vault", async () => { /* 1ra vez llama kino.vault.get, 2da lee storage */ });
test("getSecret propaga code del error del vault", async () => { /* kino.vault.get throw {code:'not_member'} -> rejects con code */ });
```
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementar `getSecret()` (lee storage; si no, `await kino.vault.get()`, valida que tenga `jwtSecret`, guarda con ttl ~1h, devuelve; en error no guarda y relanza preservando `code`).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: vault secret module with cache and error states`.

---

### Task 4: Pantalla de bienvenida/donación (patrón MegaVideo)

**Files:**
- Create: `src/welcome.js`, `src/strings.js`, `test/welcome.test.mjs`

**Interfaces:**
- Consumes: `kino.storage`, `kino.device` (para variante TV).
- Produces: `isSupporter() -> bool`, `enter()` (set storage), `welcomeView(ctx) -> node` (Scaffold con pitch, Card Ko-fi/Cafecito, "Ingresar"; TV con `QrImage`), `KOFI`, `CAFECITO`. Eventos que maneja el router: `pwKofi`, `pwCafecito`, `pwEnter`.

- [ ] **Step 1: Tests.**
```js
test("isSupporter false al inicio, true tras enter()", () => { ... });
test("welcomeView tiene boton Ingresar (onPressed pwEnter) y botones Ko-fi/Cafecito", () => { /* buscar en el arbol */ });
```
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementar copiando la forma de `C:\dev\xuper-plugin\kino-plugin-megavideo\src\paywall.js` (adaptar textos a "Chat AI", reusar links `KOFI`/`CAFECITO` de xuperplugins); `src/strings.js` con `isEs()` y textos es/en.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: welcome/donation screen (MegaVideo pattern)`.

---

### Task 5: Pantalla Chat (vista + reducer de envío)

**Files:**
- Create: `src/chat.js`, `test/chat.test.mjs`

**Interfaces:**
- Consumes: `api.chat`, `api.suggest`, `vault.getSecret`, `kino.storage`, `MODELS`.
- Produces:
  - `convStore` adaptador: `load(convId)->{messages,suggests}`, `save(convId,data)`.
  - `chatView(state) -> node`: `Scaffold`+`AppBar`(título + `DropdownButton` modelos)+`ListView` burbujas (user derecha / bot izquierda + avatar) + "escribiendo…" si `pending` + follow-ups (`Chips`/`ListTile`) bajo la última respuesta + fila `TextField`(key `msg`)+botón enviar.
  - `async onSend(state, text) -> {state}`: agrega msg user, `pending=true` (persist), devuelve; el router hace el 2º render tras la red. (Separar vista pura de la red para testear.)
  - `async runTurn(state, text) -> {state}`: `getSecret`→`chat`→guarda respuesta→`suggest`→guarda; en error guarda burbuja de error con "reintentar".

**Interfaces consumidas:** Task 2 (`chat`,`suggest`,`MODELS`), Task 3 (`getSecret`).

- [ ] **Step 1: Tests (puros, con api/vault/storage imitados).**
```js
test("runTurn agrega respuesta del bot y follow-ups al historial", async () => { /* mock chat->'4', suggest->['a'] ; storage tiene user+bot, suggests=['a'] */ });
test("runTurn con error de red guarda burbuja de error, pending=false", async () => { ... });
test("chatView dibuja una burbuja por mensaje y el dropdown de 4 modelos", () => { ... });
test("historial vive en storage, no en state (state solo lleva convId/model/pending)", () => { ... });
```
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementar `convStore`, `chatView`, `onSend`, `runTurn` (usar `MODELS`, rol `system` para respuestas previas al llamar `chat`).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: chat screen (bubbles, models, follow-ups, storage history)`.

---

### Task 6: Pantalla Assistant (plantillas)

**Files:**
- Create: `src/assistant.js`, `test/assistant.test.mjs`

**Interfaces:**
- Produces: `CATEGORIES` (array `{id,label,labelEn,icon,prompts:[{title,text}]}` curado: Social, Email, Business & Marketing, Education…), `assistantView(state) -> node` (lista de categorías/plantillas), y el evento `asPick` que devuelve `{state:{tab:"chat", ...}, startText}` para iniciar un chat con ese prompt.

- [ ] **Step 1: Tests.** `assistantView` lista las categorías; tocar una plantilla produce el texto de inicio esperado.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementar `CATEGORIES` + `assistantView` + handler `asPick`.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: assistant screen (prompt templates)`.

---

### Task 7: Router `plugin.js` (bienvenida → pestañas; screen/screenEvent)

**Files:**
- Modify: `src/plugin.js`
- Create: `test/plugin.test.mjs`

**Interfaces:**
- Consumes: todo lo anterior (`welcome`, `chat`, `assistant`, `vault`, `api`).
- Produces: `export async function screen({state})` y `export async function screenEvent({name,value,state})` finales.

- [ ] **Step 1: Tests de integración (shim).**
```js
test("screen() muestra bienvenida cuando no es supporter", async () => { /* arbol contiene boton pwEnter */ });
test("tras pwEnter, screen() muestra el Chat con NavigationBar (Chat/Assistant)", async () => { ... });
test("screenEvent send -> runTurn y 2o render con la respuesta", async () => { ... });
test("vault not_member -> el chat muestra el estado de unirse al grupo, sin crashear", async () => { ... });
```
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementar el router: si `!isSupporter()` → `welcomeView`; si no, `Scaffold` con `NavigationBar` (Chat/Assistant) y el body según `state.tab`. `screenEvent` mapea `pwEnter/pwKofi/pwCafecito` (welcome), `send`, follow-up tap, cambio de modelo (dropdown), `asPick` (assistant→chat), cambio de pestaña; captura errores de vault/red y los vuelca a estado visible.
- [ ] **Step 4:** Run → PASS. Luego `npm run build && npm run validate` (bundle + manifest).
- [ ] **Step 5:** Commit `feat: wire welcome + chat + assistant router`.

---

### Task 8: Humo manual en Kino (device)

- [ ] Instalar el plugin firmado en Kino (device/registrar secreto en el Vault para el scope del plugin), abrir desde el menú: bienvenida → Ingresar → enviar "hola" con cada modelo responde; tocar un follow-up manda la pregunta; Assistant → una plantilla inicia el chat. Documentar resultado. (Requiere firma + registro del secreto por el usuario; no bloquea los tasks 1–7.)
