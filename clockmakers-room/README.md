# The Clockmaker's Room: AR prototype (Act 1)

Plays clues 1 to 3 of the design: find the hidden pocket watch in AR, scan the SEAT card and
solve riddle A at the chosen level, then scan the LIGHT card and pick up the brass key in AR.

## What you need
- An Android phone that supports Google Play Services for AR (ARCore), with Chrome.
- The printed QR cards (`../clockmakers-room-qr-cards.pdf`). Only SEAT and LIGHT are used so far.
- The `game` folder hosted on any **HTTPS** address. No PC server is needed: it is a static page
  (index.html, game.js, style.css and the lib folder).

## Hosting (pick one)
- **GitHub Pages:** put the `game` folder in a GitHub repository and turn on Pages. The address
  looks like `https://<you>.github.io/<repo>/`.
- **Netlify or any static host:** upload the `game` folder as the site.
Opening `index.html` straight from the folder will not work for the camera or AR: browsers allow
them only over HTTPS.

## Try it on a PC first
Add `?practice` to the address (for example `https://.../index.html?practice`). Practice mode has
buttons in place of the camera and AR, so you can click through the whole flow.

## Anti-cheat
Leaving the game screen (switching apps, another tab, locking the phone) for more than 2 seconds
marks the game **compromised**; the result screen shows it. Closing or reloading the page for more
than 10 seconds does the same. A page cannot stop the player leaving; it can only detect it.
Tune `LEAVE_LIMIT_MS` and `RELOAD_LIMIT_MS` at the top of `game.js`.

## Files
- `index.html`, `style.css`, `game.js`: the game
- `lib/three.module.min.js` (three.js 0.160.0, MIT) and `lib/jsQR.js` (jsQR 1.4.0, Apache 2.0):
  bundled so the game needs no outside downloads
