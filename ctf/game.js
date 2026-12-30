// AR Capture the Flag: the player and host app.
import * as THREE from 'three';

const CTF = window.CTF, Sync = window.CTFSync;
// The shared Firebase Realtime Database for this site. Host mode can use another one.
const DEFAULT_DB = 'https://ar-capture-the-flag-default-rtdb.europe-west1.firebasedatabase.app';

const $ = (id) => document.getElementById(id);
const show = (el, on = true) => el.classList.toggle('hidden', !on);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (sec) => { sec = Math.max(0, Math.round(sec)); return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'); };
const m = (d) => d === Infinity || d == null ? '?' : d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km';
const params = new URLSearchParams(location.search);
const PRACTICE = params.has('practice');
const IN_APP_HOST = () => params.has('app') && params.has('host');
const ls = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }, del(k) { try { localStorage.removeItem(k); } catch (e) {} } };
const dbUrl = () => params.get('db') || ls.get('ctf-db', '') || DEFAULT_DB || 'local';
const newCode = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)]; return s; };
const newId = () => Math.random().toString(36).slice(2, 8);
const CID = ls.get('ctf-cid', null) || (() => { const c = newId(); ls.set('ctf-cid', c); return c; })();
let seq = ls.get('ctf-seq', 0);

// ---------- modal ----------
let modalOk = null, modalAlt = null, formThen = null;
function modal({ title, html = '', ok = 'OK', onOk = null, alt = null, onAlt = null }) {
  $('mTitle').textContent = title; $('mBody').innerHTML = html; $('mOk').textContent = ok;
  show($('mForm'), false); show($('mAlt'), !!alt); if (alt) $('mAlt').textContent = alt;
  modalOk = onOk; modalAlt = onAlt; show($('modal'));
}
function closeModal(which) { show($('modal'), false); const f = which === 'alt' ? modalAlt : modalOk; modalOk = modalAlt = null; formThen = null; if (f) f(); }
const modalOpen = () => !$('modal').classList.contains('hidden');
$('mOk').onclick = () => closeModal('ok');
$('mAlt').onclick = () => closeModal('alt');
function formModal(title, intro, { type = 'text', placeholder = '', button = 'OK', then }) {
  modal({ title, html: '<p>' + intro + '</p>', ok: 'Cancel' });
  show($('mForm')); $('mInput').type = type; $('mInput').value = ''; $('mInput').placeholder = placeholder;
  $('mFeedback').textContent = ''; $('mFeedback').className = 'feedback'; $('mSubmit').textContent = button; formThen = then;
  setTimeout(() => $('mInput').focus(), 50);
}
$('mForm').onsubmit = async (e) => { e.preventDefault(); if (formThen) { const bad = await formThen($('mInput').value); if (bad) { $('mFeedback').textContent = bad; $('mFeedback').className = 'feedback bad'; } } };
const formDone = () => { formThen = null; show($('modal'), false); modalOk = null; };
const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };

// ---------- admin password ----------
const ADMIN_KEY = 'ctf-admin-hash';
async function hash(text) {
  try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('ctf:' + text)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); }
  catch (e) { return 'plain:' + text; }
}
async function checkAdmin(pw) { return (await hash(pw)) === (ls.get(ADMIN_KEY, null) || await hash('admin')); }
function askPassword(title, then, intro = 'Enter the admin password.') {
  formModal(title, intro, { type: 'password', placeholder: 'Admin password', then: async (v) => { if (!(await checkAdmin(v))) return 'Wrong password.'; formDone(); then(); } });
  if (IN_APP_HOST() && $('host').classList.contains('hidden')) { $('mOk').textContent = 'Try again'; modalOk = () => askPassword(title, then, intro); }
}

