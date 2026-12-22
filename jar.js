// Gratitude Jar logic. Pure and DOM-free so node tests can run it. Notes never leave the device.
export const STORAGE_KEY = "gratitude.jar.v1";
export const MAX_LENGTH = 280;   // characters per note (code points)
export const MAX_NOTES = 500;    // keeps localStorage far below any browser limit

// Remove control characters and bidirectional override marks, collapse runs of blank lines, trim.
export function cleanText(raw) {
  const s = String(raw ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return s;
}

export function limitText(text) {
  const chars = Array.from(text);
  return chars.length > MAX_LENGTH ? chars.slice(0, MAX_LENGTH).join("") : text;
}

export function charCount(text) { return Array.from(String(text)).length; }

// Local calendar date as YYYY-MM-DD (the user's day, not UTC).
export function localDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Returns { ok: true, notes } with the new note first-in-order (oldest first), or { ok: false, reason }.
export function addNote(notes, rawText, now = new Date(), makeId = defaultId) {
  const text = cleanText(rawText);
  if (!text) return { ok: false, reason: "empty" };
  if (charCount(text) > MAX_LENGTH) return { ok: false, reason: "too-long" };
  if (notes.length >= MAX_NOTES) return { ok: false, reason: "full" };
  const note = { id: makeId(notes), text, date: localDate(now) };
  return { ok: true, note, notes: [...notes, note] };
}

export function defaultId(notes) {
  const used = new Set(notes.map((n) => n.id));
  let id;
  do { id = Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36); } while (used.has(id));
  return id;
}

export function deleteNote(notes, id) { return notes.filter((n) => n.id !== id); }

// Random draw. Avoids repeating the previous draw when there is more than one note.
// `rand` is injectable (returns [0,1)) so tests are exact.
export function drawNote(notes, lastId = null, rand = Math.random) {
  if (notes.length === 0) return null;
  const pool = notes.length > 1 ? notes.filter((n) => n.id !== lastId) : notes;
  const i = Math.min(pool.length - 1, Math.floor(rand() * pool.length));
  return pool[i];
}

// Plain-text export. One numbered entry per note, oldest first, blank line between entries.
export function exportText(notes, now = new Date()) {
  const head = [
    "Gratitude Jar",
    `Exported ${localDate(now)}`,
    `${notes.length} ${notes.length === 1 ? "note" : "notes"}`,
  ];
  if (notes.length === 0) return head.join("\n") + "\n\nThe jar is empty.\n";
  const body = notes.map((n, i) => {
    const lines = n.text.split("\n");
    return [`${i + 1}. [${n.date}] ${lines[0]}`, ...lines.slice(1).map((l) => (l ? "   " + l : ""))].join("\n");
  });
  return head.join("\n") + "\n\n" + body.join("\n\n") + "\n";
}

export function exportFileName(now = new Date()) { return `gratitude-jar-${localDate(now)}.txt`; }

// Storage. Tolerates missing, corrupt or hand-edited data: bad entries are dropped, never thrown.
export function parseStored(json) {
  let data;
  try { data = JSON.parse(json); } catch { return []; }
  if (!data || data.v !== 1 || !Array.isArray(data.notes)) return [];
  const seen = new Set();
  const out = [];
  for (const n of data.notes) {
    if (!n || typeof n.text !== "string" || typeof n.id !== "string" || seen.has(n.id)) continue;
    const text = cleanText(n.text);
    if (!text || charCount(text) > MAX_LENGTH) continue;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(n.date) ? n.date : "";
    seen.add(n.id);
    out.push({ id: n.id, text, date });
    if (out.length >= MAX_NOTES) break;
  }
  return out;
}

export function serialize(notes) { return JSON.stringify({ v: 1, notes }); }

export function loadNotes(storage) {
  try { return parseStored(storage.getItem(STORAGE_KEY)); } catch { return []; }
}

// Returns true when saved. False means the browser refused (private mode, full): the UI must say so.
export function saveNotes(storage, notes) {
  try { storage.setItem(STORAGE_KEY, serialize(notes)); return true; } catch { return false; }
}

export function clearNotes(storage) {
  try { storage.removeItem(STORAGE_KEY); return true; } catch { return false; }
}

// How full the jar looks, 0 to 1. Reaches full at 40 notes; notes beyond that still count.
export const JAR_FULL_AT = 40;
export function fillLevel(count) { return Math.max(0, Math.min(1, count / JAR_FULL_AT)); }

// Import. Reads this app's own export format (numbered entries, "N. [date] text", continuation lines indented
// three spaces). Any other text is read as one note per blank-line-separated paragraph.
// Returns { notes: [{ text, date }], tooLong, format }. Nothing here touches the jar.
const ENTRY = /^\d+\.\s+\[(\d{4}-\d{2}-\d{2})?\]\s?(.*)$/;
export function parseImportText(raw) {
  const text = String(raw ?? "").replace(/\r\n?/g, "\n");
  const lines = text.split("\n");
  const entries = [];
  let cur = null;
  for (const line of lines) {
    const m = ENTRY.exec(line);
    if (m) { cur = { date: m[1] || "", lines: [m[2]] }; entries.push(cur); }
    else if (cur) cur.lines.push(line.startsWith("   ") ? line.slice(3) : line);
  }
  let found, format;
  if (entries.length) {
    format = "export";
    found = entries.map((e) => ({ text: cleanText(e.lines.join("\n")), date: e.date }));
  } else if (/^\s*Gratitude Jar\s*\nExported \d{4}-\d{2}-\d{2}/.test(text)) {
    format = "export";
    found = []; // an export of an empty jar
  } else {
    format = "text";
    found = text.split(/\n\s*\n/).map((p) => ({ text: cleanText(p), date: "" }));
  }
  const notes = [];
  let tooLong = 0;
  for (const n of found) {
    if (!n.text) continue;
    if (charCount(n.text) > MAX_LENGTH) { tooLong++; continue; }
    notes.push(n);
  }
  return { notes, tooLong, format };
}

// Merge incoming notes into the jar. Skips notes already there (same text and date) and stops at MAX_NOTES.
export function mergeNotes(existing, incoming, makeId = defaultId) {
  const key = (n) => `${n.date}|${n.text}`;
  const seen = new Set(existing.map(key));
  let notes = [...existing];
  let added = 0, duplicates = 0, full = 0;
  for (const n of incoming) {
    if (seen.has(key(n))) { duplicates++; continue; }
    if (notes.length >= MAX_NOTES) { full++; continue; }
    seen.add(key(n));
    notes = [...notes, { id: makeId(notes), text: n.text, date: n.date }];
    added++;
  }
  return { notes, added, duplicates, full };
}
