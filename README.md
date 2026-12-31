# ClaudIA

Asistente de chat con inteligencia artificial que vive dentro de [Kino](https://kinotvapp.github.io/kino-plugins/). Está pensada para cine, series y anime: recomienda, explica finales, busca en TMDB y muestra fichas con póster que se abren en la página del título de Kino, con todas las fuentes que tenga la persona.

- **Instalar en Kino:** Plugins → Agregar plugins → **+** (en la TV, Ajustes → Plugins → +) → escribe `xuper-plugin/kino-plugin-claudia` (sin `@rama`: la llave sellada del vault solo vale desde `main`).
- **Modelos:** Gemini 2.0, GPT-4o, GPT-4o mini y DeepSeek AI. Con GPT-4o y GPT-4o mini la respuesta llega en vivo (streaming) en un Kino que lo soporte.
- **Dos motores:** las respuestas las escribe la IA principal de ClaudIA; Kilo (modelos gratis de Kino con herramientas reales) decide rápido qué buscar y responde si la principal falla. En Configuración → Motor auxiliar eliges Automático, Solo ClaudIA o Solo Kilo (aparece en un Kino con `kino.ai.tools`).
- **Fichas reales:** mientras la respuesta se escribe, ClaudIA busca en paralelo en TMDB (con la llave de Kino) lo que corresponda: títulos concretos, recomendaciones por género o año, o tendencias de la semana.

- **Dónde ver y reproducir:** cada tarjeta dice en qué plugin instalado está el título («En Latino») preguntando a los plugins que abren la puerta `catalog`. «Ver» abre la página del título en Kino con todas tus fuentes; en una serie que tiene un plugin, «Ep. 1» reproduce su primer capítulo ahí mismo (si ese plugin no lo tiene, Kino abre la serie en él).
- **Enlaces que se reproducen:** pega en el chat el enlace de un video (por ejemplo de un servidor como ok.ru o streamtape) y ClaudIA muestra «Reproducir». Kino se lo entrega a [Kino Resolver](https://github.com/xuper-plugin/kino-plugin-kino-resolver), que encuentra el video, y lo reproduce. ClaudIA instala Kino Resolver junto con ella; si falta, la tarjeta ofrece instalarlo.

## Qué trae

- **Chat:** respuestas en vivo, sugerencias para seguir la conversación, Regenerar, Copiar y Compartir como imagen; el «+» de la barra abre una conversación nueva o el historial.
- **Inicio:** preguntas por categoría (Qué ver, Películas, Series, Anime…), sugerencias y tus conversaciones recientes. La primera vez, en un teléfono, ClaudIA ofrece agregarse a la pantalla de inicio de Android (Kino pide la confirmación del lanzador).
- **Asistente:** plantillas de preguntas listas por tema.
- **Configuración:** el modelo, la respuesta en vivo, las tarjetas de películas, el motor auxiliar (Kilo), borrar todas las conversaciones y apoyar a ClaudIA.
- **Permisos que pide:** su llave sellada en el vault de Kino (identidad), `storageLarge` para las conversaciones, la IA de Kino (`ai`, para Kilo) y `resolve` para reproducir enlaces. Se conecta solo a su servicio de IA; TMDB y Kilo los pone Kino.
- **Necesita:** Kino 0.9.97 o más nuevo para el streaming y la llave automática; Kino 0.9.98 para Kilo con herramientas. En uno anterior funciona con la IA principal.

## ClaudIA como la IA de Kino

Desde Kino 1.2.0, con ClaudIA instalada, Kinobot, «Para ti», las curiosidades y lo que otros plugins le piden a la IA de Kino los responde ClaudIA (capacidad `aiProvider`, export `aiAnswer` en `src/provider.js`). La persona lo aprueba al instalar o actualizar y lo puede apagar en Ajustes → ClaudIA → «IA de Kino». Responde en vivo con GPT-4o mini, o con GPT-4o si es el modelo elegido. Lo que pide herramientas, y cualquier fallo, lo resuelve la IA de Kino.

## Para otros plugins: la puerta `ai`

ClaudIA abre una puerta del protocolo entre plugins de Kino. Cualquier plugin puede pedirle una respuesta de IA sin manejar llaves ni servidores: Kino hace la llamada a través de ClaudIA y te devuelve el texto.

### 1. Declara que la usas

En tu `kino-plugin.json`:

```json
{
  "apiVersion": 20,
  "consumes": {
    "claudia": { "repo": "xuper-plugin/kino-plugin-claudia", "door": "ai", "calls": ["models", "ask", "askJson", "askStream", "discover", "recommend", "agent"] }
  },
  "recommends": ["xuper-plugin/kino-plugin-claudia"]
}
```

`claudia` es el alias con el que la llamas desde tu código; puedes poner otro. `recommends` hace que Kino ofrezca instalar ClaudIA si la persona no la tiene.

**Para que ClaudIA se instale junto con tu plugin** (sin un segundo paso), ponla también en `bundles`:

```json
"bundles": ["xuper-plugin/kino-plugin-claudia"]
```

La pantalla de instalación de tu plugin dice entonces «También instala ClaudIA, de xuper-plugin, con estos permisos:» y un solo «Instalar» deja los dos. Desde Kino 0.9.98 vale para cualquier autor (antes, solo el mismo autor de GitHub) y también en las actualizaciones; en un Kino anterior, `recommends` y `go.installPlugin` siguen ofreciendo instalarla.

### 2. Llámala

```js
export async function screenEvent({ name, state = {} }) {
  if (name === "resumir") {
    try {
      const { text, model } = await kino.plugins.call("claudia", "ask", {
        prompt: "Resume en dos frases de qué trata Dune (2021).",
        model: "GPT-4o mini",
      });
      return { state: { ...state, resumen: text } };
    } catch (e) {
      // e.code: provider_missing (ClaudIA no está instalada), timeout, rate_limited, bad_input, provider_failed...
      if (e.code === "provider_missing") return { go: { installPlugin: { repo: "xuper-plugin/kino-plugin-claudia" } } };
      return { toast: "ClaudIA no pudo responder ahora." };
    }
  }
  return null;
}
```

### Las llamadas

Declara en `calls` solo las que uses (por ejemplo `["ask", "discover"]`). `discover` y `recommend` responden en el idioma de Kino de la persona; en `ask` y `askJson` lo eliges con `language` o `system`.

#### `models`: qué modelos hay

Sin entrada. Devuelve `{ models, default }`: cada modelo con `name` (lo que pasas en `model`), `id`, `engine` (`begamob` o `kilo`), `default`, `stream` (si responde en vivo en el chat de ClaudIA), `speed` (`rápido`, `medio`, `lento`) y `note` (para qué sirve).

```js
const { models } = await kino.plugins.call("claudia", "models");
```

#### El parámetro `engine` (en `ask`, `askJson`, `discover` y `recommend`)

- `"auto"` (por defecto): la IA principal responde y Kilo la respalda si falla; en `discover`, Kilo elige la búsqueda (más rápido) y la principal queda de respaldo.
- `"begamob"`: nunca usa Kilo.
- `"kilo"`: Kilo primero (o pasa `model: "Kilo"`), con la principal de respaldo.

Kilo solo existe en un Kino con `kino.ai.tools`; sin él, `auto` y `kilo` usan la principal. Si Kilo está limitado, ClaudIA lo deja descansar el tiempo que diga Kino y sigue con la principal.

#### `ask`: una respuesta

| Entrada | Tipo | Qué es |
| --- | --- | --- |
| `prompt` | string, obligatorio | Lo que le preguntas. |
| `system` | string | Instrucciones de sistema: el rol, el formato o el tono. |
| `model` | string | Uno de los de `models`: `"Gemini 2.0"` (por defecto), `"GPT-4o"`, `"GPT-4o mini"`, `"DeepSeek AI"`. Otro valor da `bad_input`. |
| `history` | `{ role, text }[]` | La conversación anterior (`role`: `"user"` o `"bot"`); se usan los últimos 20. |
| `temperature` | number, 0 a 2 | Más alto, más creativo. |
| `topP` | number, 0 a 1 | Muestreo por núcleo. |
| `maxTokens` | entero, 16 a 2000 | Largo máximo de la respuesta (1250 si no lo pasas). |
| `language` | string | Código de dos letras (`es`, `en`, `pt`...) del idioma de la respuesta. |
| `plain` | boolean | `true`: texto plano, sin markdown. |
| `json` | boolean | `true` pide un objeto JSON (para algo más cómodo, usa `askJson`). |

Devuelve `{ text, model }`.

#### `askJson`: datos estructurados

Las mismas entradas que `ask` (sin `json`), más `schema`: la forma que quieres, en texto (por ejemplo `'{"genero": "string", "edad": "number"}'`). Por defecto usa `GPT-4o mini`. Devuelve `{ json, model }`: `json` es texto que ClaudIA ya comprobó que se puede leer; si el modelo devuelve algo inválido, reintenta una vez.

```js
const { json } = await kino.plugins.call("claudia", "askJson", {
  prompt: "Clasifica este título: «El conjuro 2»",
  schema: '{"genero": "string", "apto_para_ninos": "boolean"}',
});
const datos = JSON.parse(json);
```

#### `discover`: títulos reales a partir de un pedido en palabras

| Entrada | Tipo | Qué es |
| --- | --- | --- |
| `query` | string, obligatorio | Lo que buscas: "comedias de los 90 para ver en familia", "lo más visto esta semana", "Dune". |
| `count` | entero, 1 a 20 | Cuántos títulos (8 si no lo pasas). |

Devuelve `{ items, search }`. `search` dice qué búsqueda eligió (`buscar`, `descubrir` o `tendencias`). Cada elemento de `items` trae `tmdb`, `kind` (`movie` o `series`), `title`, `year`, `poster`, `rating` y `overview`, y se abre en la página del título de Kino con `go: { titleByIds: { tmdb, kind, title, year } }`.

#### `recommend`: recomendaciones según lo que vio

| Entrada | Tipo | Qué es |
| --- | --- | --- |
| `watched` | `{ title, year?, kind? }[]` | Lo que la persona vio (se usan 30). |
| `query` | string | Qué tiene ganas de ver ("algo corto y divertido"). Hace falta `watched`, `query` o los dos. |
| `kind` | string | `movie` o `series`; sin él, de los dos. |
| `count` | entero, 1 a 20 | Cuántas (6 si no lo pasas). |

Devuelve `{ items }`, con los mismos campos que `discover` más `reason`: por qué se lo recomienda, en una frase. Solo vuelven los títulos que se encontraron en TMDB.

#### `agent`: un agente con herramientas (tool calling)

Necesita Kilo (un Kino con `kino.ai.tools`); si no está, responde `unavailable`.

| Entrada | Tipo | Qué es |
| --- | --- | --- |
| `prompt` o `messages` | string / `{ role, content, toolCallId?, toolCalls? }[]` | El pedido, o la conversación con los resultados de tus herramientas (`role: "tool"` y su `toolCallId`). |
| `tools` | `{ name, description?, parameters }[]` | Tus herramientas; `parameters` es un JSON Schema **en texto** (`JSON.stringify(schema)`). Hasta 12. |
| `builtin` | string[] | `["tmdb"]` activa las herramientas de ClaudIA (buscar en TMDB, descubrir por género o año, tendencias): ClaudIA las ejecuta sola, hasta 3 rondas. |
| `system` | string | Instrucciones. |
| `toolChoice` | string | `auto` (por defecto), `none` o `required`. |

Devuelve `{ text, toolCalls, model, cards }`: si `toolCalls` trae llamadas a TUS herramientas, ejecútalas y vuelve a llamar con sus resultados en `messages`; `cards` son los títulos de TMDB que encontró con `builtin`.

```js
const tools = [{ name: "agregar_a_lista", description: "Guarda un título en la lista de la persona", parameters: JSON.stringify({ type: "object", properties: { tmdb: { type: "integer" } }, required: ["tmdb"] }) }];
let r = await kino.plugins.call("claudia", "agent", { prompt: "Busca la película más vista de la semana y guárdala", tools, builtin: ["tmdb"] });
for (const c of r.toolCalls) { /* ejecuta c.name con JSON.parse(c.arguments) y responde con { role: "tool", toolCallId: c.id, content } */ }
```

#### `askStream`: la respuesta en vivo (Kino 0.9.99)

La misma entrada que `ask` (sin `json` ni `engine`), pero tu pantalla ve el texto mientras llega. No se llama con `kino.plugins.call`: la respuesta de un toque o de un envío de tu pantalla lleva `stream` con `door`, y Kino hace la petición por ClaudIA y pinta el texto en el `Text` con esa `key`. Tu plugin nunca ve la petición ni la llave. Solo con `"GPT-4o"` o `"GPT-4o mini"` (el de por defecto); otro modelo da `bad_input`.

Declara `"askStream"` en tus `calls`. Úsala solo si `ctx.caps` incluye `"doorStream"` (Kino 0.9.99 o más nuevo); si no, usa `ask`.

```js
// En screenEvent, al enviar la pregunta:
if ((ctx.caps || []).includes("doorStream"))
  return { state, stream: { key: "respuesta", door: { alias: "claudia", call: "askStream", arg: { prompt: value } }, done: "listo" } };
// ...y en el evento "listo" llega { key, text, error?, status? }: guarda text; con error, usa ask como respaldo.
```

### Límites y consejos

- **Tiempo:** Kino corta cada llamada entre plugins a los 10 s. Para respuestas rápidas usa `GPT-4o mini` o `Gemini 2.0`, pide respuestas cortas (`maxTokens`) y evita `DeepSeek AI`, que es el más lento. `discover` y `recommend` ya usan el modelo rápido.
- **Errores:** Kino solo le pasa al consumidor códigos genéricos (`provider_failed`, `timeout`, `rate_limited`, `provider_missing`, `bad_input`). Ten siempre un mensaje de respaldo.
- **Primera vez:** ClaudIA necesita su llave del vault. Desde Kino 0.9.97 la valida sola al instalarse y la renueva automáticamente. En un Kino anterior, la persona tiene que abrir ClaudIA una vez antes de que la puerta responda.
- **Streaming:** desde Kino 0.9.99, `askStream` da la respuesta en vivo en tu pantalla. Las demás llamadas responden con el texto completo de una vez. En un Kino anterior `askStream` no existe y ClaudIA funciona igual con el resto de las llamadas.
- **Privacidad:** lo que mandas en `prompt`, `system` e `history` va al servicio de IA que usa ClaudIA. No mandes datos personales de la persona sin que ella lo sepa.

## Desarrollo

```bash
npm install
npm test          # build + pruebas (incluye el kit de Kino en teléfono, TV y pantalla inmersiva)
npm run validate  # reglas del contrato de Kino y firma
```

- `src/`: el código fuente; `plugin.js` se genera con `npm run build`. No lo edites a mano.
- Firma: `node sdk/seal.mjs --sign --repo xuper-plugin/kino-plugin-claudia --key <llave del autor>` después de cualquier cambio en `plugin.js` o en la versión.
- La llave del servicio de IA vive en el vault de Kino, sellada para este repositorio. Nunca va en el código: `.kino-vault.json` está en `.gitignore`.