// ---------- location ----------
let myPos = null, geoWatch = null, geoError = '';
const posListeners = new Set();
function startGeo() {
  if (PRACTICE || geoWatch != null || !navigator.geolocation) { if (!navigator.geolocation && !PRACTICE) geoError = 'This browser cannot read your location.'; return; }
  geoWatch = navigator.geolocation.watchPosition((p) => {
    geoError = '';
    myPos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() };
    posListeners.forEach((f) => f());
  }, (err) => { geoError = err.code === 1 ? 'Location is blocked. Allow location for this site in the browser settings.' : 'Waiting for GPS...'; posListeners.forEach((f) => f()); },
  { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
}
function setPracticePos(ll) { myPos = { lat: ll.lat, lng: ll.lng, acc: 3, t: Date.now() }; posListeners.forEach((f) => f()); }

// ---------- maps ----------
function makeMap(el) {
  const map = L.map(el, { zoomControl: true, attributionControl: true }).setView([35.17, 33.36], 3);
  const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
  const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imagery &copy; Esri' });
  L.control.layers({ Map: osm, Satellite: sat }, null, { position: 'topright' }).addTo(map);
  map.layer = L.layerGroup().addTo(map);
  return map;
}
const pin = (html, cls = '', size = 34) => L.divIcon({ className: 'pin ' + cls, html, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
const flagIcon = (color, extra = '') => pin(`<span class="flagpin" style="--c:${color}">⚑</span>${extra}`, 'flag', 36);
const dot = (color, label, cls = '') => pin(`<span class="dot ${cls}" style="--c:${color}">${esc(label)}</span>`, '', 30);
const initials = (n) => String(n).split(/\s+/).map((w) => w[0] || '').join('').slice(0, 2).toUpperCase();

// ============================================================
// Player
// ============================================================
let me = null;      // { code, pid, db }
let sync = null, cfg = null, st = null, player = null, team = null;
let map = null, fitted = false, mapMode = null, seenLog = null, lastPosSent = null, wakeLock = null;
const teamOf = (id) => cfg.teams.find((t) => t.id === id) || { name: '?', color: '#888' };
const playerOf = (id) => cfg.players.find((p) => p.id === id);
const P = () => st && me ? st.players[me.pid] : null;

function eventFire(k, data = {}) {
  seq++; ls.set('ctf-seq', seq);
  const t = Date.now(), id = t.toString(36) + '-' + CID + '-' + seq;
  const ev = Object.assign({ t, k }, data);
  sync.set('ev/' + id, ev);
  recompute();
  return st.log.find((l) => l.id === id) || null;
}

async function joinGame(code, pid, db, card) {
  db = db || dbUrl();
  let c = null;
  try { c = await Sync.fetchCfg(db, code); } catch (e) {
    return modal({ title: 'No connection', html: '<p>The game could not be reached. Check you have mobile data or Wi-Fi, then try again.</p>' });
  }
  if (!c) return modal({ title: 'Game not found', html: '<p>There is no game with the code <b>' + esc(code) + '</b> yet. Ask the host to tap <b>Save and share the game</b> first.</p>' });
  if (card) {
    const ex = CTF.playerByCard(c, card.team, card.n);
    if (ex) { me = { code, pid: ex.id, db }; ls.set('ctf-me', me); enterGame(true); return; }
    if (!c.teams.some((t) => t.id === card.team)) return modal({ title: 'Card not used in this game', html: '<p>Game ' + esc(code) + ' has ' + c.teams.length + ' teams, so the ' + esc(CTF.cardLabel(card.team, card.n).split(' ')[0]) + ' cards are not used. Ask the host for another card.</p>' });
    return pickPlayer(c, code, db, card);
  }
  if (!pid) return pickPlayer(c, code, db);
  const p = c.players.find((x) => x.id === pid);
  if (!p) return modal({ title: 'Card not in this game', html: '<p>That card is not on the player list of game ' + esc(code) + '. Ask the host to check the list and print the cards again.</p>' });
  me = { code, pid, db }; ls.set('ctf-me', me);
  enterGame(true);
}
function pickPlayer(c, code, db, card) {
  const counts = (tid) => Object.keys(CTF.ROLES).map((r) => CTF.ROLES[r].icon + ' ' + c.players.filter((p) => p.team === tid && p.role === r).length).join('  ');
  let team = card ? card.team : null, num = card ? card.n : null, role = null;
  const cardTeam = card && c.teams.find((t) => t.id === card.team);
  const numbers = (tid) => Array.from({ length: CTF.TEAM_SIZE }, (_, i) => i + 1).map((n) => { const who = CTF.playerByCard(c, tid, n); return `<button type="button" class="numbtn" data-n="${n}" ${who ? 'disabled title="' + esc(who.name) + '"' : ''}>${n}</button>`; }).join('');
  $('joinPick').innerHTML = `<h2 class="joinHead">${esc(c.name || 'Capture the Flag')} · game ${esc(code)}</h2>
    ${card ? `<p class="cardIs" style="--c:${cardTeam.color}"><i></i>Card <b>${esc(CTF.cardLabel(card.team, card.n))}</b>: you play for <b>${esc(cardTeam.name)}</b>.</p>` : ''}
    <label for="jName">Your name</label><input id="jName" maxlength="20" autocomplete="off" placeholder="Your name">
    ${card ? '' : `<p class="label">Your card's colour</p><div id="jTeams" class="picks">${c.teams.map((t) => `<button type="button" class="pickbtn" data-team="${t.id}"><i style="--c:${t.color}"></i>${esc(CTF.CARD_COLOURS[+t.id.slice(1) - 1] || t.name)}${(CTF.CARD_COLOURS[+t.id.slice(1) - 1] || t.name) !== t.name ? ' · ' + esc(t.name) : ''}<small>${c.players.filter((p) => p.team === t.id).length} players · ${counts(t.id)}</small></button>`).join('')}</div>
    <p class="label">Your card's number</p><div id="jNums" class="nums"><p class="small">Pick the colour first.</p></div>`}
    <p class="label">Pick your role</p><div id="jRoles" class="picks">${Object.keys(CTF.ROLES).map((r) => `<button type="button" class="pickbtn role" data-role="${r}"><b>${CTF.ROLES[r].icon} ${CTF.ROLES[r].name}</b><span>${CTF.ROLES[r].does}</span></button>`).join('')}</div>
    <p id="jMsg" class="small bad"></p>
    <button id="jGo" class="big">Join the game</button>
    ${c.players.length && !card ? '<p class="label">Already on the list? Tap your name</p>' + c.teams.map((t) => c.players.filter((p) => p.team === t.id).map((p) => `<button class="pickbtn existing" data-pid="${p.id}"><i style="--c:${t.color}"></i>${esc(p.name)} <small>${esc(t.name)} · ${CTF.ROLES[p.role].name}</small></button>`).join('')).join('') : ''}`;
  const box = $('joinPick');
  const press = (sel, attr, v) => box.querySelectorAll(sel).forEach((b) => b.setAttribute('aria-pressed', b.dataset[attr] === v));
  const wireNums = () => box.querySelectorAll('.numbtn').forEach((b) => { b.onclick = () => { num = +b.dataset.n; box.querySelectorAll('.numbtn').forEach((x) => x.setAttribute('aria-pressed', x === b)); }; });
  box.querySelectorAll('[data-team]').forEach((b) => { b.onclick = () => { team = b.dataset.team; num = null; press('[data-team]', 'team', team); $('jNums').innerHTML = numbers(team); wireNums(); }; });
  box.querySelectorAll('[data-role]').forEach((b) => { b.onclick = () => { role = b.dataset.role; press('[data-role]', 'role', role); }; });
  box.querySelectorAll('.existing').forEach((b) => { b.onclick = () => { me = { code, pid: b.dataset.pid, db }; ls.set('ctf-me', me); enterGame(true); }; });
  $('jGo').onclick = () => {
    const name = $('jName').value.trim().replace(/\s+/g, ' ');
    const bad = !name ? 'Type your name.' : !team ? 'Pick the colour of your card.' : !num ? 'Pick the number on your card.' : !role ? 'Pick a role.' : CTF.playerByCard(c, team, num) ? 'Card ' + CTF.cardLabel(team, num) + ' is already taken.' : c.players.some((p) => p.name.toLowerCase() === name.toLowerCase()) ? 'Someone already has that name. Add an initial.' : '';
    if (bad) { $('jMsg').textContent = bad; return; }
    const p = { id: CTF.cardPid(team, num), name, team, role, card: num, t: Date.now() };
    me = { code, pid: p.id, db }; ls.set('ctf-me', me);
    enterGame(true);
    sync.set('joined/' + p.id, p);
    modal({ title: 'Welcome, ' + esc(name) + '!', html: '<p>You are on <b>' + esc(c.teams.find((t) => t.id === team).name) + '</b> as a <b>' + CTF.ROLES[role].name + '</b>.</p><p>' + CTF.ROLES[role].does + '</p><p>Wear card <b>' + esc(CTF.cardLabel(team, num)) + '</b> on your back.</p>' });
  };
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  setTimeout(() => $('jName').focus(), 300);
}

function enterGame(first) {
  show($('start'), false); show($('host'), false); show($('game'));
  if (sync) sync.close();
  fitted = false; seenLog = null; cfg = null; st = null;
  sync = new Sync({ db: me.db, code: me.code, onChange: () => recompute(), onStatus: () => renderNet() }).open();
  if (!map) {
    map = makeMap($('map'));
    map.on('click', onMapClick);
  }
  setTimeout(() => map.invalidateSize(), 50);
  startGeo();
  posListeners.add(onMyPos);
  if (PRACTICE) $('netLine').textContent = 'Practice: tap the map to walk there.';
  keepAwake();
  if (first) seenLog = null;
}
function onMyPos() { sendPos(); if (cfg) { renderGame(); } }
function sendPos() {
  if (!sync || !myPos || !me) return;
  const now = Date.now();
  if (lastPosSent && now - lastPosSent.t < 4000 && CTF.dist(lastPosSent, myPos) < 3) return;
  if (lastPosSent && now - lastPosSent.t < 15000 && CTF.dist(lastPosSent, myPos) < 2) return;
  lastPosSent = { lat: myPos.lat, lng: myPos.lng, t: now };
  sync.set('pos/' + me.pid, { lat: +myPos.lat.toFixed(6), lng: +myPos.lng.toFixed(6), acc: Math.round(myPos.acc || 0), t: now });
}
async function keepAwake() { try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch (e) {} }
document.addEventListener('visibilitychange', () => { if (!document.hidden && me) keepAwake(); });

function recompute() {
  if (!sync) return;
  cfg = sync.cfg;
  if (!cfg) { renderNet(); return; }
  st = CTF.compute(cfg, sync.events(), Date.now());
  player = playerOf(me.pid); team = player ? teamOf(player.team) : null;
  if (!player) { $('objTitle').textContent = 'You are no longer on the player list'; return; }
  alertNew();
  renderGame();
  if (arOn) arRefreshTargets();
}

function alertNew() {
  const ids = st.log.map((l) => l.id + l.text);
  if (seenLog == null) { seenLog = new Set(ids); return; }
  const fresh = st.log.filter((l) => !seenLog.has(l.id + l.text));
  ids.forEach((i) => seenLog.add(i));
  for (const l of fresh) {
    const mine = l.target === me.pid || l.kind === 'end' || l.k === 'start' || (l.k === 'grab' && l.team === player.team) || (l.k === 'flag' && l.team !== player.team && st.phase === 'running');
    if (!mine || (l.by === me.pid && l.k !== 'start' && l.kind !== 'end')) continue;
    buzz(l.target === me.pid ? [300, 100, 300] : 150);
    if (arOn) arMsg(l.text);
    else if (!modalOpen()) {
      const title = l.kind === 'end' ? (st.winner === player.team ? 'You win!' : st.winner ? 'Game over' : 'Game over') : l.target === me.pid ? (l.k === 'revive' ? 'You are free!' : st.players[me.pid].out ? 'You are out!' : 'You were hit!') : l.k === 'start' ? 'Go!' : 'Heads up';
      modal({ title, html: '<p>' + esc(l.text) + '</p>' + (l.target === me.pid && st.players[me.pid].out ? '<p>Walk to the prison (⛓ on the map) and wait for a medic from your team to scan your card.</p>' : l.target === me.pid && l.k === 'hit' && st.players[me.pid].down ? '<p>Go back to your base (🏠 on the map) and tap <b>Reset at base</b>.</p>' : '') });
    }
  }
}

function renderNet() {
  if (!sync) return;
  const s = sync.status, q = sync.pending();
  let t = sync.local ? 'This phone only (no shared database set).' : s === 'live' ? 'Connected.' : s === 'denied' ? 'The database refused access. Check its rules.' : s === 'offline' ? 'No signal. Your moves are saved and will be sent.' : 'Connecting...';
  if (q && !sync.local) t += ' ' + q + ' waiting to send.';
  if (geoError && !PRACTICE) t += ' ' + geoError;
  else if (myPos && !PRACTICE) t += ' GPS ±' + Math.round(myPos.acc) + ' m.';
  if (PRACTICE) t = 'Practice: tap the map to walk there. ' + t;
  $('netLine').textContent = t;
  if (!cfg) { $('objTitle').textContent = 'Loading the game...'; $('objText').textContent = ''; }
}

function myFlagSpot() { return st.teams[player.team].flag; }
function myHome() { return CTF.homeOf(cfg, st, player.team); }
const homeWord = () => CTF.baseOf(cfg, player.team) ? 'base' : 'flag spot';
function enemies() { return cfg.teams.filter((t) => t.id !== player.team); }

function renderGame() {
  const p = P(); if (!p) return;
  renderNet();
  // header
  $('teamTag').innerHTML = `<i class="sw" style="--c:${team.color}"></i>${esc(team.name)} · ${esc(player.name)}`;
  $('lives').innerHTML = p.out ? '<b class="outTag">OUT</b>' : '❤️'.repeat(Math.min(p.lives, 6)) + (p.lives > 6 ? '+' : '');
  renderTimer();
  const role = CTF.ROLES[player.role];
  $('roleLine').textContent = role.icon + ' ' + role.name + ' · game ' + me.code;
  // banner
  let banner = '';
  if (st.phase === 'over') banner = st.winner ? (st.winner === player.team ? '🏆 Your team won!' : teamOf(st.winner).name + ' won.') : 'Game over: a draw.';
  else if (p.out) banner = '⛓ You are in prison';
  else if (p.down) banner = '🏠 Go back to your base to reset';
  else if (p.carrying) banner = '⚑ You have the ' + teamOf(p.carrying).name + ' flag!';
  else if (st.teams[player.team].takenBy) banner = '⚠ ' + playerOf(st.teams[player.team].takenBy).name + ' has your flag!';
  $('banner').textContent = banner; show($('banner'), !!banner);
  $('banner').className = 'banner' + (p.out || p.down || st.teams[player.team].takenBy ? ' bad' : '');
  // objective
  const [title, text] = objective(p);
  $('objTitle').textContent = title; $('objText').innerHTML = text;
  // actions
  const running = st.phase === 'running', alive = running && !p.out;
  const home = myHome(), active = alive && !p.down;
  show($('placeFlag'), st.phase === 'setup');
  $('placeFlag').textContent = myFlagSpot() ? 'Move our flag' : 'Place our flag';
  show($('bankBtn'), active && !!p.carrying && cfg.mode !== 'instant');
  show($('respawnBtn'), alive && !!p.down);
  if (p.down) { const d = CTF.dist(myPos, CTF.baseOf(cfg, player.team)); $('respawnBtn').textContent = d <= CTF.BASE_M ? 'Reset at base' : 'Your base is ' + m(d) + ' away'; $('respawnBtn').disabled = !(d <= CTF.BASE_M); }
  if (p.carrying) { const d = CTF.dist(myPos, home); $('bankBtn').textContent = d <= CTF.BASE_M ? 'Bring the flag home' : 'Your ' + homeWord() + ' is ' + m(d) + ' away'; $('bankBtn').disabled = !(d <= CTF.BASE_M); }
  show($('arBtn'), alive || st.phase === 'setup');
  const canScan = active && (player.role === 'sniper' || player.role === 'medic' || p.strike > 0);
  show($('scanBtn'), canScan);
  show($('moveFlag'), active && p.move > 0);
  show($('dropBtn'), active && !!p.carrying);
  show($('statsBtn'), st.phase === 'over' && !!(sync.tree.share && sync.tree.share.stats));
  // bag
  const bag = [];
  if (p.strike) bag.push(`<span>⚡ Knockout code ×${p.strike}</span>`);
  if (p.move) bag.push(`<span>🚩 Move-flag pass ×${p.move}</span>`);
  bag.push(`<span>🪙 Team coins ${st.teams[player.team].coins}/${cfg.coins || 3}</span>`);
  const myCard = CTF.cardOf(player); if (myCard) bag.push(`<span>🪪 Card ${esc(CTF.cardLabel(myCard.team, myCard.n))}</span>`);
  if (p.tags) bag.push(`<span>🎯 Tags ${p.tags}</span>`);
  if (p.saves) bag.push(`<span>✚ Rescues ${p.saves}</span>`);
  $('bag').innerHTML = bag.join('');
  renderFeed($('feed'));
  renderMap();
}
function objective(p) {
  const need = cfg.coins || 3, coins = st.teams[player.team].coins;
  if (st.phase === 'setup') {
    return ['Get ready', (myFlagSpot() ? 'Your team\'s flag is placed. You can still move it before the start. ' : 'First, <b>place your team\'s flag</b> somewhere inside the play area: where you stand, or tap a spot on the map. ') +
      (CTF.baseOf(cfg, player.team) ? 'Your team\'s base is the 🏠 on the map: if you are hit, you go back there to reset. ' : '') + 'Wear your player card on your back (the host prints them). The game starts when the host taps Start.'];
  }
  if (st.phase === 'over') return ['Game over', esc(st.log.length ? st.log[st.log.length - 1].text : '')];
  if (p.out) {
    const d = CTF.dist(myPos, cfg.prison);
    return ['Go to prison', 'Walk to the prison (⛓ on the map' + (cfg.prison ? ', ' + m(d) + ' away' : '') + ') and wait. A medic from your team can free you by scanning your card.'];
  }
  if (p.down) { const d = CTF.dist(myPos, CTF.baseOf(cfg, player.team)); return ['Back to base', 'You were hit. Walk back to your team\'s base (🏠 on the map, ' + m(d) + ' away) and tap <b>Reset at base</b>. Until then you cannot tag, grab flags or pick up bonuses, and nobody can tag you.']; }
  if (p.carrying) { const d = CTF.dist(myPos, myHome()); return ['Run home!', 'Carry the ' + esc(teamOf(p.carrying).name) + ' flag back to your ' + homeWord() + ' (' + m(d) + ' away), then tap <b>Bring the flag home</b>. If you are tagged, the flag goes back.']; }
  if (player.role === 'sniper') return ['Hunt', 'Find enemy players and scan the card on their back to tag them. ' + (p.strike ? '' : '') + 'Pick up bonus items (? on the map) on the way.'];
  if (player.role === 'medic') {
    const caught = cfg.players.filter((x) => x.team === player.team && st.players[x.id].out);
    return caught.length ? ['Rescue', caught.map((x) => esc(x.name)).join(', ') + (caught.length === 1 ? ' is' : ' are') + ' in prison. Go to the prison (⛓ on the map, ' + m(CTF.dist(myPos, cfg.prison)) + ' away) and scan ' + (caught.length === 1 ? 'their card.' : 'their cards.')]
      : ['Support', 'Nobody from your team is in prison. Stay close to your team and pick up bonus items (? on the map).'];
  }
  const parts = enemies().map((t) => {
    const a = CTF.searchArea(cfg, st, player.team, t.id);
    if (!a) return esc(t.name) + ' have not placed a flag.';
    if (st.teams[t.id].takenBy) return 'The ' + esc(t.name) + ' flag is being carried by ' + esc(playerOf(st.teams[t.id].takenBy).name) + '.';
    return a.exact ? 'The <b>' + esc(t.name) + ' flag</b> is shown on the map, ' + m(CTF.dist(myPos, a)) + ' away.' : 'The ' + esc(t.name) + ' flag is somewhere in the dashed circle.';
  });
  return ['Find the flag', parts.join(' ') + ' It appears in AR when you are within ' + CTF.AR_SEE_FLAG_M + ' m; grab it from ' + CTF.CAPTURE_M + ' m. Map coins: ' + coins + '/' + need + (coins < need ? ' (each one shrinks the circle).' : '.')];
}
function renderTimer() {
  if (!st) return;
  let t = '--:--';
  if (st.phase === 'running') t = fmt((st.endsAt - Date.now()) / 1000);
  else if (st.phase === 'over') t = 'END';
  else t = 'READY';
  $('timer').textContent = t; $('timer3').textContent = t;
  $('timer').classList.toggle('low', st.phase === 'running' && st.endsAt - Date.now() < 120000);
}
function renderFeed(el, s = st) {
  const start = s.startedAt;
  el.innerHTML = s.log.slice(-10).reverse().map((l) => `<li class="${l.kind}"><time>${start && l.t >= start ? fmt((l.t - start) / 1000) : ''}</time>${esc(l.text)}</li>`).join('') || '<li>Nothing yet.</li>';
}

function statsHtml(c, s) {
  const S = CTF.stats(c, s), nm = (id) => { const p = c.players.find((x) => x.id === id); return p ? esc(p.name) : '?'; };
  const list = (ids) => { const n = {}; ids.forEach((i) => { n[i] = (n[i] || 0) + 1; }); return Object.keys(n).map((i) => nm(i) + (n[i] > 1 ? ' ×' + n[i] : '')).join(', ') || '–'; };
  const rows = c.players.slice().sort((a, b) => S[b.id].tagged.length - S[a.id].tagged.length || S[a.id].taggedBy.length - S[b.id].taggedBy.length);
  return '<div class="statsWrap"><table class="stats"><thead><tr><th>Player</th><th>Tagged</th><th>Tagged by</th><th>Freed</th></tr></thead><tbody>' + rows.map((p) => { const t = c.teams.find((x) => x.id === p.team) || { color: '#888' }, x = S[p.id];
    return `<tr><td><i style="--c:${t.color}"></i>${esc(p.name)}${x.grabs ? ' ⚑' : ''}</td><td><b>${x.tagged.length}</b> ${x.tagged.length ? '<small>' + list(x.tagged) + '</small>' : ''}</td><td><b>${x.taggedBy.length}</b> ${x.taggedBy.length ? '<small>' + list(x.taggedBy) + '</small>' : ''}</td><td>${x.freed.length ? '<b>' + x.freed.length + '</b> <small>' + list(x.freed) + '</small>' : '–'}</td></tr>`; }).join('') + '</tbody></table></div>';
}
$('statsBtn').onclick = () => modal({ title: 'Player stats', html: statsHtml(cfg, st) });

function renderMap() {
  const g = map.layer; g.clearLayers();
  const pos = sync.positions();
  if (cfg.center) L.circle([cfg.center.lat, cfg.center.lng], { radius: cfg.radius || 200, color: '#ffffff', weight: 2, dashArray: '6 6', fill: false, interactive: false }).addTo(g);
  if (cfg.prison) L.marker([cfg.prison.lat, cfg.prison.lng], { icon: pin('<span class="prison">⛓</span>', '', 34), interactive: false }).addTo(g);
  for (const t of cfg.teams) { const b = CTF.baseOf(cfg, t.id); if (b) L.marker([b.lat, b.lng], { icon: pin(`<span class="base" style="--c:${t.color}">🏠</span>`, '', 34), interactive: false }).addTo(g); }
  // bonuses
  (cfg.bonuses || []).forEach((b, i) => { if (!st.bonusTaken[i] && st.phase !== 'over') L.marker([b.lat, b.lng], { icon: pin('<span class="bonus">?</span>', '', 26), interactive: false }).addTo(g); });
  // own flag
  const mine = st.teams[player.team];
  if (mine.flag) L.marker([mine.flag.lat, mine.flag.lng], { icon: flagIcon(team.color, mine.takenBy ? '<b class="gone">!</b>' : ''), interactive: false }).addTo(g);
  // enemy flags: search circle or exact
  if (st.phase !== 'setup') for (const t of enemies()) {
    const a = CTF.searchArea(cfg, st, player.team, t.id); if (!a || st.teams[t.id].takenBy) continue;
    if (a.exact) L.marker([a.lat, a.lng], { icon: flagIcon(t.color), interactive: false }).addTo(g);
    else L.circle([a.lat, a.lng], { radius: a.r, color: t.color, weight: 2, dashArray: '4 8', fillOpacity: 0.08, interactive: false }).addTo(g);
  }
  // team-mates, and anyone carrying our flag
  for (const p of cfg.players) {
    const q = pos[p.id]; if (!q || p.id === me.pid) continue;
    const ps = st.players[p.id];
    if (p.team === player.team) L.marker([q.lat, q.lng], { icon: dot(team.color, initials(p.name), ps.out ? 'out' : ''), interactive: false }).addTo(g);
    else if (ps.carrying === player.team) L.marker([q.lat, q.lng], { icon: dot(teamOf(p.team).color, '⚑', 'thief'), interactive: false }).addTo(g);
  }
  if (myPos) {
    L.circle([myPos.lat, myPos.lng], { radius: Math.min(myPos.acc || 0, 60), color: '#4aa3ff', weight: 1, fillOpacity: 0.12, interactive: false }).addTo(g);
    L.marker([myPos.lat, myPos.lng], { icon: pin('<span class="me"></span>', '', 22), interactive: false }).addTo(g);
  }
  if (!fitted) {
    fitted = true;
    if (cfg.center) map.fitBounds(L.latLng(cfg.center.lat, cfg.center.lng).toBounds((cfg.radius || 200) * 2.2));
    else if (myPos) map.setView([myPos.lat, myPos.lng], 17);
  }
}

function onMapClick(e) {
  if (mapMode === 'flag' || mapMode === 'move') {
    const k = mapMode; mapMode = null; $('map').classList.remove('picking');
    return confirmFlag(e.latlng, k);
  }
  if (PRACTICE) setPracticePos(e.latlng);
}
function confirmFlag(ll, kind) {
  const out = cfg.center && CTF.dist(cfg.center, ll) > (cfg.radius || 200);
  modal({ title: kind === 'move' ? 'Move your flag here?' : 'Put your flag here?', html: (out ? '<p class="bad">That spot is outside the play area.</p>' : '') + '<p>Your team will see it on the map. The other teams will not.</p>' + (kind === 'move' ? '<p>This uses your move-flag pass.</p>' : ''),
    ok: 'Yes, put it here', onOk: () => { if (out) return; eventFire('flag', { by: me.pid, team: player.team, lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6) }); }, alt: 'Cancel' });
}
function flagChooser(kind) {
  modal({ title: kind === 'move' ? 'Move your flag' : 'Place your flag', html: '<p>Put it where you are standing now, or pick a spot on the map.</p><p class="small">Choose somewhere the other team can walk to. They will have to stand within ' + CTF.CAPTURE_M + ' m of it.</p>',
    ok: 'Where I stand', onOk: () => { if (!myPos) return modal({ title: 'No location yet', html: '<p>' + esc(geoError || 'Waiting for GPS. Try again in a moment, or pick a spot on the map.') + '</p>' }); confirmFlag(myPos, kind); },
    alt: 'Pick on the map', onAlt: () => { mapMode = kind; $('map').classList.add('picking'); $('map').scrollIntoView({ behavior: 'smooth', block: 'center' }); } });
}
$('placeFlag').onclick = () => flagChooser('flag');
$('moveFlag').onclick = () => flagChooser('move');
$('respawnBtn').onclick = () => { const r = eventFire('respawn', { by: me.pid }); modal({ title: r ? 'You are back in the game' : 'That did not count', html: '<p>' + (r ? 'You cannot be tagged for ' + Math.round(CTF.IMMUNE_MS / 1000) + ' seconds.' : 'Try again in a moment.') + '</p>' }); };
$('dropBtn').onclick = () => modal({ title: 'Drop the flag?', html: '<p>It goes straight back to its spot.</p>', ok: 'Drop it', onOk: () => eventFire('drop', { by: me.pid }), alt: 'Keep it' });
$('bankBtn').onclick = () => { const r = eventFire('bank', { by: me.pid }); if (!r) modal({ title: 'Not yet', html: '<p>That did not count. You may have been tagged a moment ago.</p>' }); };
$('leaveBtn').onclick = () => modal({ title: 'Leave this game?', html: '<p>This phone will forget which player you are. Your progress in the game stays.</p>', ok: 'Leave', onOk: leaveGame, alt: 'Stay' });
function leaveGame() { ls.del('ctf-me'); me = null; if (sync) sync.close(); sync = null; show($('game'), false); show($('start')); renderStart(); }

setInterval(() => { if (sync && cfg) { const before = st && st.phase; recompute(); if (before !== st.phase) renderGame(); else renderTimer(); } }, 1000);

// ---------- scanning cards ----------
let stream = null, scanTimer = 0, detector = null, scanCanvas = null, scanMode = 'play';
async function openScanner(mode) {
  scanMode = mode;
  show($('start'), false); show($('game'), false); show($('scanner'));
  $('scanMsg').textContent = mode === 'join' ? 'Point the camera at your own player card.' : 'Point the camera at the card on the player\'s back.';
  renderPracticeCards();
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    $('cam').srcObject = stream; await $('cam').play();
  } catch (e) { $('scanMsg').textContent = 'The camera could not start. Allow camera access for this site, then try again.'; return; }
  if (!detector && 'BarcodeDetector' in window) { try { detector = new BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { detector = null; } }
  scanLoop();
}
function renderPracticeCards() {
  const on = PRACTICE && scanMode === 'play' && cfg;
  show($('practiceCards'), !!on);
  if (!on) return;
  $('practiceCards').innerHTML = '<p class="small">Practice: pretend to scan</p>' + cfg.players.filter((p) => p.id !== me.pid).map((p) => `<button class="pickbtn" data-pid="${p.id}"><i style="--c:${teamOf(p.team).color}"></i>${esc(p.name)} <small>${esc(teamOf(p.team).name)}</small></button>`).join('');
  $('practiceCards').querySelectorAll('button').forEach((b) => { b.onclick = () => { const k = CTF.cardOf(playerOf(b.dataset.pid)); gotCard(k ? CTF.numberText(k.team, k.n) : CTF.cardText(me.code, b.dataset.pid)); }; });
}
async function scanLoop() {
  if (!stream) return;
  const v = $('cam'); let text = null;
  try {
    if (v.readyState >= 2) {
      if (detector) { const c = await detector.detect(v); if (c.length) text = c[0].rawValue; }
      else if (window.jsQR) {
        scanCanvas = scanCanvas || document.createElement('canvas');
        const w = Math.min(640, v.videoWidth), h = Math.round(v.videoHeight * w / v.videoWidth);
        scanCanvas.width = w; scanCanvas.height = h;
        const ctx = scanCanvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(v, 0, 0, w, h);
        const res = window.jsQR(ctx.getImageData(0, 0, w, h).data, w, h);
        if (res) text = res.data;
      }
    }
  } catch (e) { detector = null; }
  if (text) { if (gotCard(text)) return; }
  scanTimer = setTimeout(scanLoop, 150);
}
function closeScanner() {
  clearTimeout(scanTimer);
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  show($('scanner'), false);
  if (scanMode === 'join' || !me) { show($('start')); } else { show($('game')); setTimeout(() => map && map.invalidateSize(), 50); }
}
$('scanClose').onclick = closeScanner;
let lastBad = 0, pendingCard = null;
function gotCard(text) {
  const c = CTF.parseCard(text);
  if (!c) { $('scanMsg').textContent = 'That is not a Capture the Flag player card.'; return false; }
  if (scanMode === 'join') {
    closeScanner();
    if (c.team) {
      const code = $('joinCode').value.trim().toUpperCase();
      if (code.length >= 4) { joinGame(code, null, dbUrl(), c); return true; }
      pendingCard = c; show($('joinCodeBox')); $('joinPick').innerHTML = '<p class="small">Card <b>' + esc(CTF.cardLabel(c.team, c.n)) + '</b> scanned. Now type the game code and tap <b>Find the game</b>.</p>'; $('joinCode').focus();
      return true;
    }
    joinGame(c.code, c.pid, dbUrl()); return true;
  }
  if (c.team) {
    const tp = CTF.playerByCard(cfg, c.team, c.n);
    if (!tp) { $('scanMsg').textContent = 'Nobody in this game has card ' + CTF.cardLabel(c.team, c.n) + '.'; return false; }
    if (tp.id === me.pid) { $('scanMsg').textContent = 'That is your own card.'; return false; }
    closeScanner(); actOnPlayer(tp.id); return true;
  }
  if (c.code !== me.code) { $('scanMsg').textContent = 'That card belongs to another game (' + c.code + ').'; return false; }
  if (c.pid === me.pid) { $('scanMsg').textContent = 'That is your own card.'; return false; }
  closeScanner(); actOnPlayer(c.pid); return true;
}
function actOnPlayer(pid) {
  const tp = playerOf(pid), ts = st.players[pid], p = P();
  if (!tp) return modal({ title: 'Unknown player', html: '<p>That card is not on this game\'s player list.</p>' });
  if (st.phase !== 'running') return modal({ title: 'Not now', html: '<p>The game is not running.</p>' });
  if (p.out) return modal({ title: 'You are out', html: '<p>Players in prison cannot tag or rescue.</p>' });
  if (p.down) return modal({ title: 'Reset first', html: '<p>You were hit. Go back to your base and tap Reset at base first.</p>' });
  if (tp.team === player.team) {
    if (player.role !== 'medic') return modal({ title: esc(tp.name) + ' is on your team', html: '<p>Only medics can free team-mates from prison.</p>' });
    if (!ts.out) return modal({ title: esc(tp.name) + ' is not in prison', html: '<p>Medics only need to scan team-mates who have been tagged out.</p>' });
    if (cfg.prisonCheck && cfg.prison && !PRACTICE && CTF.dist(myPos, cfg.prison) > CTF.PRISON_M) return modal({ title: 'Get to the prison', html: '<p>You need to be at the prison to free someone. You are ' + m(CTF.dist(myPos, cfg.prison)) + ' away (GPS ±' + Math.round((myPos || {}).acc || 0) + ' m).</p>' });
    const r = eventFire('revive', { by: me.pid, target: pid });
    return modal({ title: r ? 'Freed!' : 'That did not count', html: '<p>' + esc(r ? r.text : 'Try again in a moment.') + '</p>' });
  }
  if (ts.out) return modal({ title: esc(tp.name) + ' is already out', html: '<p>They are on their way to prison.</p>' });
  if (ts.down) return modal({ title: esc(tp.name) + ' is heading back to base', html: '<p>They were just hit and cannot be tagged again until they reset at their base.</p>' });
  const left = Math.ceil((ts.immuneUntil - Date.now()) / 1000);
  if (left > 0) return modal({ title: esc(tp.name) + ' is protected', html: '<p>They were just tagged or freed, so they cannot be tagged for ' + left + ' more seconds.</p>' });
  const doHit = (via) => {
    const r = eventFire('hit', { by: me.pid, target: pid, via });
    buzz(120);
    modal({ title: r ? 'Tagged!' : 'That did not count', html: '<p>' + esc(r ? r.text : 'Someone may have tagged them a moment before you.') + '</p>' });
  };
  if (player.role === 'sniper') return doHit('sniper');
  if (p.strike > 0) return modal({ title: 'Use a knockout code?', html: '<p>Tag out ' + esc(tp.name) + ' (' + esc(teamOf(tp.team).name) + ') with your knockout code? You have ' + p.strike + '.</p>', ok: 'Use it', onOk: () => doHit('strike'), alt: 'Not now' });
  modal({ title: 'Only snipers can tag', html: '<p>Find a ⚡ knockout code bonus to tag a player yourself.</p>' });
}
$('scanBtn').onclick = () => openScanner('play');
$('joinScan').onclick = () => openScanner('join');

// ============================================================
// AR view: camera, compass and GPS. Things are placed by their real direction and distance from you.
// ============================================================
let renderer = null, scene, camera, arOn = false, arStream = null, ori = null, absolute = false, headingIOS = null, targets = [], arTimer = 0;
let dragYaw = 0, dragPitch = 0, dragFrom = null;
const raycaster = new THREE.Raycaster();
const arMsg = (t) => { $('arMsg').textContent = t; clearTimeout(arTimer); if (t) arTimer = setTimeout(() => { $('arMsg').textContent = ''; }, 5000); };
function initThree() {
  if (renderer) return;
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setSize(innerWidth, innerHeight);
  renderer.domElement.className = 'arCanvas';
  document.body.appendChild(renderer.domElement);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 500);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445544, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(3, 8, 2); scene.add(sun);
  addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
}
function label(text, color = '#ffffff') {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const x = c.getContext('2d'); x.fillStyle = 'rgba(0,0,0,0.6)'; x.beginPath(); x.roundRect(4, 14, 504, 100, 40); x.fill();
  x.font = 'bold 54px system-ui,sans-serif'; x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 256, 66);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
  s.scale.set(2.4, 0.6, 1); s.renderOrder = 5; return s;
}
function flagModel(color) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.6, 10), new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.6, roughness: 0.3 }));
  pole.position.y = 1.3; g.add(pole);
  const geo = new THREE.PlaneGeometry(1.2, 0.75, 12, 4); geo.translate(0.6, 0, 0);
  const cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.7 }));
  cloth.position.y = 2.15; g.add(cloth); g.userData.cloth = cloth; g.userData.base = geo.attributes.position.array.slice();
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.1, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; g.add(ring);
  return g;
}
function bonusModel(type) {
  const g = new THREE.Group();
  const col = { life: 0xff4d6d, strike: 0xffd23f, coin: 0xf2b134, move: 0x4cc9f0 }[type] || 0xffffff;
  let mesh;
  if (type === 'coin') mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.1, 32), new THREE.MeshStandardMaterial({ color: col, metalness: 0.8, roughness: 0.25 }));
  else mesh = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.7), new THREE.MeshStandardMaterial({ color: col, roughness: 0.4, emissive: col, emissiveIntensity: 0.25 }));
  if (type === 'coin') mesh.rotation.x = Math.PI / 2;
  mesh.position.y = 1.2; g.add(mesh); g.userData.spin = mesh;
  return g;
}
function homeModel(color) {
  const g = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 30, 16, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
  beam.position.y = 15; g.add(beam); return g;
}
function arRefreshTargets() {
  if (!scene) return;
  const want = [];
  const p = P(); if (!p) return;
  const alive = st.phase === 'running' && !p.out;
  if (alive && !p.down && player.role === 'task' && !p.carrying) for (const t of enemies()) {
    const f = st.teams[t.id].flag; if (!f || st.teams[t.id].takenBy) continue;
    const exact = CTF.searchArea(cfg, st, player.team, t.id);
    want.push({ key: 'flag-' + t.id + f.lat + f.lng, kind: 'flag', team: t.id, pos: f, name: t.name + ' flag', color: t.color, see: exact && exact.exact ? 300 : CTF.AR_SEE_FLAG_M });
  }
  if ((alive && !p.down) || PRACTICE) (cfg.bonuses || []).forEach((b, i) => { if (!st.bonusTaken[i] && st.phase !== 'over') want.push({ key: 'b' + i, kind: 'bonus', idx: i, pos: b, name: 'Bonus', color: '#ffd23f', see: CTF.AR_SEE_BONUS_M }); });
  if (alive && (p.carrying || p.down) && (p.down ? CTF.baseOf(cfg, player.team) : myHome())) want.push({ key: 'home' + (p.down ? 'b' : 'f'), kind: 'home', pos: p.down ? CTF.baseOf(cfg, player.team) : myHome(), name: p.down ? 'Base' : 'Home', color: team.color, see: 5000 });
  if (st.phase === 'setup' && myFlagSpot()) want.push({ key: 'own' + myFlagSpot().lat, kind: 'own', pos: myFlagSpot(), name: 'Your flag', color: team.color, see: 300 });
  const keys = new Set(want.map((w) => w.key));
  targets = targets.filter((t) => { if (keys.has(t.key)) return true; scene.remove(t.obj); return false; });
  for (const w of want) {
    if (targets.find((t) => t.key === w.key)) continue;
    const obj = w.kind === 'flag' || w.kind === 'own' ? flagModel(w.color) : w.kind === 'bonus' ? bonusModel((cfg.bonuses[w.idx] || {}).type) : homeModel(w.color);
    const hb = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.8, 1.6), new THREE.MeshBasicMaterial({ visible: false })); hb.position.y = 1.4; obj.add(hb); obj.userData.hb = hb;
    scene.add(obj); targets.push(Object.assign({ obj, lbl: null, lblText: '' }, w));
  }
}
const EYE = 1.5, SHOW_MAX = 20;
function placeTargets(time) {
  let nearest = null;
  for (const t of targets) {
    const d = CTF.dist(myPos, t.pos);
    t.d = d;
    const on = myPos && d <= t.see;
    t.obj.visible = !!on;
    if (!on) continue;
    const v = CTF.enu(myPos, t.pos), hz = Math.max(0.01, Math.hypot(v.e, v.n));
    const shown = Math.min(d, SHOW_MAX), k = shown / hz;
    t.obj.position.set(v.e * k, -EYE, -v.n * k);
    const s = d > SHOW_MAX ? Math.min(3, 1 + (d - SHOW_MAX) / 25) : 1;
    t.obj.scale.setScalar(t.kind === 'home' ? 1 : s);
    const txt = (t.kind === 'bonus' ? '? Bonus' : t.name) + ' · ' + m(d);
    if (txt !== t.lblText) { if (t.lbl) t.obj.remove(t.lbl); t.lbl = label(txt, t.color); t.lbl.position.y = t.kind === 'home' ? 3 : 3.1; t.obj.add(t.lbl); t.lblText = txt; }
    if (t.obj.userData.spin) { t.obj.userData.spin.rotation.y = time / 600; t.obj.userData.spin.position.y = 1.2 + Math.sin(time / 400) * 0.12; }
    if (t.obj.userData.cloth) {
      const a = t.obj.userData.cloth.geometry.attributes.position, b = t.obj.userData.base;
      for (let i = 0; i < a.count; i++) a.array[i * 3 + 2] = Math.sin(b[i * 3] * 4 - time / 250) * 0.08 * b[i * 3];
      a.needsUpdate = true;
    }
    if (t.kind !== 'home' && (!nearest || d < nearest.d)) nearest = t;
  }
  $('arDist').textContent = nearest ? (nearest.kind === 'bonus' ? 'Bonus ' : nearest.name + ' ') + m(nearest.d) : myPos ? 'Nothing close by' : 'Waiting for GPS';
}
// Compass and tilt -> camera. Three.js world: x = east, y = up, -z = north.
const Z = new THREE.Vector3(0, 0, 1), EUL = new THREE.Euler(), Q0 = new THREE.Quaternion(), Q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
function onAbs(e) { if (e.alpha == null) return; absolute = true; ori = e; }
function onRel(e) {
  if (e.alpha == null && e.beta == null) return;
  if (typeof e.webkitCompassHeading === 'number') { headingIOS = e.webkitCompassHeading; ori = { alpha: 360 - headingIOS, beta: e.beta, gamma: e.gamma }; absolute = true; return; }
  if (!absolute) ori = e;
}
function arFrame(time) {
  if (!arOn) return;
  if (ori) {
    const d = THREE.MathUtils.DEG2RAD, sa = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    EUL.set((ori.beta || 0) * d, (ori.alpha || 0) * d, -(ori.gamma || 0) * d, 'YXZ');
    camera.quaternion.setFromEuler(EUL).multiply(Q1).multiply(Q0.setFromAxisAngle(Z, -sa * d));
  } else camera.quaternion.setFromEuler(new THREE.Euler(dragPitch, dragYaw, 0, 'YXZ'));
  camera.updateMatrixWorld();
  placeTargets(time);
  // compass strip
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  const hd = (Math.atan2(fwd.x, -fwd.z) * 180 / Math.PI + 360) % 360;
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  $('arCompass').textContent = (ori && !absolute ? '~' : '') + names[Math.round(hd / 45) % 8] + ' ' + Math.round(hd) + '°';
  renderer.render(scene, camera);
}
async function enterAR() {
  initThree();
  const DOE = window.DeviceOrientationEvent;
  let perm = Promise.resolve();
  if (DOE && typeof DOE.requestPermission === 'function') perm = DOE.requestPermission().catch(() => 'denied'); // iPhone asks on the tap
  try {
    arStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    $('arVideo').srcObject = arStream; await $('arVideo').play().catch(() => {});
  } catch (e) { arStream = null; }
  await perm;
  ori = null; absolute = false; dragYaw = 0; dragPitch = 0;
  if ('ondeviceorientationabsolute' in window) addEventListener('deviceorientationabsolute', onAbs);
  addEventListener('deviceorientation', onRel);
  arOn = true; document.body.classList.add('in-ar'); document.body.classList.toggle('nocam', !arStream);
  show($('arVideo'), !!arStream); show($('game'), false); show($('arHud'));
  camera.position.set(0, 0, 0);
  targets.forEach((t) => scene.remove(t.obj)); targets = [];
  arRefreshTargets();
  renderer.domElement.style.display = 'block';
  renderer.setAnimationLoop(arFrame);
  const p = P();
  arMsg(!myPos ? 'Waiting for GPS...' : player.role === 'task' && st.phase === 'running' && !p.carrying ? 'Turn around slowly. Enemy flags show up within ' + CTF.AR_SEE_FLAG_M + ' m, bonus items within ' + CTF.AR_SEE_BONUS_M + ' m. Tap one to grab it.' : 'Turn around slowly. Bonus items show up within ' + CTF.AR_SEE_BONUS_M + ' m. Tap one to pick it up.');
  setTimeout(() => { if (arOn && !ori) arMsg('No compass found on this device: drag to look around. Directions may be off.'); }, 2500);
  setTimeout(() => { if (arOn && ori && !absolute) arMsg('This phone gives no true compass reading, so directions may be off. Use the map as well.'); }, 3000);
}
function exitAR() {
  arOn = false; if (renderer) { renderer.setAnimationLoop(null); renderer.domElement.style.display = 'none'; }
  removeEventListener('deviceorientationabsolute', onAbs); removeEventListener('deviceorientation', onRel);
  if (arStream) arStream.getTracks().forEach((t) => t.stop()); arStream = null; $('arVideo').srcObject = null;
  show($('arVideo'), false); show($('arHud'), false); document.body.classList.remove('in-ar', 'nocam');
  show($('game')); setTimeout(() => map && map.invalidateSize(), 50); renderGame();
}
$('arBtn').onclick = enterAR; $('arExit').onclick = exitAR;
addEventListener('pointerdown', (e) => { if (arOn && !e.target.closest('button')) dragFrom = { x: e.clientX, y: e.clientY, yaw: dragYaw, pitch: dragPitch }; });
addEventListener('pointermove', (e) => { if (!arOn || !dragFrom || ori) return; dragYaw = dragFrom.yaw + (e.clientX - dragFrom.x) * 0.006; dragPitch = Math.max(-1.3, Math.min(1.3, dragFrom.pitch + (e.clientY - dragFrom.y) * 0.006)); });
addEventListener('pointerup', (e) => { const f = dragFrom; dragFrom = null; if (!arOn || !f || modalOpen() || Math.hypot(e.clientX - f.x, e.clientY - f.y) > 12) return; arTap(e.clientX, e.clientY); });
function arTap(x, y) {
  const ndc = new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const vis = targets.filter((t) => t.obj.visible && t.kind !== 'home' && t.kind !== 'own');
  let hit = null;
  const hits = raycaster.intersectObjects(vis.map((t) => t.obj.userData.hb), false);
  if (hits.length) hit = vis.find((t) => t.obj.userData.hb === hits[0].object);
  if (!hit) { // the nearest one within a thumb's width
    let bd = 0.25; const q = new THREE.Vector3();
    for (const t of vis) { t.obj.userData.hb.getWorldPosition(q); q.project(camera); if (q.z > 1) continue; const d = Math.hypot((q.x - ndc.x) * innerWidth / innerHeight, q.y - ndc.y); if (d < bd) { bd = d; hit = t; } }
  }
  if (!hit) return;
  if (P().down) return arMsg('You were hit: reset at your base first.');
  if (hit.kind === 'flag') {
    if (hit.d > CTF.CAPTURE_M) return arMsg('Get closer: the ' + hit.name + ' is ' + m(hit.d) + ' away. You need to be within ' + CTF.CAPTURE_M + ' m.');
    const r = eventFire('grab', { by: me.pid, team: hit.team });
    buzz([200, 80, 200]);
    exitAR();
    modal({ title: r ? 'You have the flag!' : 'Too late', html: '<p>' + esc(r ? r.text : 'Someone else got there first, or you were just tagged.') + '</p>' + (r && cfg.mode !== 'instant' ? '<p>Now run back to your ' + homeWord() + ' and tap <b>Bring the flag home</b>.</p>' : '') });
  } else if (hit.kind === 'bonus') {
    if (hit.d > CTF.BONUS_M) return arMsg('Get closer: this bonus is ' + m(hit.d) + ' away. You need to be within ' + CTF.BONUS_M + ' m.');
    if (st.phase !== 'running') return arMsg('Bonus items can be picked up once the game starts.');
    const b = cfg.bonuses[hit.idx], r = eventFire('bonus', { by: me.pid, idx: hit.idx });
    buzz(100);
    if (r) { const B = CTF.BONUS[b.type]; arMsg(B.icon + ' ' + B.name + '! ' + B.text); }
    else arMsg('Someone else picked that one up first.');
  }
}

// ============================================================
// Host mode
// ============================================================
let H = null, hSync = null, hMap = null, hTool = 'center', hFitted = false;
const hostKey = 'ctf-host';
function hostDefaults() {
  const teams = [0, 1].map((i) => ({ id: 't' + (i + 1), name: CTF.TEAM_NAMES[i], color: CTF.COLORS[i] }));
  return { v: 1, code: newCode(), name: '', teams, players: [], lives: 2, minutes: 30, coins: 3, mode: 'home', prisonCheck: true, center: null, radius: 200, prison: null, bonusN: 14, seed: newId(), bonuses: [], searchR: 150 };
}
function openHost() {
  askPassword('Host mode', () => {
    H = ls.get(hostKey, null) || hostDefaults();
    show($('start'), false); show($('game'), false); show($('host'));
    $('hDb').value = ls.get('ctf-db', '') || DEFAULT_DB;
    if (!hMap) { hMap = makeMap($('hMap')); hMap.on('click', hostMapClick); }
    setTimeout(() => hMap.invalidateSize(), 50);
    startGeo(); posListeners.add(() => { if (!H.center && myPos && !$('host').classList.contains('hidden')) { hMap.setView([myPos.lat, myPos.lng], 17); } });
    hostConnect(); renderHost();
  });
}
function hostConnect() {
  if (hSync) hSync.close();
  hSync = new Sync({ db: dbUrl(), code: H.code, onChange: renderHostLive, onStatus: renderHostLive }).open();
}
const hSave = () => ls.set(hostKey, H);
function hostState() { const c = hSync && hSync.cfg; return c ? CTF.compute(c, hSync.events(), Date.now()) : null; }
function renderHost() {
  $('hName').value = H.name; $('hCode').value = H.code;
  $('hTeamCount').innerHTML = [2, 3, 4].map((n) => `<button data-n="${n}" aria-pressed="${H.teams.length === n}">${n} teams</button>`).join('');
  $('hTeamCount').querySelectorAll('button').forEach((b) => { b.onclick = () => { const n = +b.dataset.n; while (H.teams.length < n) { const i = H.teams.length; H.teams.push({ id: 't' + (i + 1), name: CTF.TEAM_NAMES[i], color: CTF.COLORS[i] }); } H.teams = H.teams.slice(0, n); H.players = H.players.filter((p) => H.teams.some((t) => t.id === p.team)); hSave(); renderHost(); }; });
  $('hTeams').innerHTML = H.teams.map((t) => `<div class="teamBox" style="--c:${t.color}"><div class="teamHead"><i></i><input data-team="${t.id}" class="tname" value="${esc(t.name)}" maxlength="16"></div>
    ${H.players.filter((p) => p.team === t.id).map((p) => `<div class="prow card4"><input class="pname" data-pid="${p.id}" value="${esc(p.name)}" maxlength="20"><select class="pcardno" data-pid="${p.id}" aria-label="Card number for ${esc(p.name)}"><option value="">Card</option>${Array.from({ length: CTF.TEAM_SIZE }, (_, i) => i + 1).map((n) => `<option value="${n}" ${+p.card === n ? 'selected' : ''}>${n}</option>`).join('')}</select><select class="prole" data-pid="${p.id}">${Object.keys(CTF.ROLES).map((r) => `<option value="${r}" ${p.role === r ? 'selected' : ''}>${CTF.ROLES[r].name}</option>`).join('')}</select><button class="slim ghost pdel" data-pid="${p.id}" aria-label="Remove ${esc(p.name)}">✕</button></div>`).join('')}
    <button class="slim padd" data-team="${t.id}">+ Add player</button></div>`).join('');
  $('hTeams').querySelectorAll('.tname').forEach((i) => { i.onchange = () => { H.teams.find((t) => t.id === i.dataset.team).name = i.value.trim() || 'Team'; hSave(); renderTools(); }; });
  $('hTeams').querySelectorAll('.pname').forEach((i) => { i.onchange = () => { H.players.find((p) => p.id === i.dataset.pid).name = i.value.trim() || 'Player'; hSave(); }; });
  $('hTeams').querySelectorAll('.pcardno').forEach((i) => { i.onchange = () => { const p = H.players.find((x) => x.id === i.dataset.pid);
    if (!i.value) { delete p.card; hSave(); return; }
    const n = +i.value, other = hostPlayers().find((x) => x.id !== p.id && (CTF.cardOf(x) || {}).team === p.team && CTF.cardOf(x).n === n);
    if (other) { modal({ title: 'Card already given', html: '<p>Card ' + esc(CTF.cardLabel(p.team, n)) + ' belongs to ' + esc(other.name) + '.</p>' }); i.value = p.card || ''; return; }
    p.card = n; hSave(); }; });
  $('hTeams').querySelectorAll('.prole').forEach((i) => { i.onchange = () => { H.players.find((p) => p.id === i.dataset.pid).role = i.value; hSave(); }; });
  $('hTeams').querySelectorAll('.pdel').forEach((b) => { b.onclick = () => { H.players = H.players.filter((p) => p.id !== b.dataset.pid); hSave(); renderHost(); }; });
  $('hTeams').querySelectorAll('.padd').forEach((b) => { b.onclick = () => {
    const tp = H.players.filter((p) => p.team === b.dataset.team), roles = ['task', 'sniper', 'medic', 'task', 'sniper', 'task'];
    const used = hostPlayers().filter((x) => x.team === b.dataset.team).map((x) => (CTF.cardOf(x) || {}).n), free = Array.from({ length: CTF.TEAM_SIZE }, (_, i) => i + 1).find((n) => !used.includes(n));
    const np = { id: newId(), name: teamOfH(b.dataset.team).name + ' ' + (tp.length + 1), team: b.dataset.team, role: roles[tp.length % roles.length] }; if (free) np.card = free;
    H.players.push(np); hSave(); renderHost();
    const ins = $('hTeams').querySelectorAll('.pname'); const last = [...ins].filter((x) => x.closest('.teamBox').querySelector('.tname').dataset.team === b.dataset.team).pop(); if (last) { last.focus(); last.select(); }
  }; });
  $('hLives').value = H.lives; $('hMinutes').value = H.minutes; $('hCoins').value = H.coins; $('hMode').value = H.mode; $('hPrisonCheck').value = H.prisonCheck ? '1' : '0'; $('hBaseReset').value = H.baseReset === false ? '0' : '1';
  $('hRadius').value = H.radius; $('hBonusN').value = H.bonusN;
  renderTools(); renderHostMap(); renderHostLive();
}
const teamOfH = (id) => H.teams.find((t) => t.id === id) || { name: '?', color: '#888' };
function renderTools() {
  const tools = [['center', 'Area centre'], ['prison', 'Prison']].concat(H.teams.map((t) => ['base:' + t.id, t.name + ' base']), H.teams.map((t) => ['flag:' + t.id, t.name + ' flag']));
  $('hTool').innerHTML = tools.map(([k, n]) => `<button data-k="${k}" aria-pressed="${hTool === k}">${esc(n)}</button>`).join('');
  $('hTool').querySelectorAll('button').forEach((b) => { b.onclick = () => { hTool = b.dataset.k; renderTools(); }; });
}
['hLives', 'hMinutes', 'hCoins', 'hRadius', 'hBonusN'].forEach((id) => { $(id).onchange = () => { const k = { hLives: 'lives', hMinutes: 'minutes', hCoins: 'coins', hRadius: 'radius', hBonusN: 'bonusN' }[id]; H[k] = +$(id).value; if (k === 'radius' || k === 'bonusN') H.bonuses = []; hSave(); renderHostMap(); }; });
$('hMode').onchange = () => { H.mode = $('hMode').value; hSave(); };
$('hBaseReset').onchange = () => { H.baseReset = $('hBaseReset').value === '1'; hSave(); };
$('hPrisonCheck').onchange = () => { H.prisonCheck = $('hPrisonCheck').value === '1'; hSave(); };
$('hName').onchange = () => { H.name = $('hName').value.trim(); hSave(); };
$('hDb').onchange = () => { const v = $('hDb').value.trim().replace(/\/+$/, ''); if (v && !/^https:\/\/[a-z0-9.-]+\.(firebaseio\.com|firebasedatabase\.app)$/i.test(v) && !/^https?:\/\/localhost(:\d+)?$/.test(v)) { $('hDbNote').textContent = 'That does not look like a Firebase Realtime Database address.'; return; } ls.set('ctf-db', v); $('hDbNote').textContent = v ? 'Saved. Players\' phones use this database when they open the game from this phone\'s link.' : 'This phone only.'; hostConnect(); };
function hostMapClick(e) {
  const ll = { lat: +e.latlng.lat.toFixed(6), lng: +e.latlng.lng.toFixed(6) };
  if (hTool === 'center') { H.center = ll; H.bonuses = []; if (!H.prison) H.prison = ll; }
  else if (hTool === 'prison') H.prison = ll;
  else if (hTool.startsWith('base:')) { H.bases = H.bases || {}; H.bases[hTool.slice(5)] = ll; }
  else if (hTool.startsWith('flag:')) {
    const tid = hTool.slice(5);
    H.flags = H.flags || {}; H.flags[tid] = ll;
    const s = hostState();
    if (hSync && hSync.cfg && s && s.phase === 'setup') hostEvent('flag', { host: true, team: tid, lat: ll.lat, lng: ll.lng });
  }
  hSave(); renderHostMap();
}
function ensureBonuses() {
  if (!H.center) return;
  if (!H.bonuses || H.bonuses.length !== H.bonusN) H.bonuses = CTF.makeBonuses(H.center, H.radius, H.bonusN, H.seed + H.center.lat + H.radius);
}
$('hReroll').onclick = () => { H.seed = newId(); H.bonuses = []; ensureBonuses(); hSave(); renderHostMap(); };
function renderHostMap() {
  if (!hMap) return;
  ensureBonuses();
  const g = hMap.layer; g.clearLayers();
  const s = hostState(), pos = hSync ? hSync.positions() : {};
  if (H.center) L.circle([H.center.lat, H.center.lng], { radius: H.radius, color: '#fff', weight: 2, dashArray: '6 6', fillOpacity: 0.05, interactive: false }).addTo(g);
  if (H.prison) L.marker([H.prison.lat, H.prison.lng], { icon: pin('<span class="prison">⛓</span>', '', 34), interactive: false }).addTo(g);
  for (const t of H.teams) { const b = H.bases && H.bases[t.id]; if (b) L.marker([b.lat, b.lng], { icon: pin(`<span class="base" style="--c:${t.color}">🏠</span>`, '', 34), interactive: false }).addTo(g); }
  (H.bonuses || []).forEach((b, i) => { const taken = s && s.bonusTaken[i]; L.marker([b.lat, b.lng], { icon: pin(`<span class="bonus ${taken ? 'taken' : ''}">${CTF.BONUS[b.type].icon}</span>`, '', 26), interactive: false }).addTo(g); });
  for (const t of H.teams) {
    const f = (s && s.teams[t.id] && s.teams[t.id].flag) || (H.flags && H.flags[t.id]);
    if (f) L.marker([f.lat, f.lng], { icon: flagIcon(t.color, s && s.teams[t.id].takenBy ? '<b class="gone">!</b>' : ''), interactive: false }).addTo(g);
  }
  for (const p of H.players) { const q = pos[p.id]; if (!q) continue; const ps = s && s.players[p.id]; L.marker([q.lat, q.lng], { icon: dot(teamOfH(p.team).color, ps && ps.carrying ? '⚑' : initials(p.name), ps && ps.out ? 'out' : ''), interactive: false }).addTo(g); }
  if (!hFitted && H.center) { hFitted = true; hMap.fitBounds(L.latLng(H.center.lat, H.center.lng).toBounds(H.radius * 2.2)); }
  else if (!hFitted && myPos) { hMap.setView([myPos.lat, myPos.lng], 17); }
}
function buildCfg() {
  ensureBonuses();
  return { v: 1, code: H.code, name: H.name || 'Capture the Flag', teams: H.teams, players: H.players, lives: H.lives, minutes: H.minutes, coins: H.coins, mode: H.mode, prisonCheck: H.prisonCheck,
    center: H.center, radius: H.radius, prison: H.prison || H.center, bonuses: H.bonuses, bases: H.bases || {}, baseReset: H.baseReset !== false, flags: H.flags || {}, searchR: Math.min(150, Math.round(H.radius * 0.6)), savedAt: Date.now() };
}
const hostPlayers = () => (hSync && hSync.cfg ? Sync.merge(Object.assign({}, hSync.cfg, { players: H.players, teams: H.teams }), hSync.tree.joined).players : H.players);
const PUBLIC_URL = 'https://bnmrr-suda.github.io/ctf/';
const joinUrl = () => (location.hostname === 'appassets.androidplatform.net' || location.protocol === 'file:' ? PUBLIC_URL : location.origin + location.pathname);
function hostCheck(forStart) {
  const issues = [];
  if (!H.center) issues.push('Tap the map with <b>Area centre</b> selected to set the play area.');
  const empty = H.teams.filter((t) => !hostPlayers().some((p) => p.team === t.id));
  if (empty.length && forStart) issues.push(empty.map((t) => esc(t.name)).join(', ') + ' ' + (empty.length === 1 ? 'has' : 'have') + ' no players.');
  return issues;
}
$('hSave').onclick = () => {
  const issues = hostCheck();
  if (issues.length) return modal({ title: 'Not ready yet', html: '<ul><li>' + issues.join('</li><li>') + '</li></ul>' });
  hSync.set('cfg', buildCfg());
  modal({ title: 'Game ' + H.code + ' shared', html: '<p>Players can join now by scanning their card, or with the code <b>' + H.code + '</b>.</p>' + (hSync.local ? '<p class="bad">No shared database is set, so the game only exists on this phone. Fine for practice; for a real game, fill in the database address.</p>' : '') });
};
function hostEvent(k, data = {}) {
  seq++; ls.set('ctf-seq', seq);
  const t = Date.now(); hSync.set('ev/' + t.toString(36) + '-' + CID + '-' + seq, Object.assign({ t, k, host: true }, data));
}
$('hStart').onclick = () => {
  if (!hSync.cfg) return modal({ title: 'Share the game first', html: '<p>Tap <b>Save and share the game</b> before starting.</p>' });
  const s = hostState(); if (s.phase !== 'setup') return modal({ title: 'Already ' + (s.phase === 'running' ? 'running' : 'over'), html: '<p>Use Reset to play again.</p>' });
  const noFlag = H.teams.filter((t) => !s.teams[t.id].flag);
  const empty = H.teams.filter((t) => !hostPlayers().some((p) => p.team === t.id));
  const noBase = H.baseReset !== false ? H.teams.filter((t) => !(H.bases && H.bases[t.id])) : [];
  if (noBase.length) return modal({ title: 'Mark the bases first', html: '<p>' + noBase.map((t) => esc(t.name)).join(', ') + ' ' + (noBase.length === 1 ? 'has' : 'have') + ' no base. Pick <b>' + esc(noBase[0].name) + ' base</b> above the map and tap where it goes. (Or set "Hit players reset at base" to No.)</p>' });
  if (empty.length) return modal({ title: 'Not ready yet', html: '<p>' + empty.map((t) => esc(t.name)).join(', ') + ' ' + (empty.length === 1 ? 'has' : 'have') + ' no players yet.</p>' });
  modal({ title: 'Start the game?', html: (noFlag.length ? '<p class="bad">' + noFlag.map((t) => esc(t.name)).join(', ') + ' ' + (noFlag.length === 1 ? 'has' : 'have') + ' not placed a flag. Their flag cannot be captured.</p>' : '<p>All flags are placed.</p>') + '<p>The clock starts on every phone: ' + H.minutes + ' minutes.</p>',
    ok: 'Start', onOk: () => { hSync.set('cfg', Object.assign(buildCfg(), { flags: hSync.cfg.flags })); hostEvent('start'); }, alt: 'Not yet' });
};
$('hStop').onclick = () => modal({ title: 'End the game now?', ok: 'End it', onOk: () => hostEvent('stop'), alt: 'Keep playing' });
$('hReset').onclick = () => modal({ title: 'Reset and play again?', html: '<p>Lives, prison, coins and bonus items reset. Flags stay where they are. The same cards keep working.</p>', ok: 'Reset', onOk: () => { const s = hostState(); const flags = {}; if (s) for (const t of H.teams) if (s.teams[t.id].flag) flags[t.id] = s.teams[t.id].flag; H.seed = newId(); H.bonuses = []; hSave(); hSync.set('cfg', buildCfg()); hSync.set('share/stats', null); hostEvent('reset', { flags }); renderHostMap(); }, alt: 'Cancel' });
$('hNew').onclick = () => modal({ title: 'Start a new game?', html: '<p>The new game gets a new code. The 40 player cards keep working; name cards printed for this game do not. Teams, players and settings are kept.</p>', ok: 'New game', onOk: () => { H.code = newCode(); H.seed = newId(); H.bonuses = []; H.flags = {}; hSave(); hostConnect(); renderHost(); }, alt: 'Cancel' });
$('hPw').onclick = () => askPassword('Change admin password', () => formModal('New admin password', 'Type the new password (at least 4 characters).', { type: 'password', placeholder: 'New password', button: 'Save', then: async (v) => { if (v.length < 4) return 'Use at least 4 characters.'; ls.set(ADMIN_KEY, await hash(v)); formDone(); modal({ title: 'Password changed', html: '<p>Saved on this phone.</p>' }); } }), 'Enter the current admin password first.');
function renderHostLive() {
  if (!H) return;
  const s = hostState(), c = hSync && hSync.cfg;
  const net = !hSync ? '' : hSync.local ? 'This phone only.' : hSync.status === 'live' ? 'Connected to the shared database.' : hSync.status === 'denied' ? 'The database refused access: check its rules.' : 'Connecting...';
  $('hStatus').textContent = (c ? 'Game ' + H.code + ' is shared. ' : 'Not shared yet. ') + net + (s ? ' Status: ' + { setup: 'waiting to start', running: 'running, ' + fmt((s.endsAt - Date.now()) / 1000) + ' left', over: 'over' }[s.phase] + '.' : '');
  if (!s) { $('hLive').innerHTML = ''; $('hFeed').innerHTML = ''; renderHostMap(); return; }
  const pos = hSync.positions();
  $('hLive').innerHTML = c.teams.map((t) => { const ts = s.teams[t.id];
    return `<div class="teamBox" style="--c:${t.color}"><div class="teamHead"><i></i><b>${esc(t.name)}</b> <span class="small">${ts.flag ? (ts.takenBy ? '⚑ flag taken!' : '⚑ placed') : '⚑ not placed'} · 🪙 ${ts.coins} · 🎯 ${ts.tags}${ts.out ? ' · OUT' : ''}</span></div>` +
      c.players.filter((p) => p.team === t.id).map((p) => { const ps = s.players[p.id], q = pos[p.id];
        const kick = H.players.some((x) => x.id === p.id) ? '' : `<button class="slim ghost kick" data-pid="${p.id}" aria-label="Remove ${esc(p.name)}">✕</button>`;
        return `<div class="prow live"><span>${CTF.ROLES[p.role].icon} ${esc(p.name)}${CTF.cardOf(p) ? ' <small>' + esc(CTF.cardLabel(CTF.cardOf(p).team, CTF.cardOf(p).n)) + '</small>' : ''}${kick}</span><span class="small">${ps.out ? '⛓ prison' : '❤️'.repeat(Math.min(ps.lives, 5))}${ps.carrying ? ' ⚑' : ''}${ps.strike ? ' ⚡' + ps.strike : ''}${ps.move ? ' 🚩' : ''} · ${q ? 'seen ' + fmt((Date.now() - q.t) / 1000) + ' ago' : 'no location yet'}</span></div>`; }).join('') + '</div>'; }).join('');
  $('hLive').querySelectorAll('.kick').forEach((b) => { b.onclick = () => { const p = c.players.find((x) => x.id === b.dataset.pid); modal({ title: 'Remove ' + esc(p.name) + '?', html: '<p>They signed up themselves. Removing them takes them off the player list.</p>', ok: 'Remove', onOk: () => hSync.set('joined/' + p.id, null), alt: 'Keep' }); }; });
  renderFeed($('hFeed'), s);
  const shared = !!(hSync.tree.share && hSync.tree.share.stats);
  $('hStats').innerHTML = s.startedAt ? '<h2>Player stats</h2><p class="small">Only you can see these' + (shared ? ' and the players can too: you shared them.' : ' until you share them.') + '</p>' + statsHtml(c, s) +
    `<button id="hShareStats" class="${shared ? 'ghost' : 'big alt'}">${shared ? 'Stop sharing the stats' : 'Share the stats with the players'}</button>` : '';
  if ($('hShareStats')) $('hShareStats').onclick = () => { hSync.set('share/stats', shared ? null : true); renderHostLive(); };
  renderHostMap();
}
setInterval(() => { if (H && !$('host').classList.contains('hidden')) renderHostLive(); }, 2000);

// ---------- printing the player cards ----------
function qrSvg(text) { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 8, margin: 2, scalable: true }); }
function setCardsHtml(teams) {
  const out = [];
  for (let i = 0; i < teams; i++) for (let n = 1; n <= CTF.TEAM_SIZE; n++) { const t = 't' + (i + 1);
    out.push(`<figure class="pcard" style="--c:${CTF.COLORS[i]}"><div class="pband">${CTF.CARD_COLOURS[i]} ${n}</div><div class="pqr">${qrSvg(CTF.numberText(t, n))}</div><h2>${CTF.CARD_COLOURS[i]} team · Player ${n}</h2><p class="tiny">Wear this on your back. To join a game, scan this card, then type your name and pick a role. A sniper scanning it tags you. Works in every game.</p></figure>`); }
  return '<div class="pcards">' + out.join('') + '</div>';
}
$('hPrintSet').onclick = () => printHtml(setCardsHtml(4));
function cardsHtml(c) {
  return '<div class="pcards">' + c.players.map((p) => { const t = c.teams.find((x) => x.id === p.team);
    return `<figure class="pcard" style="--c:${t.color}"><div class="pband">${esc(t.name)} team</div><div class="pqr">${qrSvg(CTF.cardOf(p) ? CTF.numberText(CTF.cardOf(p).team, CTF.cardOf(p).n) : CTF.cardText(c.code, p.id))}</div><h2>${esc(p.name)}</h2><p>${CTF.ROLES[p.role].icon} ${CTF.ROLES[p.role].name} · Game ${c.code}</p><p class="tiny">Wear this on your back. Scan it with the game to join; a sniper scanning it tags you.</p></figure>`; }).join('') + '</div>';
}
const PRINT_CSS = '@page{size:A4;margin:8mm}body{margin:0;font:11pt/1.4 system-ui,sans-serif;color:#111}.pcard{margin:0;height:138mm;border:1px dashed #999;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;break-inside:avoid;page-break-inside:avoid}' +
  '.gposter{text-align:center;padding-top:20mm}.gposter h1{font:800 32pt system-ui}.gposter p{font-size:16pt}.gqr{width:120mm;margin:8mm auto}.gqr svg{width:100%;height:auto}.bigcode{font:800 34pt monospace;letter-spacing:.15em}' +
  '.pband{background:var(--c);color:#fff;font:800 20pt system-ui;padding:2mm 10mm;border-radius:3mm;margin-bottom:4mm;-webkit-print-color-adjust:exact;print-color-adjust:exact}.pcard h2{font:800 24pt system-ui;margin:3mm 0 1mm}.pcard p{margin:0;font-size:12pt;color:#333}.tiny{font-size:9pt}.pqr{width:88mm}.pqr svg{display:block;width:100%;height:auto}';
function printHtml(html) {
  if (window.CTFNative && window.CTFNative.print) { window.CTFNative.print('<!DOCTYPE html><html><head><meta charset="utf-8"><style>' + PRINT_CSS + '</style></head><body>' + html + '</body></html>'); return; }
  $('printArea').innerHTML = html; document.body.classList.add('printing');
  setTimeout(() => { try { window.print(); } catch (e) {} }, 300);
}
addEventListener('afterprint', () => { document.body.classList.remove('printing'); $('printArea').innerHTML = ''; });
$('hPrint').onclick = () => { const issues = hostCheck(true); if (issues.length) return modal({ title: 'Not ready yet', html: '<ul><li>' + issues.join('</li><li>') + '</li></ul>' }); printHtml(cardsHtml(Object.assign(buildCfg(), { players: hostPlayers() }))); };
function gameQrHtml() { return `<div class="gqr">${qrSvg(joinUrl())}</div><p class="center"><b class="bigcode">${H.code}</b></p><p class="center small">${esc(joinUrl())}</p>`; }
$('hQR').onclick = () => {
  if (!hSync || !hSync.cfg) return modal({ title: 'Share the game first', html: '<p>Tap <b>Save and share the game</b>, then show the QR.</p>' });
  modal({ title: 'Scan to join ' + esc(H.name || 'the game'), html: gameQrHtml() + '<p>Players scan this with their phone camera to open the game, tap <b>Join a game</b>, type the game code <b>' + H.code + '</b>, then type their name and pick a team and a role.</p>', ok: 'Close', alt: 'Print it', onAlt: () => printHtml(`<section class="gposter"><h1>${esc(H.name || 'Capture the Flag')}</h1><p>Scan to open the game, tap Join a game and type the code</p>${gameQrHtml()}</section>`) });
};

// ---------- start screen ----------
function renderStart() {
  const saved = ls.get('ctf-me', null);
  show($('resumeBtn'), !!saved);
  if (saved) $('resumeBtn').textContent = 'Back to my game (' + saved.code + ')';
  $('startNote').textContent = (PRACTICE ? 'Practice mode: tap the map to move yourself, and pretend to scan cards. ' : '') + (dbUrl() === 'local' ? 'No shared database is set on this phone yet, so games only work on this one device.' : '');
}
$('resumeBtn').onclick = () => { me = ls.get('ctf-me', null); if (me) enterGame(false); };
$('joinCodeBtn').onclick = () => { show($('joinCodeBox')); $('joinCode').focus(); };
$('joinCodeGo').onclick = () => { const c = $('joinCode').value.trim().toUpperCase(); if (c.length >= 4) { const k = pendingCard; pendingCard = null; joinGame(c, null, dbUrl(), k); } };
$('hostBtn').onclick = openHost;
$('hostBack').onclick = () => { show($('host'), false); if (me) { show($('game')); setTimeout(() => map && map.invalidateSize(), 50); } else { show($('start')); renderStart(); } };
const IN_APP = params.has('app');
if (IN_APP) { show($('hostBack'), false); document.body.classList.add('in-app'); }
renderStart();
if (params.get('code') && !params.has('host')) { const c = params.get('code').toUpperCase().replace(/[^A-Z0-9]/g, ''); show($('joinCodeBox')); $('joinCode').value = c; if (!ls.get('ctf-me', null) || ls.get('ctf-me', {}).code !== c) joinGame(c, null, dbUrl()); }
if (params.has('host')) { show($('start'), false); openHost(); }
window.__ctf = { get st() { return st; }, get cfg() { return cfg; }, get me() { return me; }, setPracticePos, eventFire, get H() { return H; }, get hSync() { return hSync; }, scan: (text, mode) => { scanMode = mode; return gotCard(text); } };
