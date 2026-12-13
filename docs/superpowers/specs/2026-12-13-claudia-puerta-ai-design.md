# ClaudIA — puerta `ai` del protocolo entre plugins

**Por qué:** que otros plugins de Kino le pregunten a ClaudIA a través de Kino (protocolo apiVersion 20), sin copiar su
código ni su secreto. ClaudIA es el proveedor.

## Enfoques considerados
- **Una llamada `ask` con `model` e `history` opcionales (elegido).** Cubre pregunta suelta y conversación.
- Una llamada por modelo: innecesario, basta el parámetro.
- Flujos: una IA responde a pedido, no publica novedades.

## Diseño (aprobado)
- Manifiesto: `provides.ai`, summary «Respuestas de IA de ClaudIA» / "AI answers from ClaudIA", llamada
  `ask`: in `{ prompt: string, system?: string, model?: string, history?: { role: string, text: string }[] }`,
  out `{ text: string, model: string }`.
- `model`: una etiqueta de `MODEL_LABELS` (por defecto la primera); otra cosa es un error de entrada.
- `history`: se recorta a los últimos 20; `system` va como primer mensaje de rol system. Sin sugerencias (10 s por llamada).
- Vault: `kino.vault.get()` no se puede llamar desde una puerta. El blob cifrado se cachea 7 días; desde una llamada de
  la persona (chat) se refresca si tiene más de 1 h; la puerta usa la caché de hasta 7 días y, sin caché, falla con un
  mensaje claro "Abre ClaudIA una vez para activarla".
- Contra aceptada: rotar el secreto tarda hasta 7 días en llegar a un aparato que no abre ClaudIA.

## Fuera de alcance
Flujos, varias puertas, streaming.
