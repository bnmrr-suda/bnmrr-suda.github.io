// Capture the Flag: game rules. The game state is never stored: every phone rebuilds it from the shared
// list of events (tags, rescues, flag grabs, bonus pick-ups...), sorted by time, so all phones agree.
(function (root) {
  const C = {};
  C.ROLES = {
    sniper: { name: 'Sniper', icon: '🎯', does: 'Scan the card on an enemy player\'s back to tag them.' },
    medic: { name: 'Medic', icon: '✚', does: 'Go to the prison and scan a team-mate\'s card to free them.' },
    task: { name: 'Task force', icon: '🧭', does: 'Find the enemy flag in AR, grab it and bring it back to your base.' },
  };
  C.BONUS = {
    life: { name: 'Extra life', icon: '❤️', text: 'You get one more life.' },
    strike: { name: 'Knockout code', icon: '⚡', text: 'You can tag out one enemy player by scanning their card, whatever your role.' },
    coin: { name: 'Map coin', icon: '🪙', text: 'Your team\'s search circle around the enemy flag gets smaller.' },
    move: { name: 'Move-flag pass', icon: '🚩', text: 'Your team can move its own flag to a new place once.' },
  };
  C.COLORS = ['#d64545', '#2f6fdb', '#2e9e5b', '#e3b505'];
  C.TEAM_NAMES = ['Red', 'Blue', 'Green', 'Yellow'];
  C.CARD_COLOURS = ['Red', 'Blue', 'Green', 'Yellow']; // card colour by team slot t1..t4; team names can change per game
  C.TEAM_SIZE = 10;
  C.IMMUNE_MS = 20000;   // after a tag or a rescue, a player cannot be tagged again for this long
  C.CAPTURE_M = 15;      // how close the task force must be to grab a flag
  C.BONUS_M = 15;        // how close anyone must be to pick up a bonus
  C.BASE_M = 25;         // how close you must be to your base to reset, or to bring a flag home
  C.PRISON_M = 40;       // how close a medic must be to the prison to free someone
  C.AR_SEE_FLAG_M = 45;  // the enemy flag shows up in AR from this distance
  C.AR_SEE_BONUS_M = 80;

  // ---- geometry ----
  const RAD = Math.PI / 180;
  C.dist = (a, b) => {
    if (!a || !b) return Infinity;
    const dLat = (b.lat - a.lat) * RAD, dLng = (b.lng - a.lng) * RAD;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  // metres east / north of a, to b
  C.enu = (a, b) => ({ e: (b.lng - a.lng) * RAD * 6371000 * Math.cos(a.lat * RAD), n: (b.lat - a.lat) * RAD * 6371000 });
  C.move = (a, e, n) => ({ lat: a.lat + n / 6371000 / RAD, lng: a.lng + e / (6371000 * Math.cos(a.lat * RAD)) / RAD });

  // ---- seeded randomness ----
  C.rng = (seed) => {
    let h = 1779033703 ^ String(seed).length;
    for (const ch of String(seed)) { h = Math.imul(h ^ ch.charCodeAt(0), 3432918353); h = (h << 13) | (h >>> 19); }
    return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  };
  C.makeBonuses = (center, radius, count, seed, mix) => {
    const r = C.rng(seed), out = [];
    mix = mix || { coin: 5, life: 2, strike: 2, move: 1 };
    const bag = []; for (const k in mix) for (let i = 0; i < mix[k]; i++) bag.push(k);
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(0.04 + r() * 0.96) * radius * 0.92;
      const p = C.move(center, Math.cos(a) * d, Math.sin(a) * d);
      out.push({ lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6), type: bag[Math.floor(r() * bag.length)] });
    }
    return out;
  };

  // Where the team should search for an enemy flag: a circle that shrinks with every map coin, until the flag itself is shown.
  C.searchArea = (cfg, st, myTeam, enemy) => {
    const f = st.teams[enemy] && st.teams[enemy].flag;
    if (!f) return null;
    const need = cfg.coins || 3, coins = (st.teams[myTeam] || {}).coins || 0;
    if (coins >= need) return { exact: true, lat: f.lat, lng: f.lng, r: 0 };
    const r0 = cfg.searchR || 150, r = r0 * (1 - 0.7 * coins / need);
    const g = C.rng(cfg.code + enemy + myTeam + coins + f.lat.toFixed(5) + f.lng.toFixed(5));
    const a = g() * Math.PI * 2, d = g() * r * 0.75;
    const c = C.move(f, Math.cos(a) * d, Math.sin(a) * d);
    return { exact: false, lat: c.lat, lng: c.lng, r };
  };

  // ---- state ----
  C.fresh = (cfg) => {
    const st = { phase: 'setup', startedAt: 0, endsAt: 0, winner: null, reason: '', players: {}, teams: {}, bonusTaken: {}, log: [] };
    for (const t of cfg.teams) st.teams[t.id] = { flag: (cfg.flags && cfg.flags[t.id]) || null, coins: 0, takenBy: null, out: false, tags: 0 };
    for (const p of cfg.players) st.players[p.id] = { lives: cfg.lives || 1, out: false, down: false, immuneUntil: 0, strike: 0, move: 0, carrying: null, tags: 0, saves: 0, outAt: 0 };
    return st;
  };
  const byT = (a, b) => (a.t - b.t) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  C.sortEvents = (evs) => evs.slice().sort(byT);

  // Each team's base: set by the host. Tagged players with lives left walk back to it to reset.
  C.baseOf = (cfg, team) => (cfg.bases && cfg.bases[team]) || null;
  C.baseReset = (cfg, team) => cfg.baseReset !== false && !!C.baseOf(cfg, team);
  // Where a carried flag must be brought: the team's base, or its flag spot when it has no base.
  C.homeOf = (cfg, st, team) => C.baseOf(cfg, team) || (st.teams[team] && st.teams[team].flag) || null;

  C.compute = (cfg, events, now) => {
    const P = (id) => cfg.players.find((p) => p.id === id);
    const T = (id) => cfg.teams.find((t) => t.id === id);
    const nm = (id) => { const p = P(id); return p ? p.name : '?'; };
    let st = C.fresh(cfg);
    const evs = C.sortEvents(events || []);
    const log = (e, text, kind) => st.log.push({ t: e.t, text, kind: kind || '', id: e.id, k: e.k, by: e.by, target: e.target, team: e.team });
    const over = (t, winner, reason) => { st.phase = 'over'; st.winner = winner; st.reason = reason; st.endedAt = t; };
    const timeUp = (t) => {
      if (st.phase !== 'running' || t < st.endsAt) return;
      const ranked = cfg.teams.filter((x) => !st.teams[x.id].out).map((x) => [x.id, st.teams[x.id].tags]).sort((a, b) => b[1] - a[1]);
      const win = ranked.length && (ranked.length === 1 || ranked[0][1] > ranked[1][1]) ? ranked[0][0] : null;
      over(st.endsAt, win, 'time');
      st.log.push({ t: st.endsAt, text: 'Time is up. ' + (win ? T(win).name + ' win on tags.' : 'It is a draw.'), kind: 'end' });
    };
    const wipeCheck = (e) => {
      for (const t of cfg.teams) {
        const ps = cfg.players.filter((p) => p.team === t.id);
        if (ps.length && !st.teams[t.id].out && ps.every((p) => st.players[p.id].out)) { st.teams[t.id].out = true; log(e, 'Every ' + t.name + ' player is in prison. ' + t.name + ' are out of the game.', 'end'); }
      }
      const left = cfg.teams.filter((t) => cfg.players.some((p) => p.team === t.id) && !st.teams[t.id].out);
      if (left.length === 1 && cfg.teams.filter((t) => cfg.players.some((p) => p.team === t.id)).length > 1) { over(e.t, left[0].id, 'wipe'); log(e, left[0].name + ' win: the last team standing.', 'end'); }
    };
    const dropFlag = (e, pid) => {
      const p = st.players[pid];
      if (p && p.carrying) { st.teams[p.carrying].takenBy = null; log(e, nm(pid) + ' dropped the ' + T(p.carrying).name + ' flag. It is back at its spot.', 'flag'); p.carrying = null; }
    };

    for (const e of evs) {
      if (e.k === 'reset') { const prev = st; st = C.fresh(cfg); for (const t of cfg.teams) st.teams[t.id].flag = (e.flags && e.flags[t.id]) || prev.teams[t.id].flag; log(e, 'The host reset the game.', 'host'); continue; }
      timeUp(e.t);
      const me = st.players[e.by], pi = P(e.by);
      switch (e.k) {
        case 'flag': {
          const t = st.teams[e.team]; if (!t || typeof e.lat !== 'number') break;
          if (st.phase === 'setup') { if (e.host || (pi && pi.team === e.team)) { t.flag = { lat: e.lat, lng: e.lng }; log(e, T(e.team).name + ' placed their flag.', 'flag'); } }
          else if (st.phase === 'running' && me && pi.team === e.team && !me.out && !me.down && me.move > 0 && !t.takenBy) { me.move--; t.flag = { lat: e.lat, lng: e.lng }; log(e, T(e.team).name + ' moved their flag!', 'flag'); }
          break;
        }
        case 'start':
          if (st.phase === 'setup') { st.phase = 'running'; st.startedAt = e.t; st.endsAt = e.t + (cfg.minutes || 30) * 60000; log(e, 'The game has started. Good luck!', 'host'); }
          break;
        case 'stop':
          if (st.phase === 'running') { over(e.t, null, 'host'); log(e, 'The host ended the game.', 'end'); }
          break;
        case 'hit': {
          const tg = st.players[e.target], tp = P(e.target);
          if (st.phase !== 'running' || !me || !tg || me.out || me.down || tg.out || tg.down || tp.team === pi.team) break;
          if (e.t < tg.immuneUntil) break;
          if (e.via === 'strike') { if (me.strike < 1) break; me.strike--; } else if (pi.role !== 'sniper') break;
          tg.lives--; me.tags++; st.teams[pi.team].tags++; tg.immuneUntil = e.t + C.IMMUNE_MS;
          dropFlag(e, e.target);
          if (tg.lives <= 0) { tg.out = true; tg.down = false; tg.outAt = e.t; tg.lives = 0; log(e, nm(e.by) + ' tagged ' + nm(e.target) + (e.via === 'strike' ? ' with a knockout code' : '') + '. ' + nm(e.target) + ' goes to prison.', 'hit'); }
          else {
            const back = C.baseReset(cfg, tp.team);
            if (back) tg.down = true;
            log(e, nm(e.by) + ' tagged ' + nm(e.target) + (e.via === 'strike' ? ' with a knockout code' : '') + '. ' + tg.lives + (tg.lives === 1 ? ' life' : ' lives') + ' left' + (back ? '; back to base to reset.' : '.'), 'hit');
          }
          wipeCheck(e);
          break;
        }
        case 'revive': {
          const tg = st.players[e.target], tp = P(e.target);
          if (st.phase !== 'running' || !me || !tg || me.out || me.down || !tg.out || pi.role !== 'medic' || tp.team !== pi.team) break;
          tg.out = false; tg.lives = 1; tg.immuneUntil = e.t + C.IMMUNE_MS; me.saves++;
          log(e, nm(e.by) + ' freed ' + nm(e.target) + ' from prison.', 'save');
          break;
        }
        case 'grab': {
          const ft = st.teams[e.team];
          if (st.phase !== 'running' || !me || me.out || me.down || pi.role !== 'task' || me.carrying || !ft || !ft.flag || ft.takenBy || e.team === pi.team) break;
          if (cfg.mode === 'instant') { log(e, nm(e.by) + ' captured the ' + T(e.team).name + ' flag!', 'flag'); over(e.t, pi.team, 'flag'); log(e, T(pi.team).name + ' win!', 'end'); break; }
          me.carrying = e.team; ft.takenBy = e.by;
          log(e, nm(e.by) + ' grabbed the ' + T(e.team).name + ' flag! Stop them before they get home.', 'flag');
          break;
        }
        case 'respawn':
          if (st.phase !== 'running' || !me || me.out || !me.down) break;
          me.down = false; me.immuneUntil = e.t + C.IMMUNE_MS;
          log(e, nm(e.by) + ' is back in the game.', 'save');
          break;
        case 'bank':
          if (st.phase !== 'running' || !me || me.out || me.down || !me.carrying) break;
          log(e, nm(e.by) + ' brought the ' + T(me.carrying).name + ' flag home!', 'flag');
          over(e.t, pi.team, 'flag'); log(e, T(pi.team).name + ' win!', 'end');
          break;
        case 'drop':
          if (me) dropFlag(e, e.by);
          break;
        case 'bonus': {
          const b = (cfg.bonuses || [])[e.idx];
          if (st.phase !== 'running' || !me || me.out || me.down || !b || st.bonusTaken[e.idx]) break;
          st.bonusTaken[e.idx] = e.by;
          if (b.type === 'life') me.lives++;
          else if (b.type === 'strike') me.strike++;
          else if (b.type === 'move') me.move++;
          else if (b.type === 'coin') st.teams[pi.team].coins++;
          log(e, nm(e.by) + ' found a ' + C.BONUS[b.type].name.toLowerCase() + '.', 'bonus');
          break;
        }
      }
    }
    if (now != null) timeUp(now);
    return st;
  };

  // Text on the player cards. Format: CTF1|GAMECODE|PLAYERID
  C.cardText = (code, pid) => 'CTF1|' + code + '|' + pid;
  // Reusable cards (Red 1-10, Blue 1-10, Green 1-10, Yellow 1-10) work in every game: CTF1|CARD|t2-7 is Blue 7.
  // The player who joins with a card gets the id t2p7; a player the host typed in can be given a card number.
  C.numberText = (team, n) => 'CTF1|CARD|' + team + '-' + n;
  C.cardPid = (team, n) => team + 'p' + n;
  C.cardLabel = (team, n) => (C.CARD_COLOURS[+String(team).slice(1) - 1] || '?') + ' ' + n;
  C.parseCard = (text) => {
    const t = String(text).trim();
    const k = /^CTF1\|CARD\|(t[1-4])-(\d{1,2})$/.exec(t);
    if (k) return { team: k[1], n: +k[2] };
    const m = /^CTF1\|([A-Z0-9]{4,8})\|([a-z0-9]{2,12})$/.exec(t);
    return m ? { code: m[1], pid: m[2] } : null;
  };
  C.playerByCard = (cfg, team, n) => (cfg.players || []).find((p) => p.id === C.cardPid(team, n) || (p.team === team && p.card != null && +p.card === +n)) || null;
  C.cardOf = (p) => { const m = /^(t[1-4])p(\d{1,2})$/.exec(p.id); return m ? { team: m[1], n: +m[2] } : p.card != null ? { team: p.team, n: +p.card } : null; };
  // End-of-game stats: who tagged whom, who freed whom.
  C.stats = (cfg, st) => {
    const out = {};
    for (const p of cfg.players) out[p.id] = { tagged: [], taggedBy: [], freed: [], grabs: 0 };
    for (const l of st.log) {
      if (l.k === 'hit' && out[l.by] && out[l.target]) { out[l.by].tagged.push(l.target); out[l.target].taggedBy.push(l.by); }
      if (l.k === 'revive' && out[l.by]) out[l.by].freed.push(l.target);
      if (l.k === 'grab' && l.kind === 'flag' && out[l.by]) out[l.by].grabs++;
    }
    return out;
  };

  if (typeof module === 'object' && module.exports) module.exports = C; else root.CTF = C;
})(typeof window !== 'undefined' ? window : globalThis);
