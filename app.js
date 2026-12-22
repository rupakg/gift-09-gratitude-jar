// Gratitude Jar UI. Logic is in jar.js, drawing in art.js. All state is in localStorage on this device.
import config from "./series-config.js";
import { getGift, renderHeader, renderFooter, applyGiftTheme } from "./shell.js";
import { initShare } from "./share.js";
import { prefersReducedMotion } from "./tokens/graphics.js";
import { MAX_LENGTH, MAX_NOTES, STORAGE_KEY, addNote, deleteNote, drawNote, exportText, exportFileName, loadNotes, saveNotes, clearNotes, charCount, cleanText, limitText, fillLevel, parseImportText, mergeNotes } from "./jar.js";
import { encodeJar, decodeJar, linkSizeLabel, LINK_LIMITS, PREFIX } from "./jarlink.js";
import { buildJar, renderSlips } from "./art.js";

const gift = getGift(document.documentElement.dataset.gift);
if (!gift) throw new Error("Set <html data-gift> to a gift number from series-config.json");
applyGiftTheme(gift);
renderHeader(document.getElementById("site-header"));
renderFooter(document.getElementById("site-footer"), gift);
initShare({
  button: document.getElementById("share-btn"),
  status: document.getElementById("share-status"),
  fallbackInput: document.getElementById("share-fallback"),
  title: `${gift.name} | ${config.seriesName}`,
});

const $ = (id) => document.getElementById(id);
const storage = (() => { try { return window.localStorage; } catch { return null; } })();
const noStorage = { getItem() { throw new Error("no storage"); }, setItem() { throw new Error("no storage"); }, removeItem() { throw new Error("no storage"); } };
const store = storage || noStorage;

let notes = loadNotes(store);
let lastDrawn = null;
let lastDeleted = null; // { note, index } for one-step undo
const jar = buildJar($("jar"));

function say(id, text) { $(id).textContent = text; }
function plural(n) { return `${n} ${n === 1 ? "note" : "notes"}`; }

function persist() {
  if (saveNotes(store, notes)) return true;
  say("note-status", "Your browser would not save this. Your notes are kept only until you close or reload the page. Save a text copy now.");
  return false;
}

function animate(node, keyframes, options) {
  if (prefersReducedMotion() || !node || !node.animate) return;
  node.animate(keyframes, options);
}

function renderAll({ animateNewest = false } = {}) {
  $("jar-label").textContent = notes.length === 0 ? "The jar is empty. Add your first note." : `${plural(notes.length)} in the jar`;
  const newest = renderSlips(jar.slips, notes.length, { animateNewest });
  if (newest) animate(newest, [{ transform: "translateY(-190px)", opacity: 0 }, { transform: "translateY(0)", opacity: 1 }], { duration: 650, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" });
  $("jar").style.setProperty("--fill", String(fillLevel(notes.length)));
  $("draw-btn").disabled = notes.length === 0;
  $("export-btn").disabled = notes.length === 0;
  $("copy-btn").disabled = notes.length === 0;
  $("clear-btn").disabled = notes.length === 0;
  $("send-make").disabled = notes.length === 0;
  $("send-result").hidden = true; // the notes changed, so an earlier link would be out of date
  $("all-summary").textContent = notes.length === 0 ? "No notes yet" : `Show all ${plural(notes.length)}`;
  renderList();
}

function renderList() {
  const ol = $("note-list");
  ol.textContent = "";
  // Newest first reads better on a phone; the export is oldest first.
  [...notes].reverse().forEach((n) => {
    const li = document.createElement("li");
    li.className = "note-item";
    const body = document.createElement("div");
    body.className = "note-body";
    const date = document.createElement("span");
    date.className = "note-date";
    date.textContent = n.date || "No date";
    const text = document.createElement("span");
    text.className = "note-text";
    text.textContent = n.text;
    body.append(date, text);
    const del = document.createElement("button");
    del.type = "button";
    del.className = "btn btn--ghost btn--small";
    del.textContent = "Delete";
    del.setAttribute("aria-label", `Delete note: ${n.text.slice(0, 40)}`);
    del.addEventListener("click", () => removeNote(n.id));
    li.append(body, del);
    ol.append(li);
  });
}

// Add
const ta = $("note-text");
function updateCount() {
  const c = charCount(ta.value);
  $("note-count").textContent = `${c} / ${MAX_LENGTH}`;
  $("note-count").classList.toggle("over", c > MAX_LENGTH);
  // Blank or whitespace-only text cannot be added, so the button waits until there are real words.
  $("add-btn").disabled = cleanText(ta.value) === "";
}
ta.addEventListener("input", updateCount);
updateCount();
ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); $("add-form").requestSubmit(); } });
$("add-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const r = addNote(notes, ta.value);
  if (!r.ok) {
    say("note-status", r.reason === "empty" ? "Write a few words first." : r.reason === "full" ? `The jar holds up to ${MAX_NOTES} notes. Save a copy and empty it to start fresh.` : `Please keep it to ${MAX_LENGTH} characters.`);
    if (r.reason === "too-long") ta.value = limitText(ta.value), updateCount();
    ta.focus();
    return;
  }
  notes = r.notes;
  lastDeleted = null; $("undo-btn").hidden = true;
  const saved = persist();
  ta.value = ""; updateCount();
  renderAll({ animateNewest: true });
  if (saved) say("note-status", `Added. ${plural(notes.length)} in the jar.`);
  ta.focus();
});

