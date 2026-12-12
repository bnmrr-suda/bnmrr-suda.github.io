# Virtual Escape Room (game)

Five AR escape rooms in one app: The Clockmaker's Room, The Pharaoh's Tomb, Deep Sea Station,
The Wizard's Library and The Pirate's Cabin. Each is about 40 minutes, 12 clues, 3 levels.
See ROOMS.md for every story, riddle and answer.

Live: https://bnmrr-suda.github.io/escape/ (add `?practice` to click through on a PC,
`&room=tomb` to pre-select a room).

## Files
- `index.html`, `style.css`: the screens
- `game.js`: the engine (timer, levels, hints, scanner, AR, anti-cheat, back button)
- `models.js`: 3D props made from simple shapes
- `rooms/*.js`: one file per room. Copy one to make a new room, then add a <script> line
  for it in index.html and its path to `sw.js`
- `lib/`: three.js 0.160.0 (MIT) and jsQR 1.4.0 (Apache 2.0), bundled
- `sw.js`, `manifest.webmanifest`, `icons/`: offline play and app install

## Cards
One set of 8 cards (VER:SEAT, LIGHT, SHELF, WINDOW, PICTURE, TABLE, CORNER, DOOR) works in
every room. The first Clockmaker cards (CLOCKROOM:...) still work.

## Anti-cheat
Leaving the game for over 2 s, or closing it for over 10 s, marks it compromised.
The phone's back button steps back inside the game and never leaves it.
