// Optional local browser check (not run in CI): drives headless Chrome over the DevTools protocol.
// Usage: node --experimental-websocket scripts/browser-check.mjs [outDir]
// Checks layout at 320/375/414/768/1100, footer, warning, add/draw/delete/undo/export/copy/clear flows, offline reload, reduced motion, keyboard, XSS text, same-origin.

import http from "node:http";
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { spawn, spawnSync } from "node:child_process";

const CONFIG = JSON.parse(readFileSync("series-config.json", "utf8"));
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const out = process.argv[2] || join(process.env.TMPDIR || "/tmp", "gj-out");
mkdirSync(out, { recursive: true });
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const root = process.cwd();
const requests = [];
const server = http.createServer((req, res) => {
  requests.push(req.url);
  const p = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
  const file = join(root, p === "/" ? "index.html" : p);
  if (!file.startsWith(root) || !existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" }); res.end(readFileSync(file));
}).listen(0);
const BASE = `http://localhost:${server.address().port}/`;
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=9339", "--no-first-run", "--user-data-dir=" + join(process.env.TMPDIR || "/tmp", "gj-chrome-" + Date.now()), "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let tab;
for (let i = 0; i < 50 && !tab; i++) { try { tab = (await (await fetch("http://localhost:9339/json")).json()).find((t) => t.type === "page"); } catch { await sleep(200); } }
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
const pageErrors = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") pageErrors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails)); return r.result.result.value; };
const open = async (url) => { await send("Page.navigate", { url: "about:blank" }); await sleep(100); await send("Page.navigate", { url }); await sleep(700); };
const size = (w, h = 800, mobile = w < 600) => send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile });
const shot = async (name, full = false) => { await ev("window.scrollTo(0,0)"); await sleep(150); const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: full }); writeFileSync(join(out, name + ".png"), Buffer.from(r.result.data, "base64")); };
await send("Page.enable"); await send("Runtime.enable");
let fails = 0;
const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); if (!ok) fails++; };

import { readdirSync, rmSync } from "node:fs";
const NOHSCROLL = `document.documentElement.scrollWidth <= window.innerWidth`;
const SMALLTAPS = `[...document.querySelectorAll("button:not([hidden]), summary, input:not([hidden]), textarea")].filter(e => e.offsetParent && e.getBoundingClientRect().height > 0 && e.getBoundingClientRect().height < 43.5).map(e => e.id || e.className || e.tagName)`;
const settle = () => sleep(250);
const click = (sel) => ev(`document.querySelector(${JSON.stringify(sel)}).click()`);
const addNoteUI = async (t) => { await ev(`(() => { const e = document.getElementById("note-text"); e.value = ${JSON.stringify(t)}; e.dispatchEvent(new Event("input", { bubbles: true })); document.getElementById("add-form").requestSubmit(); })()`); await sleep(120); };
const jarCount = () => ev(`document.getElementById("jar-label").textContent`);
const stored = () => ev(`JSON.parse(localStorage.getItem("gratitude.jar.v1") || "null")`);

await send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: out });
for (const f of readdirSync(out)) if (f.endsWith(".txt")) rmSync(join(out, f));
await open(BASE); await send("Runtime.evaluate", { expression: "localStorage.clear()" });
if (pageErrors.length) { console.log(pageErrors); process.exit(1); }

// Empty state
await open(BASE);
check((await jarCount()).includes("empty"), "empty jar message");
check(await ev(`document.getElementById("draw-btn").disabled && document.getElementById("export-btn").disabled && document.getElementById("clear-btn").disabled`), "draw, export and empty are disabled when the jar is empty");
// The data warning is visible without scrolling interaction and in every state
const warnVisible = `(() => { const w = document.getElementById("data-warning"); const r = w.getBoundingClientRect(); return w.offsetParent !== null && getComputedStyle(w).display !== "none" && r.height > 20 && /only in this browser/i.test(w.textContent) && /erase/i.test(w.textContent); })()`;
check(await ev(warnVisible), "clear-data warning is visible on first load");

check(await ev(`document.getElementById("undo-btn").getBoundingClientRect().height === 0 && document.getElementById("clear-confirm").getBoundingClientRect().height === 0`), "hidden buttons take no space (undo, clear confirm)");

