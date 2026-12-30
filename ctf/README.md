# AR Capture the Flag

Outdoor game for 2 to 4 teams. Live at https://bnmrr-suda.github.io/ctf/

## How a game runs
1. **Host mode** (admin password, default `admin`): name the teams, add players and give each a role, pick lives, minutes,
   coins needed and the win rule. Tap the map to set the play-area centre, the prison, each team's base and (optionally) each team's flag.
   Tap **Save and share the game**. Print the **40 player cards** once (Red, Blue, Green and Yellow 1 to 10): they work in
   every game. Team names can change per game; the card colour stays (Red cards play for team 1, and so on).
2. Players tap **Scan my player card** (or **Join a game**), type the game code, then type their name and pick a role.
   Without scanning, they pick their card's colour and number. A player's id is their card (`t2p7` = Blue 7).
   At the end, **Player stats** shows who tagged whom and who freed whom.
3. Before the start each team places its flag (where they stand, or on the map). The host taps **Start the game**.
4. Snipers scan enemy cards to tag them. Each tag costs a life, and a player with lives left must walk back to their
   team's base (marked by the host; teams can't move it) and tap **Reset at base** before they can tag, grab or pick up
   anything again (they can't be tagged on the way; 20 s protection after the reset). With no lives left a player walks to
   the prison. Medics free team-mates by scanning their card at the prison.
5. Task force players search the dashed circle for the enemy flag. Within 45 m it shows up in AR; within 15 m they tap it to
   grab it, then carry it back to their own base and tap **Bring the flag home**. A carrier who is tagged drops it.
6. Bonus items (? on the map) are picked up in AR within 15 m: extra life, knockout code (tag one enemy whatever your role),
   map coin (shrinks the search circle; enough coins reveal the flag), move-flag pass.
7. The game ends when a flag is brought home, a whole team is in prison, time runs out (most tags wins) or the host ends it.

## How it works
- `rules.js`: the rules. No game state is stored: every phone rebuilds it from the shared list of events sorted by time.
- `sync.js`: Firebase Realtime Database through REST (EventSource stream + PUT). Writes made with no signal wait in a queue
  on the phone and are sent later. Without a database address the game runs on one device only (practice).
- `game.js`: player screens, map (Leaflet + OpenStreetMap / Esri satellite), card scanner (BarcodeDetector or jsQR),
  AR view (camera + compass + GPS with three.js), host mode and card printing (qrcode-generator).
- Data layout: `ctf1/<CODE>/cfg`, `ctf1/<CODE>/ev/<id>`, `ctf1/<CODE>/pos/<playerId>`.
- Database rules: read/write allowed only under `ctf1/$game`.
- `?practice`: tap the map to move yourself and pretend to scan cards (desk testing).
- `?db=https://...`: use another database for this visit.

Libraries in `lib/`: Leaflet (BSD-2), three.js (MIT), jsQR (Apache-2.0), qrcode-generator (MIT).