// Draw
$("draw-btn").addEventListener("click", () => {
  const pick = drawNote(notes, lastDrawn);
  if (!pick) return;
  lastDrawn = pick.id;
  const box = $("drawn");
  const show = () => {
    $("drawn-date").textContent = pick.date ? `From ${pick.date}` : "From an earlier day";
    $("drawn-text").textContent = pick.text;
    box.hidden = false;
    animate(box, [{ opacity: 0, transform: "translateY(14px) scale(0.97)" }, { opacity: 1, transform: "translateY(0) scale(1)" }], { duration: 520, easing: "cubic-bezier(0.32, 0.72, 0, 1)" });
    $("draw-btn").textContent = "Draw another";
  };
  // A short jar wiggle first, then the note. Under reduced motion it appears at once.
  animate($("jar"), [{ transform: "rotate(0)" }, { transform: "rotate(-4deg)" }, { transform: "rotate(3.5deg)" }, { transform: "rotate(-2deg)" }, { transform: "rotate(0)" }], { duration: 520, easing: "ease-in-out" });
  if (prefersReducedMotion()) show(); else setTimeout(show, 420);
});

// Export
function download(text, name) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
$("export-btn").addEventListener("click", () => {
  const name = exportFileName();
  download(exportText(notes), name);
  say("keep-status", `Saved ${plural(notes.length)} to ${name} (check your Downloads folder).`);
});
$("copy-btn").addEventListener("click", async () => {
  const text = exportText(notes);
  try {
    await navigator.clipboard.writeText(text);
    say("keep-status", `Copied ${plural(notes.length)} to the clipboard.`);
  } catch {
    const f = $("copy-fallback");
    f.hidden = false; f.value = text; f.focus(); f.select();
    say("keep-status", "Your browser blocked copying. The text is selected below; copy it by hand.");
  }
});

// Delete one, with one-step undo
function removeNote(id) {
  const index = notes.findIndex((n) => n.id === id);
  if (index < 0) return;
  lastDeleted = { note: notes[index], index };
  notes = deleteNote(notes, id);
  if (lastDrawn === id) { lastDrawn = null; $("drawn").hidden = true; }
  persist(); renderAll();
  say("list-status", "Note deleted.");
  $("undo-btn").hidden = false;
  $("undo-btn").focus();
}
$("undo-btn").addEventListener("click", () => {
  if (!lastDeleted) return;
  notes = [...notes.slice(0, lastDeleted.index), lastDeleted.note, ...notes.slice(lastDeleted.index)];
  lastDeleted = null; $("undo-btn").hidden = true;
  persist(); renderAll();
  say("list-status", "Note restored.");
});

