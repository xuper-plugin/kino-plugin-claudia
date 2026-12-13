# Diseño: Plugin de Kino "Chat AI" (clon de ChatAI / backend begamob)

Fecha: 2026-12-13

## Intención y por qué
Replicar, como **plugin de Kino con pantalla propia** (`capabilities: ["screen"]`), la app "Chat AI"
(`com.chatbot.ai.aichat.openaibot.chat`) que reverseamos: que se vea lo más parecido posible y que
chatee usando el **backend begamob** que crackeamos (porteado a `kino.fetch` + `kino.crypto`). Es un
experimento del usuario (que reverseó el app); no es para publicar como oficial.

## Objetivos
- **Pantalla de bienvenida/donación** (patrón del plugin MegaVideo): se muestra la primera vez, invita a
  apoyar (Ko-fi / Cafecito, QR en TV) y tiene "Ingresar"; apoyar es voluntario. Marca `supporter` en
  `kino.storage` y pasa al Chat.
- **Pantalla Chat** fiel: selector de modelos (Gemini 2.0, GPT-4o, GPT-4o mini, DeepSeek), burbujas
  usuario/asistente, input abajo con botón enviar, estado "escribiendo…", y las **preguntas de
  seguimiento** (follow-ups) tras cada respuesta del bot (tocarlas manda esa pregunta).
- **Pantalla Assistant**: categorías de plantillas de prompt (Social, Email, Business & Marketing,
  Education…) que al tocar inician un chat con ese prompt.
- Barra inferior con 2 pestañas (Chat / Assistant), al estilo del app.
- Backend begamob porteado: `chatCustom` + `suggestChatQuestion`, JWT HS256 autofirmado **con el secreto
  leído del Vault de Kino** (no hardcodeado).

## No-objetivos
- **AI Art** (`generate_art`): fuera (da 400, gateado server-side incluso en el app). Decisión del usuario.
- **Imagen / visión**: fuera. El SDK de `screen` no ofrece selector de galería que devuelva base64 al
  plugin; no hay forma de subir una foto. (Si Kino añade un picker, se suma después.)
- Publicación/monetización. No shippear como plugin oficial.

## Anti-objetivos
- Que quede un cascarón que no chatea. Si el chat de texto no funciona de punta a punta, es un fracaso.
- Romper el modelo de Kino (nada de WebView del app real embebido).

## Restricciones (del SDK de Kino)
- **apiVersion 28** (Kino ≥ 0.9.90): es la que trae `vault`; cubre también `screen` (≥14). Es "la última".
  capabilities: `["screen", "vault", "identity"]`.
- **Secreto en el Vault de Kino**, no hardcodeado: `await kino.vault.get()` devuelve el objeto del plugin
  (p. ej. `{ jwtSecret: "stteam-…" }`), resuelto por Kino solo para ESTE plugin firmado y solo para una
  persona del grupo de Kino (gated por `identity`). Se llama **dentro de un `screenEvent`** iniciado por la
  persona (nunca en jobs/timers). Se **cachea ~1 h** en `kino.storage` (cada `get()` es ida/vuelta + chequeo
  de membresía). Errores a manejar: `not_member` (→ botón unirse al grupo), `not_found` (secreto sin
  registrar), `rate_limited`/`not_available` (→ reintentar). **Implica**: el chat solo funciona para
  miembros del grupo con el secreto registrado; sin vault no hay JWT.
- El `state` de la pantalla viaja en cada llamada, tope **64 KB** → el historial va en `kino.storage`
  (ids/convId en el state).
- Una llamada de pantalla tiene **20 s**; begamob responde ~1–7 s (ok).
- JWT HS256 con `kino.crypto.hmac("sha256", vaultSecret, signingInput, {outputEncoding:"base64"})`;
  el base64url de header/payload se arma en JS (o `kino.crypto.convert`).
- `hosts`/`fetchHosts`: declarar `chatapi.begamob.com`.
- Imagen grande → 400 en begamob; no aplica (sin imagen).
- Todo lo que responde la IA es poco confiable: validar antes de dibujar.

## Enfoques considerados
- **A — Plugin `screen` nativo (ELEGIDO).** UI declarativa de Kino (Scaffold/AppBar/ListView/TextField/
  DropdownButton/NavigationBar). Fiel, estable, dentro del modelo de Kino.
