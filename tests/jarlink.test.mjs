import test from "node:test";
import assert from "node:assert/strict";
import { encodeJar, decodeJar, cleanFrom, LINK_LIMITS, PREFIX } from "../jarlink.js";
import { MAX_LENGTH } from "../jar.js";

const note = (i, text = "Note " + i, date = "2026-12-2" + (i % 10)) => ({ id: "id" + i, text, date });

test("round trip keeps text, date, order and the sender name (emoji and non-Latin included)", () => {
  const notes = [note(1, "Warm coffee \u2615"), note(2, "\u3042\u308a\u304c\u3068\u3046\nsecond line", ""), note(3)];
  const e = encodeJar(notes, "  Sam   Lee ");
  assert.equal(e.included, 3); assert.equal(e.left, 0);
  assert.ok(e.hash.startsWith(PREFIX));
  assert.match(e.hash.slice(PREFIX.length), /^[A-Za-z0-9_-]+$/); // URL safe, no padding
  const r = decodeJar("#" + e.hash);
  assert.equal(r.ok, true);
  assert.equal(r.from, "Sam Lee");
  assert.deepEqual(r.notes.map((n) => [n.text, n.date]), [["Warm coffee \u2615", "2026-12-21"], ["\u3042\u308a\u304c\u3068\u3046\nsecond line", ""], ["Note 3", "2026-12-23"]]);
  assert.deepEqual(r.notes.map((n) => n.id), ["r0", "r1", "r2"]);
});

test("a big jar keeps the newest notes that fit under the hash cap", () => {
  const long = "x".repeat(MAX_LENGTH);
  const notes = Array.from({ length: 60 }, (_, i) => note(i, `${i} ${long}`.slice(0, MAX_LENGTH)));
  const e = encodeJar(notes, "");
  assert.ok(e.hash.length <= LINK_LIMITS.maxHashChars);
  assert.ok(e.included > 5 && e.included < 60);
  assert.equal(e.left, 60 - e.included);
  const r = decodeJar(e.hash);
  assert.equal(r.notes.length, e.included);
  assert.equal(r.notes.at(-1).text.startsWith("59 "), true); // newest is kept
  assert.equal(r.notes[0].text.startsWith(`${60 - e.included} `), true);
});

test("never more than maxNotes in one link", () => {
  const notes = Array.from({ length: 150 }, (_, i) => note(i, "a"));
  assert.equal(encodeJar(notes).included, LINK_LIMITS.maxNotes);
});

test("decode rejects other, oversized, damaged and empty links", () => {
  assert.deepEqual(decodeJar("#main"), { ok: false, reason: "not-a-jar" });
  assert.deepEqual(decodeJar(""), { ok: false, reason: "not-a-jar" });
  assert.deepEqual(decodeJar(PREFIX + "a".repeat(LINK_LIMITS.maxHashChars)), { ok: false, reason: "too-big" });
  assert.equal(decodeJar(PREFIX + "!!!").reason, "broken");
  assert.equal(decodeJar(PREFIX + "bm90IGpzb24").reason, "broken"); // "not json"
  const enc = (v) => PREFIX + btoa(JSON.stringify(v)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  assert.equal(decodeJar(enc({ a: 1 })).reason, "broken");
  assert.equal(decodeJar(enc([2, "", []])).reason, "broken");
  assert.equal(decodeJar(enc([1, "", []])).reason, "empty");
  assert.equal(decodeJar(enc([1, "", [["   ", "2026-12-20"]]])).reason, "empty");
});

test("decode cleans a hand-made link: drops bad entries, long notes, control and bidi marks; bad dates become empty", () => {
  const enc = (v) => PREFIX + btoa(unescape(encodeURIComponent(JSON.stringify(v)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const r = decodeJar(enc([1, "<b>Eve</b>\u202E", [
    ["ok\u0007 text", "2026-12-20"], ["x".repeat(MAX_LENGTH + 1), "2026-12-20"], [42, "2026-12-20"], "oops", null, ["<img src=x onerror=alert(1)>", "yesterday"],
  ]]));
  assert.equal(r.ok, true);
  assert.equal(r.from, "<b>Eve</b>"); // text only: the UI uses textContent, never markup
  assert.deepEqual(r.notes.map((n) => [n.text, n.date]), [["ok text", "2026-12-20"], ["<img src=x onerror=alert(1)>", ""]]);
});

test("cleanFrom trims, collapses spaces and caps the length", () => {
  assert.equal(cleanFrom("  A \n B  "), "A B");
  assert.equal(Array.from(cleanFrom("y".repeat(100))).length, LINK_LIMITS.maxFrom);
  assert.equal(cleanFrom(undefined), "");
});
