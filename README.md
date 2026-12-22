# Gratitude Jar (Gift 9)

![Gratitude Jar preview](og/og.png)

Drop in small thank-yous, draw one at random when you need a lift, and keep a plain text copy. Notes stay in your browser unless you choose to send a jar link, and it works offline once loaded. Free, MIT licensed, provided as-is.

Part of the Playing Santa: Gifts Unwrapped series. Find every gift at the [Gifting Apps Hub](https://playing-santa-hub.vercel.app/).

Try it: [Gratitude Jar](https://gift-09-gratitude-jar.vercel.app/)

**Your notes live only in this browser.** Clearing browser data, using a private window, or switching device or browser erases them. Save a text copy now and then.

## How to use

1. Type something you are grateful for in **What are you grateful for today?** (up to 280 characters).
2. Press **Add to jar** (or Ctrl or Command with Enter). The note drops into the jar with today's date.
3. When you want a lift, press **Draw a note**. A random note comes out; press **Draw another** for more. It will not repeat the one just drawn.
4. Press **Save as text file** to download every note, or **Copy text** to copy it.
5. Open **All notes** to read them all. **Delete** removes one note; **Undo delete** brings it back.
6. **Add notes from a text file** puts the notes from a saved file into your jar. It skips notes already there, and works with files from **Save as text file** or any plain text with one note per paragraph.
7. **Send your jar** makes a link that carries your notes (optionally with your name). Copy it or use Share and send it to a friend. The notes are inside the link, so send it only to people you trust.
8. When you open a jar link, a panel titled **A jar for you** appears. Press **Draw a note** to draw from the sent jar, **Add these to my jar** to keep its notes, or **Dismiss**. Your own jar is never changed unless you add them.
9. **Empty the jar** deletes every note from this browser after one more confirmation.

## Stack

Plain HTML, CSS and ES modules. No dependencies, no build step, no backend, no third-party scripts, no API keys. Notes are stored in `localStorage` (key `gratitude.jar.v1`). A jar link keeps the notes in the URL fragment (`#jar1=`, base64url of a small JSON), so nothing is uploaded or stored on a server. A small service worker (`sw.js`) caches the app files so it works offline. The jar is original inline SVG; motion uses transform and opacity only and is off under reduced motion.

## Run it

```
python3 -m http.server 9009   # then open http://localhost:9009 (ES modules and the service worker need http, not file://)
npm test                      # jar logic: add, draw, export, storage (node:test, Node 20+)
npm run lint
npm run build                 # repo check: LICENSE, README, disclaimer, no third-party scripts, key scan
```

## Export format

```
Gratitude Jar
Exported 2026-12-26
2 notes

1. [2026-12-20] Sam called.

2. [2026-12-21] Hot soup.
   Warm socks.
```

Oldest first, one numbered entry per note, local dates, UTF-8 text with LF line endings.

## Files

- `jar.js` pure logic (no DOM): cleaning, caps, random draw, export, storage; `art.js` jar SVG; `app.js` UI wiring; `sw.js` offline cache; `styles.css`
- `shell.js`, `share.js`, `series-config.*`, `tokens/`, `scripts/check-repo.mjs` come from the plain template (do not edit)
- `og/og.png` original Open Graph image (1200 x 630); its OG tags point at https://gift-09-gratitude-jar.vercel.app/

## Attributions

All graphics (jar, paper slips, Open Graph image) are original inline SVG; no third-party fonts, images or code. System fonts only.

## License

MIT, see `LICENSE`. Hosting: Vercel (`*.vercel.app`).
