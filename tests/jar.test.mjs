import test from "node:test";
import assert from "node:assert/strict";
import { cleanText, addNote, deleteNote, drawNote, exportText, exportFileName, parseStored, serialize, loadNotes, saveNotes, clearNotes, fillLevel, localDate, MAX_LENGTH, MAX_NOTES, STORAGE_KEY, charCount, limitText } from "../jar.js";

const d = (y, m, day) => new Date(y, m - 1, day, 12, 0, 0);
let n = 0; const id = () => "id" + ++n;

test("cleanText trims, strips control and bidi marks, collapses blank runs", () => {
  assert.equal(cleanText("  hi\u0007 there\u202E  "), "hi there");
  assert.equal(cleanText("a\r\n\r\n\r\n\r\nb"), "a\n\nb");
  assert.equal(cleanText(null), "");
});

test("addNote rejects empty, whitespace-only, too long and full", () => {
  assert.deepEqual(addNote([], "   \n "), { ok: false, reason: "empty" });
  assert.equal(addNote([], "x".repeat(MAX_LENGTH + 1)).reason, "too-long");
  assert.equal(addNote([], "x".repeat(MAX_LENGTH)).ok, true);
  assert.equal(addNote([], "😀".repeat(MAX_LENGTH)).ok, true, "counts code points, not UTF-16 units");
  const full = Array.from({ length: MAX_NOTES }, (_, i) => ({ id: "n" + i, text: "t", date: "2026-12-01" }));
  assert.equal(addNote(full, "one more").reason, "full");
});

test("addNote stamps the local date and appends", () => {
  const r = addNote([], " Coffee with Sam ", d(2026, 12, 26), id);
  assert.equal(r.note.text, "Coffee with Sam");
  assert.equal(r.note.date, "2026-12-26");
  assert.equal(r.notes.length, 1);
  assert.equal(localDate(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
});

test("deleteNote removes only that id", () => {
  const notes = [{ id: "a", text: "1", date: "" }, { id: "b", text: "2", date: "" }];
  assert.deepEqual(deleteNote(notes, "a").map((x) => x.id), ["b"]);
  assert.equal(deleteNote(notes, "zzz").length, 2);
});

test("drawNote: empty jar, single note, exact index, no repeat", () => {
  assert.equal(drawNote([]), null);
  const one = [{ id: "a" }];
  assert.equal(drawNote(one, "a").id, "a");
  const three = [{ id: "a" }, { id: "b" }, { id: "c" }];
  assert.equal(drawNote(three, null, () => 0).id, "a");
  assert.equal(drawNote(three, null, () => 0.5).id, "b");   // floor(0.5 * 3) = 1
  assert.equal(drawNote(three, null, () => 0.999999).id, "c");
  assert.equal(drawNote(three, "a", () => 0).id, "b");       // pool is [b, c]
  assert.equal(drawNote(three, "c", () => 0.999999).id, "b"); // pool is [a, b]
  assert.equal(drawNote(three, null, () => 1).id, "c");      // defensive clamp
});

test("drawNote is uniform (10000 draws from 4 notes, each 2200 to 2800)", () => {
  const notes = ["a", "b", "c", "d"].map((x) => ({ id: x }));
  let s = 12345; const rand = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  const counts = { a: 0, b: 0, c: 0, d: 0 };
  for (let i = 0; i < 10000; i++) counts[drawNote(notes, null, rand).id]++;
  for (const k of Object.keys(counts)) assert.ok(counts[k] > 2200 && counts[k] < 2800, `${k}: ${counts[k]}`);
});

test("exportText worked example (hand-written expected output)", () => {
  const notes = [
    { id: "1", text: "Sam called.", date: "2026-12-20" },
    { id: "2", text: "Hot soup.\nWarm socks.", date: "2026-12-21" },
  ];
  const expected = [
    "Gratitude Jar",
    "Exported 2026-12-26",
    "2 notes",
    "",
    "1. [2026-12-20] Sam called.",
    "",
    "2. [2026-12-21] Hot soup.",
    "   Warm socks.",
    "",
  ].join("\n");
  assert.equal(exportText(notes, d(2026, 12, 26)), expected);
});

test("exportText: empty jar and singular wording; file name", () => {
  assert.match(exportText([], d(2026, 12, 26)), /0 notes\n\nThe jar is empty\.\n$/);
  assert.match(exportText([{ id: "1", text: "x", date: "2026-12-26" }], d(2026, 12, 26)), /1 note\n/);
  assert.equal(exportFileName(d(2026, 12, 26)), "gratitude-jar-2026-12-26.txt");
});

test("export keeps every note, in order, including unicode", () => {
  const notes = Array.from({ length: 120 }, (_, i) => ({ id: "n" + i, text: `Note ${i} café 😀`, date: "2026-12-01" }));
  const lines = exportText(notes).split("\n").filter((l) => /^\d+\. /.test(l));
  assert.equal(lines.length, 120);
  assert.match(lines[119], /^120\. \[2026-12-01\] Note 119 café 😀$/);
});

test("storage round trip, and tolerance for bad data", () => {
  const notes = [{ id: "a", text: "one", date: "2026-12-01" }, { id: "b", text: "two", date: "" }];
  assert.deepEqual(parseStored(serialize(notes)), notes);
  for (const bad of [null, "", "{", "[]", '{"v":2,"notes":[]}', '{"v":1,"notes":"x"}']) assert.deepEqual(parseStored(bad), []);
  const messy = JSON.stringify({ v: 1, notes: [null, { id: "a", text: "ok", date: "nope" }, { id: "a", text: "dup", date: "" }, { id: 5, text: "x" }, { id: "c", text: "   " }, { id: "d", text: "y".repeat(MAX_LENGTH + 1) }] });
  assert.deepEqual(parseStored(messy), [{ id: "a", text: "ok", date: "" }]);
});

test("loadNotes, saveNotes, clearNotes with a fake storage, including a refusing one", () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
  assert.deepEqual(loadNotes(storage), []);
  assert.equal(saveNotes(storage, [{ id: "a", text: "hi", date: "" }]), true);
  assert.equal(loadNotes(storage).length, 1);
  assert.ok(mem.has(STORAGE_KEY));
  assert.equal(clearNotes(storage), true);
  assert.deepEqual(loadNotes(storage), []);
  const refusing = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("quota"); }, removeItem() { throw new Error("denied"); } };
  assert.deepEqual(loadNotes(refusing), []);
  assert.equal(saveNotes(refusing, []), false);
  assert.equal(clearNotes(refusing), false);
});