- **B — WebView del app real embebido.** No es el modelo de plugins de Kino; descartado.
- **C — Capability `ai` nativa de Kino** en vez de begamob. Sancionada y estable, pero modelos/
  comportamiento distintos → menos réplica. **Descartada por el usuario** (quiere fiel a begamob).

## El "cómo" decidido
- **Secreto/Vault** (`src/vault.js`): `getSecret()` lee `kino.storage` (cache ~1h); si no, `await kino.vault.get()`,
  cachea y devuelve `{ jwtSecret, ... }`. Propaga el `code` de error (`not_member`/`not_found`/…) para que la
  pantalla muestre el estado. (El usuario registra el secreto en el Vault para el scope `(pluginId, author)`.)
- **Pantalla de bienvenida/donación** (`src/welcome.js`, patrón de `megavideo/src/paywall.js`): `Scaffold` con
  título/pitch, `Card` con botones **Ko-fi/Cafecito** (links de xuperplugins) y "Ingresar"; variante TV con
  `QrImage`. `isSupporter()`/`enter()` en `kino.storage`. Es la primera pantalla; "Ingresar" pasa al Chat.
- **Backend** (`src/api.js`): módulo con
  - `deviceId`/`userId` generados una vez con `kino.crypto.uuid()`/`randomBytes` y guardados en `kino.storage`.
  - `mintJwt(secret)`: header `{alg:HS256,typ:JWT}`, payload `{iat(ms), exp(s=iat/1000+900), bundleId, os, versionApp}`,
    firma HMAC-SHA256 con el **secreto del Vault**, base64url.
  - `chat(prompt, model, history)`: `POST https://chatapi.begamob.com/api/v2/chatCustom`, headers
    `user-header` + `authorization: Bearer <jwt>`; body `{max_tokens, messages:[…], model}`; las respuestas
    previas del bot se reenvían con rol `system`.
  - `suggest(answerText, model)`: `POST …/api/v1/suggestChatQuestion` → lista de follow-ups.
- **Modelos**: `{Gemini 2.0: "gemini-2.0-flash", GPT-4o: "gpt-4o", GPT-4o mini: "gpt-4o-mini", DeepSeek AI: "deepseek"}`.
- **Pantalla Chat** (`screen` + `screenEvent`): `Scaffold` → `AppBar` (título "AI Chatbot" + `DropdownButton`
  de modelos) · body `ListView` de burbujas (`Row`+`Card`/`Container`+`Text`, usuario a la derecha, bot a la
  izquierda con avatar) · `Skeleton`/"escribiendo…" mientras espera · bajo la última respuesta, los follow-ups
  como `Chips`/`ListTile`s · abajo una fila `TextField` + botón enviar. `NavigationBar` con Chat/Assistant.
- **Estado**: `state = {tab, convId, model, pending}`; el historial (mensajes) y los follow-ups en `kino.storage`
  por `convId`; `screen()` lo lee y dibuja. Enviar: `screenEvent` guarda el mensaje del usuario, marca `pending`,
  re-dibuja, llama `chat()`, guarda respuesta, llama `suggest()`, re-dibuja.
- **Pantalla Assistant**: lista de categorías (curadas localmente: Social, Email, Business & Marketing,
  Education, …) cada una con prompts de ejemplo; tocar un prompt → cambia a Chat e inicia con ese texto.
- **Estructura**: `src/` (api.js, chat.js, assistant.js, ui helpers) → `npm run build` → `plugin.js`
  (un archivo), con el SDK de plugins de Kino. Pruebas del backend (mint JWT reproducible, parseo de respuestas)
  con el kit local (`sdk/run.mjs`, `createKino`).

## Lo que queda al constructor
- Nombres exactos de iconos de Kino y estilos/colores para acercar el look (burbujas, avatar robot, dropdown).
- apiVersion exacta (la última del `contract.json`) y firma/empaquetado del plugin.
- Texto de las plantillas del Assistant (curadas, inspiradas en las categorías del app).
- Afinar el formato del `user-header`/`deviceId` si begamob valida algo más.

## Verificación mínima
- Test puro: `mintJwt()` reproduce la firma de un token capturado (vector `stteam-…` → firma conocida).
- Test de `chat()`/`suggest()` con `kino.fetch` imitado (respuestas capturadas) → parsea `choices[0].message.content`
  y la lista de follow-ups.
- Humo en Kino: enviar "hola" con cada modelo responde; tocar un follow-up manda la pregunta.