// Layout at widths, with worst-case text
await addNoteUI("First note: coffee with Sam.");
for (const w of [320, 375, 414, 768, 1100]) {
  await size(w, 900); await open(BASE);
  check(await ev(NOHSCROLL), `${w}px: no horizontal scroll`);
  check(await ev(warnVisible), `${w}px: warning visible`);
  const small = await ev(SMALLTAPS); check(small.length === 0, `${w}px: tap targets >= 44px ${JSON.stringify(small)}`);
  const fs = await ev(`Math.min(...[...document.querySelectorAll("input, textarea, select")].filter(e => e.offsetParent).map(t => parseFloat(getComputedStyle(t).fontSize)))`);
  check(fs >= 16, `${w}px: input font >= 16px (${fs})`);
  await ev(`document.getElementById("all-details").open = true`);
  await addNoteUI("W".repeat(40) + " " + "word ".repeat(40) + "https://example.com/" + "a".repeat(200));
  await click("#draw-btn"); await sleep(900);
  check(await ev(NOHSCROLL), `${w}px: no horizontal scroll with long text, list open and a note drawn`);
  const jr = await ev(`(() => { const r = document.getElementById("jar").getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.width > 150; })()`);
  check(jr, `${w}px: jar inside the screen`);
  await shot(`w${w}`, true);
  await ev(`localStorage.clear()`);
}

// Footer, badge, hub link, title
await size(375, 800); await open(BASE);
check(await ev(`document.querySelector(".site-footer").textContent.includes(${JSON.stringify(CONFIG.disclaimer)})`), "footer shows the disclaimer constant");
check(await ev(`!!document.querySelector(".site-footer a[href*='opensource.org']") && document.querySelector(".badge").textContent === "Gift 9" && [...document.querySelectorAll(".site-footer a")].some(a => a.textContent === "All the gifts" && a.href === ${JSON.stringify(CONFIG.hubUrl)})`), "footer: MIT link, Gift 9 badge (no total), hub link");
check(await ev(`document.title.includes("Gratitude Jar") && document.getElementById("app-title").textContent === "Gratitude Jar"`), "title");
check(await ev(`[...document.querySelectorAll("input, textarea")].every(e => (e.labels && e.labels.length) || e.getAttribute("aria-label"))`), "every input has a label");

// Add, count, persist across reload
await open(BASE);
await addNoteUI("Warm socks");
await addNoteUI("   ");
check((await ev(`document.getElementById("note-status").textContent`)).includes("few words"), "blank note is refused with a message");
await addNoteUI("A call from <b>Sam</b> & \"friends\"");
await addNoteUI("Third note\nwith a second line");
check((await jarCount()) === "3 notes in the jar", "count after 3 adds: " + await jarCount());
let st = await stored(); check(st && st.v === 1 && st.notes.length === 3, "stored in localStorage (3 notes)");
check(await ev(`document.querySelectorAll("#jar .slip").length === 3 && document.querySelector("#note-list b") === null`), "3 slips drawn; markup in a note stays inert text");
await open(BASE);
check((await jarCount()) === "3 notes in the jar", "notes survive a reload");

// Draw: never the same twice in a row, shows date and text, announces politely
const seen = [];
for (let i = 0; i < 12; i++) { await click("#draw-btn"); await sleep(750); seen.push(await ev(`document.getElementById("drawn-text").textContent`)); }
check(seen.every((t, i) => i === 0 || t !== seen[i - 1]), "draw never repeats the previous note: " + new Set(seen).size + " distinct of 3");
check(new Set(seen).size === 3, "12 draws reach all 3 notes");
check(await ev(`!document.getElementById("drawn").hidden && /^From \\d{4}-\\d{2}-\\d{2}$/.test(document.getElementById("drawn-date").textContent) && document.getElementById("drawn").getAttribute("role") === "status"`), "drawn note shows its date in a live region");
await shot("drawn");