test("fillLevel: 0 at none, 0.5 at 20, capped at 1", () => {
  assert.equal(fillLevel(0), 0);
  assert.equal(fillLevel(20), 0.5);
  assert.equal(fillLevel(40), 1);
  assert.equal(fillLevel(400), 1);
});

test("limitText truncates by code points", () => {
  assert.equal(charCount(limitText("😀".repeat(400))), MAX_LENGTH);
});

test("source has no network calls, eval or innerHTML", async () => {
  const { readFileSync } = await import("node:fs");
  for (const f of ["../jar.js", "../app.js"]) {
    const src = readFileSync(new URL(f, import.meta.url), "utf8");
    assert.doesNotMatch(src, /innerHTML|eval\(|XMLHttpRequest|\bfetch\(|sendBeacon/, f);
  }
});

import { parseImportText, mergeNotes } from "../jar.js";

test("parseImportText reads this app's export, including multi-line notes", () => {
  const notes = [
    { id: "a", text: "Coffee with a friend", date: "2026-12-20" },
    { id: "b", text: "Line one\nLine two\n\nAfter a blank", date: "2026-12-21" },
    { id: "c", text: "1. numbered text inside", date: "" },
  ];
  const r = parseImportText(exportText(notes, d(2026, 12, 22)));
  assert.equal(r.format, "export");
  assert.deepEqual(r.notes.map((x) => x.text), ["Coffee with a friend", "Line one\nLine two\n\nAfter a blank", "1. numbered text inside"]);
  assert.deepEqual(r.notes.map((x) => x.date), ["2026-12-20", "2026-12-21", ""]);
});

test("parseImportText: an indented line that looks like an entry stays inside its note", () => {
  const notes = [{ id: "a", text: "First\n2. [2026-01-01] not a new entry", date: "2026-12-20" }];
  const r = parseImportText(exportText(notes, d(2026, 12, 22)));
  assert.deepEqual(r.notes, [{ text: "First\n2. [2026-01-01] not a new entry", date: "2026-12-20" }]);
});

test("parseImportText: export of an empty jar gives no notes, not a note", () => {
  const r = parseImportText(exportText([], d(2026, 12, 22)));
  assert.deepEqual(r, { notes: [], tooLong: 0, format: "export" });
});

test("parseImportText: plain text becomes one note per paragraph; long ones are counted and skipped", () => {
  const r = parseImportText("Sunshine today\r\n\r\nA good book\n\n" + "x".repeat(MAX_LENGTH + 1) + "\n\n   \n");
  assert.equal(r.format, "text");
  assert.deepEqual(r.notes, [{ text: "Sunshine today", date: "" }, { text: "A good book", date: "" }]);
  assert.equal(r.tooLong, 1);
  assert.deepEqual(parseImportText(""), { notes: [], tooLong: 0, format: "text" });
});

test("mergeNotes skips duplicates (same text and date), keeps order, stops at the cap", () => {
  let k = 0; const mk = () => "m" + ++k;
  const have = [{ id: "x", text: "Same", date: "2026-12-20" }];
  const r = mergeNotes(have, [{ text: "Same", date: "2026-12-20" }, { text: "Same", date: "2026-12-21" }, { text: "New", date: "" }, { text: "New", date: "" }], mk);
  assert.equal(r.added, 2);
  assert.equal(r.duplicates, 2);
  assert.deepEqual(r.notes.map((n) => n.text), ["Same", "Same", "New"]);
  const big = Array.from({ length: MAX_NOTES }, (_, i) => ({ id: "i" + i, text: "n" + i, date: "" }));
  const r2 = mergeNotes(big, [{ text: "extra", date: "" }], mk);
  assert.equal(r2.added, 0); assert.equal(r2.full, 1); assert.equal(r2.notes.length, MAX_NOTES);
});