// Empty the jar: two steps, no browser dialog
$("clear-btn").addEventListener("click", () => {
  $("clear-msg").textContent = `This will permanently delete ${plural(notes.length)} from this browser. Have you saved a copy?`;
  $("clear-confirm").hidden = false;
  $("clear-btn").hidden = true;
  $("clear-no").focus();
});
function closeConfirm() { $("clear-confirm").hidden = true; $("clear-btn").hidden = false; }
$("clear-no").addEventListener("click", () => { closeConfirm(); $("clear-btn").focus(); });
$("clear-yes").addEventListener("click", () => {
  notes = []; lastDrawn = null; lastDeleted = null;
  clearNotes(store);
  $("drawn").hidden = true; $("draw-btn").textContent = "Draw a note"; $("undo-btn").hidden = true;
  closeConfirm(); renderAll();
  say("list-status", "The jar is empty.");
  $("note-text").focus();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("clear-confirm").hidden) { closeConfirm(); $("clear-btn").focus(); } });

// Add notes from a text file (this app's export, or plain paragraphs). Merges; never replaces.
function importSummary(m, extra = {}) {
  const parts = [m.added > 0 ? `Added ${plural(m.added)} to your jar.` : "No new notes were added."];
  if (m.duplicates) parts.push(`${plural(m.duplicates)} already in the jar.`);
  if (m.full) parts.push(`The jar holds up to ${MAX_NOTES} notes, so ${plural(m.full)} did not fit.`);
  if (extra.tooLong) parts.push(`${plural(extra.tooLong)} longer than ${MAX_LENGTH} characters ${extra.tooLong === 1 ? "was" : "were"} skipped.`);
  return parts.join(" ");
}
const MAX_IMPORT_BYTES = 1_000_000;
$("import-btn").addEventListener("click", () => $("import-file").click());
$("import-file").addEventListener("change", async () => {
  const input = $("import-file");
  const file = input.files && input.files[0];
  input.value = "";
  if (!file) return;
  if (file.size > MAX_IMPORT_BYTES) { say("keep-status", "That file is too large (the limit is 1 MB)."); return; }
  let text;
  try { text = await file.text(); } catch { say("keep-status", "That file could not be read."); return; }
  const r = parseImportText(text);
  if (r.notes.length === 0) {
    say("keep-status", r.tooLong ? `No notes were added: ${plural(r.tooLong)} longer than ${MAX_LENGTH} characters.` : "No notes were found in that file.");
    return;
  }
  const m = mergeNotes(notes, r.notes);
  notes = m.notes; lastDeleted = null; $("undo-btn").hidden = true;
  if (m.added > 0) { persist(); renderAll(); }
  say("keep-status", importSummary(m, r));
});

// Send a jar: the notes travel inside the link (#jar1=...). Nothing is uploaded.
function jarUrl(hash) { return `${location.origin === "null" ? "" : location.origin}${location.pathname}#${hash}`; }
const canShareSheet = !!navigator.share && matchMedia("(pointer: coarse)").matches;
$("send-share").hidden = !canShareSheet;
let sendFrom = "";
$("send-make").addEventListener("click", () => {
  if (notes.length === 0) return;
  const e = encodeJar(notes, $("send-from").value);
  sendFrom = $("send-from").value;
  if (e.included === 0) { say("send-status", "Those notes are too long to fit in a link. Save a text file instead."); return; }
  $("send-link").value = jarUrl(e.hash);
  $("send-result").hidden = false;
  const msg = [`Link ready: ${plural(e.included)}, ${linkSizeLabel(e.hash)}.`];
  if (e.left > 0) msg.push(`A link has a size limit, so it holds your newest ${plural(e.included)} and leaves out the ${e.left} oldest. Save a text file to keep every note.`);
  if (e.hash.length > LINK_LIMITS.softHashChars) msg.push("This link is long. Some chat apps cut long links, so check that it opens before you rely on it.");
  say("send-status", msg.join(" "));
  $("send-link").focus(); $("send-link").select();
});
$("send-copy").addEventListener("click", async () => {
  const f = $("send-link");
  try { await navigator.clipboard.writeText(f.value); say("send-status", "Link copied. Paste it into a message."); }
  catch { f.focus(); f.select(); say("send-status", "Your browser blocked copying. The link is selected; copy it by hand."); }
});
$("send-share").addEventListener("click", async () => {
  const who = cleanText(sendFrom).replace(/\s+/g, " ");
  const text = `${who ? `${who} sent` : "I sent"} you a jar of gratitude notes. Draw one when you need a lift:`;
  try { await navigator.share({ title: "A gratitude jar for you", text, url: $("send-link").value }); }
  catch (err) { if (err && err.name !== "AbortError") say("send-status", "Sharing did not work. Use Copy link instead."); }
});

