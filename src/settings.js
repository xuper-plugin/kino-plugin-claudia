// Configuración tab: default model, live replies, movie cards, wiping the conversations and supporting ClaudIA.
import { MODEL_LABELS } from "./api.js";
import { KOFI, CAFECITO } from "./welcome.js";
import { isImmersive, topSpace } from "./ui.js";

const twin = (es, en) => ({ text: es, textEn: en });
// Both default on; only "off" is stored.
export const streamOn = () => kino.storage.get("set:stream") !== "off";
export const cardsOn = () => kino.storage.get("set:cards") !== "off";
// The auxiliary engine: "auto" (Kilo decides fast, begamob writes, each backs the other up), "begamob" (never Kilo), "kilo".
export const ENGINES = ["auto", "begamob", "kilo"];
export const engineOf = () => { const e = kino.storage.get("set:engine"); return ENGINES.includes(e) ? e : "auto"; };
export const setEngine = (e) => (e === "auto" || !ENGINES.includes(e) ? kino.storage.remove("set:engine") : kino.storage.set("set:engine", e));
export const setFlag = (name, on) => (on ? kino.storage.remove("set:" + name) : kino.storage.set("set:" + name, "off"));

const group = (key, es, en, children) => ({ type: "Card", key, variant: "filled", radius: "large", padding: 16, fill: true, children: [
  { type: "Column", key: key + "-c", gap: 12, children: [{ type: "Text", key: key + "-t", style: "h5", bold: true, ...twin(es, en) }, ...children] },
] });

export function settingsView(state, ctx = {}) {
  const children = [
    ...(isImmersive(ctx) ? [topSpace(ctx, "set-top")] : []),
    { type: "Text", key: "set-h", style: "h3", bold: true, padding: { x: 4, y: 8 }, ...twin("Configuración", "Settings") },
    group("set-model", "Modelo", "Model", [
      { type: "RadioGroup", key: "setModel", value: state.model, onChanged: { event: "model" }, options: MODEL_LABELS.map((l) => ({ value: l, label: l })) },
    ]),
    group("set-reply", "Respuestas", "Replies", [
      { type: "Switch", key: "setStream", value: streamOn(), labelText: "Respuesta en vivo", labelTextEn: "Live replies",
        hintText: "Con GPT-4o y GPT-4o mini ves la respuesta mientras llega.", hintTextEn: "With GPT-4o and GPT-4o mini you see the reply as it arrives.", onChanged: { event: "setStream" } },
      { type: "Switch", key: "setCards", value: cardsOn(), labelText: "Tarjetas de películas", labelTextEn: "Movie cards",
        hintText: "Muestra póster, año y nota de lo que recomienda.", hintTextEn: "Shows poster, year and rating of what it recommends.", onChanged: { event: "setCards" } },
    ]),
    ...(kino.ai && kino.ai.tools === true ? [group("set-engine", "Motor auxiliar", "Helper engine", [
      { type: "Text", key: "set-engine-t", color: "muted", ...twin("Kilo son modelos gratis de Kino: deciden rápido qué buscar. ClaudIA escribe las respuestas.", "Kilo are Kino's free models: they quickly decide what to look up. ClaudIA writes the replies.") },
      { type: "RadioGroup", key: "setEngine", value: engineOf(), onChanged: { event: "setEngine" }, options: [
        { value: "auto", label: "Automático (recomendado)", labelEn: "Automatic (recommended)" },
        { value: "begamob", label: "Solo ClaudIA, sin Kilo", labelEn: "ClaudIA only, no Kilo" },
        { value: "kilo", label: "Solo Kilo", labelEn: "Kilo only" },
      ] },
    ])] : []),
    group("set-data", "Datos", "Data", [
      { type: "Button", variant: "secondary", key: "set-del", icon: "delete", labelText: "Borrar todas las conversaciones", labelTextEn: "Delete all conversations", onPressed: { ui: [{ open: "set-del-dlg" }] } },
      { type: "AlertDialog", key: "set-del-dlg", title: "¿Borrar todas las conversaciones?", titleEn: "Delete all conversations?",
        children: [{ type: "Text", key: "set-del-t", ...twin("No se puede deshacer.", "This can't be undone.") }],
        buttons: [{ label: "Cancelar", labelEn: "Cancel" }, { label: "Borrar", labelEn: "Delete", event: "delAll", variant: "primary" }] },
    ]),
    group("set-support", "Apoyar ClaudIA", "Support ClaudIA", [
      { type: "Text", key: "set-sup-t", color: "muted", ...twin("Si ClaudIA te sirve, con lo que quieras nos ayudas a mantenerla viva.", "If ClaudIA helps you, anything you give keeps it alive.") },
      { type: "Row", key: "set-sup-r", gap: 8, wrap: true, children: [
        { type: "Button", variant: "secondary", key: "set-kofi", labelText: "☕ Ko-fi", onPressed: { go: { url: { href: KOFI } } } },
        { type: "Button", variant: "secondary", key: "set-cafecito", labelText: "☕ Cafecito", onPressed: { go: { url: { href: CAFECITO } } } },
      ] },
    ]),
  ];
  return { body: { type: "SingleChildScrollView", key: "set-scroll", children: [{ type: "Column", key: "set-col", gap: 12, padding: { x: 12, y: 8 }, children }] } };
}
