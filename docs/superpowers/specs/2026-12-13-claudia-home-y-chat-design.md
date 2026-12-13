# ClaudIA 0.4.0 — Home y chat al estilo de la app original

**Por qué:** el usuario quiere que el plugin se parezca a la app de chat original (capturas del 2026-12-13): un Home con
categorías, sugerencias y conversaciones recientes, y un chat limpio con acciones bajo la respuesta. Aprobado con iconos
propios y efecto de escritura.

## Home (primera pantalla)
- Arriba: modelo con ▾ (menú de 4 modelos) a la izquierda; ☰ a la derecha abre el historial completo.
- «¿En qué te ayudo hoy?» grande; campo de pregunta tipo píldora con enviar: al enviar abre el chat (route push) con
  una conversación nueva y esa pregunta.
- Chips horizontales de categorías con iconos propios de color (Social, Email, Negocios, Educación, Escritura, Vida
  diaria): tocar abre sus plantillas (prellenan el campo del chat).
- «Sugerencias para ti»: 2 tarjetas fijas (Mejorar un texto, Explícame algo fácil) que abren el chat.
- «Recientes» + «Ver más»: cuadrícula de 2 columnas con las últimas conversaciones (título = primera pregunta, vista
  previa = última respuesta); tocar abre esa conversación.
- Barra inferior: Chat / Asistente (sin AI Art).

## Chat (route aparte; Atrás vuelve al Home)
- Encabezado: ← · «ClaudIA» · píldora del modelo ▾ · ✎ nuevo chat.
- Vacío: icono del modelo, «¡<modelo> ya está activo!» + una línea por modelo, tira horizontal de tarjetas de inicio
  (título en negrita + subtítulo).
- Separador de fecha con hora de Kino (`time`, `clock`) cuando cambia el día o pasan >30 min.
- Usuario: burbuja gris a la derecha. Bot: avatar + «ClaudIA» + ⋮ (copiar/compartir), texto plano sin burbuja.
- Bajo la última respuesta: chips Regenerar / Copiar / Compartir. Sugerencia en tarjeta gris con ›, en el idioma.
- Entrada: campo con contador /5000 y botón enviar grande con `loading` mientras espera.
- Dos fases como 0.3.x (mensaje al instante + «escribiendo…»; respuesta por tic; sugerencias en otro tic).
- Efecto de escritura: al llegar la respuesta se revela por frases en tics de 1 s con `animate` en la caja.
  Preparado para enchufar streaming real cuando Kino lo soporte.

## Datos
- Varias conversaciones: índice + una clave por conversación; máximo 20 conversaciones de 40 mensajes.
  Requiere la capacidad `storageLarge`.

## Iconos propios
PNG generados por un script del repo a partir de iconos de licencia libre (sin logos de marcas), servidos desde el
repositorio y usados con `Image`/avatar.

## Fuera de alcance
Subir imagen o archivo, micrófono, AI Art (servidor bloqueado), streaming real (proyecto aparte en kino-app).
