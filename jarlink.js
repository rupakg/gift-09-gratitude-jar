// Send-a-jar links. DOM-free so node tests can run it.
// Format:  #jar1=<base64url( UTF-8( JSON [1, from, [[text, date], ...]] ) )>
// The notes travel INSIDE the link, so anyone who has the link can read them. Nothing is stored on a server.
// Links are untrusted input: every limit below is enforced when decoding, not only when encoding.
import { MAX_LENGTH, cleanText, charCount } from "./jar.js";

export const PREFIX = "jar1=";
export const LINK_LIMITS = {
  maxHashChars: 6000,  // characters after the "#" (hard cap, enforced on encode and decode)
  softHashChars: 2000, // some chat apps cut links longer than this; the UI warns past it
  maxFrom: 40,         // characters in the sender's name
  maxNotes: 100,       // notes in one link
};

function toBase64Url(bytes) {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromBase64Url(s) {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error("bad characters");
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function cleanFrom(raw) {
  return Array.from(cleanText(raw).replace(/\s+/g, " ")).slice(0, LINK_LIMITS.maxFrom).join("");
}

function encodeAll(notes, from) {
  const payload = [1, from, notes.map((n) => [n.text, n.date || ""])];
  return PREFIX + toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
}

// Fit as many notes as the hash cap allows, keeping the NEWEST first. `notes` is oldest first.
// Returns { hash, included, total, left } where `left` is how many older notes did not fit.
export function encodeJar(notes, fromRaw = "") {
  const from = cleanFrom(fromRaw);
  const pool = notes.slice(-LINK_LIMITS.maxNotes);
  let take = pool.length;
  let hash = encodeAll(pool.slice(pool.length - take), from);
  // Notes are small; stepping down one note at a time is fast enough for at most 100 notes.
  while (hash.length > LINK_LIMITS.maxHashChars && take > 0) {
    take--;
    hash = encodeAll(pool.slice(pool.length - take), from);
  }
  return { hash, included: take, total: notes.length, left: notes.length - take };
}

// Returns { ok: true, from, notes: [{ id, text, date }] } or { ok: false, reason }.
export function decodeJar(rawHash) {
  const h = String(rawHash ?? "").replace(/^#/, "");
  if (!h.startsWith(PREFIX)) return { ok: false, reason: "not-a-jar" };
  if (h.length > LINK_LIMITS.maxHashChars) return { ok: false, reason: "too-big" };
  let data;
  try { data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(fromBase64Url(h.slice(PREFIX.length)))); }
  catch { return { ok: false, reason: "broken" }; }
  if (!Array.isArray(data) || data[0] !== 1 || typeof data[1] !== "string" || !Array.isArray(data[2])) return { ok: false, reason: "broken" };
  const from = cleanFrom(data[1]);
  const notes = [];
  for (const item of data[2].slice(0, LINK_LIMITS.maxNotes)) {
    if (!Array.isArray(item) || typeof item[0] !== "string") continue;
    const text = cleanText(item[0]);
    if (!text || charCount(text) > MAX_LENGTH) continue;
    const date = typeof item[1] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item[1]) ? item[1] : "";
    notes.push({ id: `r${notes.length}`, text, date });
  }
  if (notes.length === 0) return { ok: false, reason: "empty" };
  return { ok: true, from, notes };
}

export function linkSizeLabel(hash) {
  return `${hash.length.toLocaleString()} of ${LINK_LIMITS.maxHashChars.toLocaleString()} characters`;
}