// Opening a jar link: a separate panel, so the reader's own notes are never overwritten.
let received = null;
let lastReceivedDrawn = null;
function setReceivedControls({ draw, keep }) { $("recv-draw").hidden = !draw; $("recv-keep").hidden = !keep; }
function openReceived() {
  const h = location.hash;
  if (!h.startsWith("#" + PREFIX)) return;
  const r = decodeJar(h);
  lastReceivedDrawn = null; $("recv-drawn").hidden = true; $("recv-draw").textContent = "Draw a note"; $("recv-keep").disabled = false; say("recv-status", "");
  if (!r.ok) {
    received = null;
    $("recv-intro").textContent = r.reason === "too-big"
      ? "This jar link is too long to open safely."
      : "This jar link looks damaged or incomplete, so it could not be opened. Ask the sender for a new one.";
    setReceivedControls({ draw: false, keep: false });
  } else {
    received = r;
    const who = r.from ? r.from : "Someone";
    $("recv-intro").textContent = `${who} sent you a jar with ${plural(r.notes.length)}. Draw one when you need a lift. It is kept apart from your own jar, which stays exactly as it is.`;
    setReceivedControls({ draw: true, keep: true });
  }
  $("received-wrap").hidden = false;
  $("received").scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
}
function closeReceived() {
  received = null;
  $("received-wrap").hidden = true;
  history.replaceState(null, "", location.pathname + location.search);
}
$("recv-draw").addEventListener("click", () => {
  if (!received) return;
  const pick = drawNote(received.notes, lastReceivedDrawn);
  if (!pick) return;
  lastReceivedDrawn = pick.id;
  $("recv-drawn-date").textContent = pick.date ? `From ${pick.date}` : "From an earlier day";
  $("recv-drawn-text").textContent = pick.text;
  const box = $("recv-drawn");
  box.hidden = false;
  animate(box, [{ opacity: 0, transform: "translateY(14px) scale(0.97)" }, { opacity: 1, transform: "translateY(0) scale(1)" }], { duration: 520, easing: "cubic-bezier(0.32, 0.72, 0, 1)" });
  $("recv-draw").textContent = "Draw another";
});
$("recv-keep").addEventListener("click", () => {
  if (!received) return;
  const m = mergeNotes(notes, received.notes.map(({ text, date }) => ({ text, date })));
  notes = m.notes; lastDeleted = null; $("undo-btn").hidden = true;
  if (m.added > 0) { persist(); renderAll(); }
  $("recv-keep").disabled = true;
  say("recv-status", importSummary(m));
});
$("recv-close").addEventListener("click", closeReceived);
window.addEventListener("hashchange", openReceived);
openReceived();

// Another tab changed the jar
window.addEventListener("storage", (e) => {
  if (e.key === STORAGE_KEY || e.key === null) { notes = loadNotes(store); lastDrawn = null; renderAll(); }
});

// Offline: register the service worker (same origin, http(s) only).
if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register("sw.js").then(() => navigator.serviceWorker.ready).then(() => {
    $("offline-status").textContent = "Ready for offline use: once this page has loaded, it works without a connection.";
  }).catch(() => {});
}

updateCount();
renderAll();