// Export a real file and compare with the logic
await click("#export-btn"); await sleep(900);
const files = readdirSync(out).filter((f) => /^gratitude-jar-\d{4}-\d{2}-\d{2}\.txt$/.test(f));
check(files.length === 1, "text file downloaded: " + files.join(","));
if (files.length) {
  const txt = readFileSync(join(out, files[0]), "utf8");
  const lines = txt.split("\n");
  check(lines[0] === "Gratitude Jar" && /^Exported \d{4}-\d{2}-\d{2}$/.test(lines[1]) && lines[2] === "3 notes", "export header lines");
  check(txt.includes("1. [") && txt.includes("] Warm socks\n") && txt.includes('A call from <b>Sam</b> & "friends"') && txt.includes("3. [") && txt.includes("\n   with a second line"), "export has every note, in order, with the second line indented");
  check(txt.endsWith("\n") && !txt.includes("\r"), "export ends with a newline, LF only");
}
check((await ev(`document.getElementById("keep-status").textContent`)).startsWith("Saved 3 notes to gratitude-jar-"), "export status message");
// Copy: grant permission and read back
await send("Emulation.setFocusEmulationEnabled", { enabled: true });
await send("Browser.grantPermissions", { origin: new URL(BASE).origin, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
await click("#copy-btn"); await sleep(400);
const clip = await ev(`navigator.clipboard.readText().catch(() => "")`);
const keepMsg = await ev(`document.getElementById("keep-status").textContent`);
check(clip.startsWith("Gratitude Jar\nExported ") && clip.includes("Warm socks") && /^Copied 3 notes/.test(keepMsg), "copy text: clipboard holds the export (" + keepMsg + ")");

// Delete and undo
await ev(`document.getElementById("all-details").open = true`);
const before = await ev(`document.querySelectorAll("#note-list li").length`);
await ev(`[...document.querySelectorAll("#note-list li")].find(li => li.textContent.includes("Warm socks")).querySelector("button").click()`); await sleep(150);
check((await jarCount()) === "2 notes in the jar" && before === 3, "delete one note");
check(await ev(`!document.getElementById("undo-btn").hidden && document.activeElement.id === "undo-btn"`), "undo offered and focused");
await click("#undo-btn"); await sleep(100);
check((await jarCount()) === "3 notes in the jar" && (await stored()).notes[0].text === "Warm socks", "undo puts the note back in its place");

// Offline: service worker caches the app, reload with the network off
await open(BASE); await sleep(1500);
check(await ev(`navigator.serviceWorker.getRegistration().then(r => !!(r && r.active))`), "service worker active");
check((await ev(`document.getElementById("offline-status").textContent`)).includes("offline"), "offline-ready message");
await send("Network.enable"); await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
await send("Page.reload", { ignoreCache: true }); await sleep(1500);
check((await ev(`document.title`)).includes("Gratitude Jar") && (await jarCount()) === "3 notes in the jar", "offline reload: app loads and notes are there");
await click("#draw-btn"); await sleep(800);
check(await ev(`!document.getElementById("drawn").hidden`), "offline: draw works");
await send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

// Clear flow
await open(BASE); await size(375, 800);
await click("#clear-btn"); await sleep(100);
check(await ev(`!document.getElementById("clear-confirm").hidden && document.getElementById("clear-msg").textContent.includes("permanently delete 3 notes") && document.activeElement.id === "clear-no"`), "clear asks first, names the count, focus on the safe button");
await ev(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))`); await sleep(100);
check(await ev(`document.getElementById("clear-confirm").hidden`) && (await stored()).notes.length === 3, "Escape cancels, notes kept");
await click("#clear-btn"); await click("#clear-no"); await sleep(100);
check((await jarCount()) === "3 notes in the jar", "Keep my notes cancels");
await click("#clear-btn"); await click("#clear-yes"); await sleep(200);
check((await jarCount()).includes("empty") && (await stored()) === null, "Yes, delete all: jar empty and storage key removed");
check(await ev(warnVisible), "warning still visible after clearing");
await open(BASE); check((await jarCount()).includes("empty"), "stays empty after reload");

// Keyboard path: Tab reaches textarea, Ctrl+Enter adds
await ev(`document.getElementById("note-text").focus()`);
await ev(`(() => { const e = document.getElementById("note-text"); e.value = "Keyboard note"; e.dispatchEvent(new Event("input", { bubbles: true })); })()`);
await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, modifiers: 2 }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, modifiers: 2 }); await sleep(200);
check((await jarCount()) === "1 note in the jar", "Ctrl+Enter adds a note");
await ev(`document.getElementById("add-btn").focus()`);
check(await ev(`getComputedStyle(document.activeElement).outlineStyle !== "none"`), "visible focus ring");

// Cap and long input
await ev(`(() => { const e = document.getElementById("note-text"); e.value = "x".repeat(300); e.dispatchEvent(new Event("input", { bubbles: true })); })()`);
check((await ev(`document.getElementById("note-count").textContent`)) === "300 / 280" && await ev(`document.getElementById("note-count").classList.contains("over")`), "counter flags over 280");
await ev(`document.getElementById("add-form").requestSubmit()`); await sleep(100);
check((await jarCount()) === "1 note in the jar" && (await ev(`document.getElementById("note-text").value.length`)) === 280, "over-long note refused and trimmed to 280");

// Corrupt storage does not break the page
await ev(`localStorage.setItem("gratitude.jar.v1", "{not json")`); await open(BASE);
check((await jarCount()).includes("empty") && pageErrors.length === 0, "corrupt storage: page still works");

// Fuller jar picture
await size(375, 800); await open(BASE); await ev(`localStorage.clear()`); await open(BASE);
for (let i = 1; i <= 26; i++) await addNoteUI("Note number " + i + " about something good");
await sleep(900); await click("#draw-btn"); await sleep(900); await shot("full-jar", true);

// Reduced motion
await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] }); await open(BASE);
await addNoteUI("Reduced motion note"); await addNoteUI("Another"); await click("#draw-btn"); await sleep(60);
check(await ev(`!document.getElementById("drawn").hidden && document.getAnimations().length === 0`), "reduced motion: note appears at once, no animations");
await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
await open(BASE); await addNoteUI("Motion note"); 
check(await ev(`document.getAnimations().length >= 1`) , "normal motion: the new slip animates");

// Import from a text file (the file the export step saved above), then send-a-jar and open it as the receiver
await size(375, 900); await open(BASE); await ev(`localStorage.clear()`); await open(BASE);
const exported = join(out, files[0]);
const setFile = async (path) => { const doc = await send("DOM.getDocument"); const q = await send("DOM.querySelector", { nodeId: doc.result.root.nodeId, selector: "#import-file" }); await send("DOM.setFileInputFiles", { files: [path], nodeId: q.result.nodeId }); await sleep(400); };
await setFile(exported);
check((await jarCount()) === "3 notes in the jar" && /^Added 3 notes/.test(await ev(`document.getElementById("keep-status").textContent`)), "import: the exported file adds its 3 notes (" + await ev(`document.getElementById("keep-status").textContent`) + ")");
await setFile(exported);
check((await jarCount()) === "3 notes in the jar" && /No new notes were added\. 3 notes already in the jar/.test(await ev(`document.getElementById("keep-status").textContent`)), "import: importing the same file again adds nothing (duplicates skipped)");
const plain = join(out, "plain-import.txt"); writeFileSync(plain, "Sunshine\n\nA good book\n"); await setFile(plain);
check((await jarCount()) === "5 notes in the jar", "import: a plain text file adds one note per paragraph");
await ev(`document.getElementById("all-details").open = true`);
check(await ev(`[...document.querySelectorAll("#note-list .note-text")].some(e => e.textContent === "Sunshine")`), "import: imported notes appear in the list as text");
const empty = join(out, "empty-import.txt"); writeFileSync(empty, "  \n"); await setFile(empty);
check((await ev(`document.getElementById("keep-status").textContent`)).includes("No notes were found"), "import: an empty file is reported, nothing added");

// Send: build a link from the jar
await ev(`(() => { const e = document.getElementById("send-from"); e.value = "Sam <b>Lee</b>"; })()`);
await click("#send-make"); await sleep(200);
const sendLink = await ev(`document.getElementById("send-link").value`);
check(sendLink.startsWith(BASE + "#jar1=") && !(await ev(`document.getElementById("send-result").hidden`)) && /^Link ready: 5 notes, /.test(await ev(`document.getElementById("send-status").textContent`)), "send: link created for 5 notes: " + sendLink.length + " chars");
check(await ev(NOHSCROLL), "send: no horizontal scroll with the link shown at 375px");
await click("#send-copy"); await sleep(300);
check((await ev(`navigator.clipboard.readText().catch(() => "")`)) === sendLink, "send: Copy link puts the link on the clipboard");
await addNoteUI("A sixth note"); 
check(await ev(`document.getElementById("send-result").hidden`), "send: the link is hidden once the jar changes (it would be out of date)");

// Receive: a different, empty jar opens the link
await ev(`localStorage.clear()`); await open(sendLink);
check(await ev(`!document.getElementById("received-wrap").hidden`) && (await ev(`document.getElementById("recv-intro").textContent`)).startsWith("Sam <b>Lee</b> sent you a jar with 5 notes."), "receive: panel names the sender (as plain text) and the note count");
check(await ev(`document.querySelector("#received b") === null`), "receive: sender name markup stays inert");
check((await jarCount()).includes("empty") && (await stored()) === null, "receive: the reader's own jar is untouched (still empty)");
const got = [];
for (let i = 0; i < 14; i++) { await click("#recv-draw"); await sleep(120); got.push(await ev(`document.getElementById("recv-drawn-text").textContent`)); }
check(got.every((t, i) => i === 0 || t !== got[i - 1]) && new Set(got).size === 5, "receive: draws never repeat in a row and reach all 5 notes");
check(await ev(`document.getElementById("recv-draw").textContent === "Draw another"`), "receive: button becomes Draw another");
check(await ev(`document.querySelectorAll("#jar .slip").length === 0`), "receive: drawing from the sent jar does not put slips in the reader's jar");
await size(320, 900); await open(sendLink);
check(await ev(NOHSCROLL) && (await ev(SMALLTAPS)).length === 0, "receive: 320px, no horizontal scroll and 44px tap targets " + JSON.stringify(await ev(SMALLTAPS)));
await shot("received", true);
await click("#recv-keep"); await sleep(200);
check((await jarCount()) === "5 notes in the jar" && /^Added 5 notes/.test(await ev(`document.getElementById("recv-status").textContent`)) && await ev(`document.getElementById("recv-keep").disabled`), "receive: Add these to my jar merges all 5, then the button is disabled");
await click("#recv-close"); await sleep(100);
check(await ev(`document.getElementById("received-wrap").hidden && location.hash === ""`), "receive: Dismiss hides the panel and clears the link from the address");
// A damaged link and a too-long link
await open(BASE + "#jar1=!!!");
check((await ev(`document.getElementById("recv-intro").textContent`)).includes("damaged") && await ev(`document.getElementById("recv-draw").hidden && document.getElementById("recv-keep").hidden`), "receive: a damaged link shows a message and no draw button");
await open(BASE + "#jar1=" + "a".repeat(6100));
check((await ev(`document.getElementById("recv-intro").textContent`)).includes("too long"), "receive: an oversized link is refused");
await open(BASE + "#main");
check(await ev(`document.getElementById("received-wrap").hidden`), "receive: other hashes (skip link) do not open the panel");
check(pageErrors.length === 0, "no page errors during import and send-a-jar" + (pageErrors.length ? ": " + JSON.stringify(pageErrors) : ""));
await ev(`localStorage.clear()`);

// Print: controls hidden
await send("Emulation.setEmulatedMedia", { media: "print" });
check(await ev(`getComputedStyle(document.getElementById("add-form")).display === "none" && getComputedStyle(document.querySelector(".site-header")).display === "none"`), "print view hides controls");
await send("Emulation.setEmulatedMedia", { media: "" });

await size(1100, 900); await open(BASE); await shot("desktop");
check(await ev(`performance.getEntriesByType("resource").every((e) => e.name.startsWith(location.origin))`), "all resources are same-origin");
check(pageErrors.length === 0, "no page errors " + JSON.stringify(pageErrors));
check(requests.every((u) => u.startsWith("/")), "only same-origin requests: " + requests.length);
console.log(fails ? `${fails} FAILED` : "all browser checks passed");
chrome.kill(); server.close(); process.exit(fails ? 1 : 0);
