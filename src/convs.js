// Several conversations: an index ("convs": [{id,title,preview,updatedAt}]) plus one key per conversation ("conv:<id>").
export const MAX_CONVS = 20;
export const MAX_MSGS = 40;
const IDX = "convs";
const key = (id) => "conv:" + id;

const read = (k) => {
  let d = kino.storage.get(k);
  if (typeof d === "string") { try { d = JSON.parse(d); } catch (e) { d = null; } }
  return d;
};
const cut = (s, n) => { s = String(s).replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const index = () => { const i = read(IDX); return Array.isArray(i) ? i : []; };
export const newId = () => "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

function put(id, data, updatedAt) {
  const messages = data.messages.slice(-MAX_MSGS);
  kino.storage.set(key(id), JSON.stringify({ ...data, messages }));
  if (!messages.length) return;
  const old = index().find((e) => e.id === id);
  const firstUser = messages.find((m) => m.role === "user");
  const lastBot = [...messages].reverse().find((m) => m.role === "bot" && !m.error);
  const entry = { id, title: (old && old.title) || cut(firstUser ? firstUser.text : "…", 40), preview: lastBot ? cut(lastBot.text, 80) : "", updatedAt };
  const list = [entry, ...index().filter((e) => e.id !== id)].sort((a, b) => b.updatedAt - a.updatedAt);
  for (const e of list.splice(MAX_CONVS)) kino.storage.remove(key(e.id));
  kino.storage.set(IDX, JSON.stringify(list));
}

export const convStore = {
  load(id) {
    const d = read(key(id));
    return { messages: (d && Array.isArray(d.messages) && d.messages) || [], suggests: (d && Array.isArray(d.suggests) && d.suggests) || [] };
  },
  save(id, data) { put(id, data, Date.now()); },
};

// The old single conversation "conv:main" becomes one more entry of the index (once: it is in the index afterwards).
export function migrate() {
  if (index().some((e) => e.id === "main")) return;
  const d = convStore.load("main");
  if (d.messages.length) put("main", d, (d.messages[d.messages.length - 1].at) || Date.now());
}

export function listConvs() {
  migrate();
  return index().sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Every conversation and the index, gone (Configuración's "Borrar conversaciones"). */
export function clearConvs() {
  for (const e of index()) kino.storage.remove(key(e.id));
  kino.storage.remove(key("main"));
  kino.storage.remove(IDX);
}
