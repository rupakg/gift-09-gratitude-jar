// Starter test: replace or extend with the app's own hand-verified tests.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("series config carries the disclaimer constant", () => {
  const cfg = JSON.parse(readFileSync(new URL("../series-config.json", import.meta.url), "utf8"));
  assert.match(cfg.disclaimer, /^Disclaimer: Provided as-is, with no warranty\./);
});

test("series config carries the author credit and follow links used by every footer", () => {
  const cfg = JSON.parse(readFileSync(new URL("../series-config.json", import.meta.url), "utf8"));
  assert.equal(cfg.author.name, "Rupak Ganguly");
  assert.equal(cfg.author.url, "https://rupakganguly.com");
  assert.deepEqual(cfg.author.follow.map((f) => f.label), ["Substack", "X", "LinkedIn"]);
});
