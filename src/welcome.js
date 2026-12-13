// ClaudIA's welcome: a voluntary invitation to support (Ko-fi or Cafecito). "Ingresar" stores kino.storage "supporter" = { at }.
import { isEs } from "./strings.js";

export const KOFI = "https://ko-fi.com/xuperplugins";
export const CAFECITO = "https://cafecito.app/xuperpluginx";

export const isSupporter = () => { try { return !!kino.storage.get("supporter"); } catch { return false; } };
export const enter = () => kino.storage.set("supporter", JSON.stringify({ at: Date.now() }));

const T = {
  es: {
    title: "Bienvenido a ClaudIA",
    body: "ClaudIA es un asistente de inteligencia artificial dentro de Kino: pregunta, conversa y pide ayuda con lo que quieras. Mantenerlo funcionando cuesta dinero cada mes.",
    pitch: "Apoyar es voluntario: si ClaudIA te sirve, con lo que quieras, desde 1 dólar, nos ayudas a mantenerlo vivo para ti y para todos.",
    support: "¿Quieres apoyar?",
    kofi: "☕ Apoyar en Ko-fi", cafecito: "☕ Apoyar en Cafecito", scan: "O escanea el código con tu celular:",
    enter: "Ingresar", enterHint: "Puedes entrar ahora, apoyes o no.",
  },
  en: {
    title: "Welcome to ClaudIA",
    body: "ClaudIA is an AI assistant inside Kino: ask questions, chat and get help with anything. Keeping it running costs money every month.",
    pitch: "Support is voluntary: if ClaudIA is useful to you, any amount from 1 dollar helps keep it alive for you and everyone.",
    support: "Want to support?",
    kofi: "☕ Support on Ko-fi", cafecito: "☕ Support on Cafecito", scan: "Or scan the code with your phone:",
    enter: "Enter", enterHint: "You can come in now, whether you support or not.",
  },
};

/** The welcome screen (pure view): phone and TV, D-pad friendly (every action is a button; the page scrolls). */
export function welcomeView(ctx) {
  const tv = ctx && ctx.device === "tv";
  const w = isEs() ? T.es : T.en;
  const pitch = { type: "Text", key: "pwPitch", style: "p", textAlign: "center", text: T.es.pitch, textEn: T.en.pitch };
  const support = { type: "Text", key: "pwSupport", style: "h4", bold: true, textAlign: "center", text: T.es.support, textEn: T.en.support };
  const tvKids = [
    support, pitch,
    { type: "ElevatedButton", key: "pwEnter", autofocus: true, labelText: T.es.enter, labelTextEn: T.en.enter, onPressed: "pwEnter" },
    { type: "Text", key: "pwScan", style: "caption", color: "muted", textAlign: "center", text: w.scan },
    { type: "Row", key: "pwQrs", mainAxisAlignment: "center", gap: 24, children: [
      { type: "Column", key: "pwQrK", crossAxisAlignment: "center", gap: 4, children: [
        { type: "QrImage", key: "pwQr", value: KOFI, size: "large" },
        { type: "Text", key: "pwUrl", style: "caption", color: "muted", text: "Ko-fi" }] },
      { type: "Column", key: "pwQrC", crossAxisAlignment: "center", gap: 4, children: [
        { type: "QrImage", key: "pwQr2", value: CAFECITO, size: "large" },
        { type: "Text", key: "pwUrl2", style: "caption", color: "muted", text: "Cafecito" }] }] },
  ];
  const children = [
    { type: "Text", key: "pwTitle", style: "h2", bold: true, textAlign: "center", text: T.es.title, textEn: T.en.title },
    { type: "Text", key: "pwBody", style: "p", textAlign: "center", text: T.es.body, textEn: T.en.body },
    { type: "Card", key: "pwSupportCard", variant: "outlined", children: [{ type: "Column", key: "pwSupportIn", padding: 16, gap: 12, crossAxisAlignment: "center", children: [
      support, pitch,
      { type: "ElevatedButton", key: "pwKofi", labelText: T.es.kofi, labelTextEn: T.en.kofi, onPressed: "pwKofi" },
      { type: "ElevatedButton", key: "pwCafecito", labelText: T.es.cafecito, labelTextEn: T.en.cafecito, onPressed: "pwCafecito" },
    ] }] },
    { type: "ElevatedButton", key: "pwEnter", labelText: T.es.enter, labelTextEn: T.en.enter, onPressed: "pwEnter" },
    { type: "Text", key: "pwEnterHint", style: "caption", color: "muted", textAlign: "center", text: T.es.enterHint, textEn: T.en.enterHint },
  ];
  return { type: "Scaffold",
    appBar: { type: "AppBar", title: "ClaudIA", dense: true },
    body: { type: "SingleChildScrollView", key: "welcome", children: [{ type: "Column", key: "pwCol", crossAxisAlignment: "center", padding: 24, gap: 16, children: tv ? tvKids : children }] } };
}
