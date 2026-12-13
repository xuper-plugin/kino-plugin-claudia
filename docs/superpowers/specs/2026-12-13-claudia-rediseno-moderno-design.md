# ClaudIA — rediseño moderno (enfoque A, inmersivo)

**Por qué:** el usuario ve la pantalla "muy fea" y pidió un diseño mucho más moderno que use lo último del SDK de Kino
(apiVersion 37). Eligió el enfoque A.

## Enfoques considerados
- **A. Inmersivo, tipo app (elegido).** `Scaffold.immersive` (apiVersion 35): sin barra de Kino, encabezado propio de
  borde a borde. Si `caps` no trae `"immersive"`, el mismo árbol sin `immersive` y sin el título propio (para no duplicar
  la barra de Kino).
- B. El mismo estilo bajo la barra compacta de Kino. Más conservador; descartado porque pide "lo más moderno".
- `kino.ai` como quinto modelo: aparcado (añade una línea de consentimiento; el usuario no lo pidió).

## Diseño
- **Encabezado** (respeta `insets.top`; deja libres ~56 dp arriba a la derecha para el Cerrar flotante de Kino): avatar
  con el logo, "ClaudIA" y debajo el modelo como botón "GPT-4o ▾" que abre un `PopupMenuButton` con los 4 modelos.
  Botón "nueva conversación" solo cuando hay mensajes.
- **Chat vacío:** logo grande, "Hola, soy ClaudIA" y "¿En qué te ayudo hoy?", y una cuadrícula 2×2 de tarjetas con
  preguntas completas (sin `[placeholders]`) que se envían al tocarlas.
- **Burbujas:** las del usuario a la derecha con `background: primaryContainer`; las del bot a la izquierda con avatar del
  logo y `background: surfaceVariant`; `radius: large`, `maxWidthFraction` 0.85. Hora con `time` (relativa, la escribe
  Kino). Bajo la del bot: copiar (`go.copy`, solo si cabe en sus límites) y compartir como imagen (`share`, solo celular).
- **Sugerencias** tras la respuesta: tarjetas compactas tocables con icono.
- **Entrada:** `TextField` con el icono de enviar dentro (`trailingIcon` / `trailingLabel` / `onTrailingTap`), sin botón
  aparte. La lista sigue con `stickToBottom` y el aviso «↓ Nuevos» de Kino.
- **Asistente:** cuadrícula de 2 columnas de tarjetas por plantilla (icono, título, 2 líneas de vista previa) agrupadas
  por categoría; tocar sigue prellenando el campo y volviendo al chat.
- **Bienvenida:** inmersiva, con el logo arriba; mismo contenido de apoyo.
- **TV:** sin `share`; todo se alcanza con el D-pad.

## Fuera de alcance
`kino.ai`, temas de la app, widget del Home, acceso directo.
