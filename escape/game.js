// Virtual Escape Room: plays any room defined in rooms/*.js (12 clues, 3 levels).
// Static page: needs HTTPS for the camera and WebXR. Target: Chrome on Android with ARCore.
import * as THREE from 'three';
import { makeProp } from './models.js';

// ---------- Settings you may want to tune ----------
const LEAVE_LIMIT_MS = 2000;   // leaving the game longer than this marks it compromised
const RELOAD_LIMIT_MS = 10000; // page closed or reloaded longer than this marks it compromised
const SAVE_KEY = 'ver-game-v1';
const CARD_PREFIXES = ['VER:', 'CLOCKROOM:']; // the first printed Clockmaker cards still work

const LEVELS = {
  easy:   { name: 'Easy',   ages: '8 to 10',  minutes: 50, hints: 3, cost: 0,  choicesAfter: 2, codeHelp: true },
  medium: { name: 'Medium', ages: '11 to 14', minutes: 45, hints: 2, cost: 30, choicesAfter: 0, codeHelp: true },
  hard:   { name: 'Hard',   ages: '15+',      minutes: 40, hints: 1, cost: 60, choicesAfter: 0, codeHelp: false },
};

// Every room follows the same 12-step chain, so one set of 8 cards serves them all.
const CHAIN = [null,
  { kind: 'hunt',    where: 'floor', obj: 'start' },
  { kind: 'riddle',  card: 'SEAT',    riddle: 'A' },
  { kind: 'collect', card: 'LIGHT',   obj: 'x' },
  { kind: 'use',     where: 'floor', obj: 'container', needs: 'x', gives: 'tool', digit: 0 },
  { kind: 'riddle',  card: 'SHELF',   riddle: 'B' },
  { kind: 'collect', card: 'WINDOW',  obj: 'y' },
  { kind: 'use',     where: 'wall',  obj: 'wallObj', needs: 'y', digit: 1 },
  { kind: 'riddle',  card: 'PICTURE', riddle: 'C', useTool: true },
  { kind: 'riddle',  card: 'TABLE',   riddle: 'D', digit: 2 },
  { kind: 'gather',  where: 'floor', obj: 'part', count: 3 },
  { kind: 'device',  card: 'CORNER',  obj: 'device', riddle: 'E', digit: 3 },
  { kind: 'final',   card: 'DOOR',    riddle: 'F' },
];
const CARDS = ['SEAT', 'LIGHT', 'SHELF', 'WINDOW', 'PICTURE', 'TABLE', 'CORNER', 'DOOR'];
const ROOMS = window.VER_ROOMS || [];

// ---------- Helpers ----------
const $ = (id) => document.getElementById(id);
const show = (el, on = true) => el.classList.toggle('hidden', !on);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, '').trim().replace(/^(a|an|the) /, '').replace(/\s+/g, '');
const fmt = (sec) => { sec = Math.max(0, Math.round(sec)); return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'); };
const hex = (n) => '#' + n.toString(16).padStart(6, '0');

let S = null, R = null; // game state, current room
let chosenLevel = 'medium', chosenRoom = (ROOMS[0] || {}).id;
let arSupported = false;
const params = new URLSearchParams(location.search);
const forcePractice = params.has('practice');
const roomById = (id) => ROOMS.find((r) => r.id === id) || ROOMS[0];

function fresh(team, level, room, practice) {
  return { team, level, room, practice, startedAt: Date.now(), lastSeen: Date.now(), step: 1, penalty: 0,
           hintsUsed: {}, riddleHints: {}, wrong: {}, bag: [], digits: [], cardReady: {}, parts: 0,
           compromised: false, reasons: [], warnings: 0, finished: null, finishedAt: 0, pausedAt: 0, pausedTotal: 0, bonus: [], tokens: 0, bonusTime: 0 };
}
function save() { if (!S) return; S.lastSeen = Date.now(); try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {} }
function load() { try { return JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { return null; } }
const running = () => S && !S.finished;
const L = () => LEVELS[S.level];
const elapsed = () => ((S.finishedAt || S.pausedAt || Date.now()) - S.startedAt - (S.pausedTotal || 0)) / 1000 + S.penalty - (S.bonusTime || 0);
const remaining = () => L().minutes * 60 - elapsed();
const C = () => CHAIN[S.step];
const T = (n = S.step) => R.steps[n];
const item = (k) => R.items[k];
const fill = (html) => String(html).replace(/\{(\w+)\}/g, (m, k) => (R.items[k] ? esc(R.items[k].name) : m));
const bagAdd = (name) => { if (!S.bag.includes(name)) S.bag.push(name); };
const bagDrop = (name) => { S.bag = S.bag.filter((b) => b !== name); };

function applyTheme(room) {
  const c = room.colors, st = document.documentElement.style;
  st.setProperty('--wine', c.bg); st.setProperty('--brass', c.accent);
  st.setProperty('--paper', c.paper); st.setProperty('--ink', c.ink);
  document.querySelector('meta[name=theme-color]').setAttribute('content', c.bg);
}

// ---------- Modal ----------
let modalOk = null, riddleKey = null;
function modal({ title, html = '', ok = 'OK', onOk = null }) {
  riddleKey = null; resetForm();
  $('mTitle').textContent = title;
  $('mBody').innerHTML = html;
  show($('mForm'), false); show($('mHint'), false);
  $('mOk').textContent = ok; show($('mOk'));
  modalOk = onOk;
  show($('modal'));
  $('mOk').focus();
}
function closeModal() { resetForm(); show($('modal'), false); const f = modalOk; modalOk = null; riddleKey = null; if (f) f(); }
const modalOpen = () => !$('modal').classList.contains('hidden');

// ---------- Anti-cheat: leaving the game ----------
let graceUntil = 0, hiddenAt = 0;
const grace = (ms) => { graceUntil = Math.max(graceUntil, Date.now() + ms); };
function compromise(reason) {
  if (!S) return;
  S.reasons.push(reason);
  if (S.compromised) { save(); return; }
  S.compromised = true; save(); renderUI();
  modal({ title: 'Game compromised', html: '<p>You left the game (' + esc(reason) + '). To stop players looking up answers, leaving the game screen is not allowed.</p><p>You can keep playing, but your result will be marked <b>compromised</b>.</p>' });
}
let pinGraceUntil = 0; // the Android app's "pin this app?" prompt can briefly cover the game
document.addEventListener('visibilitychange', () => visChange(document.hidden));
window.__verVisibility = (hidden) => visChange(!!hidden); // called by the Android app on pause/resume
function visChange(hidden) {
  if (!running() || S.pausedAt) { hiddenAt = 0; return; }
  if (hidden) { if ((!session || session.alt) && !hiddenAt) hiddenAt = Date.now(); save(); return; } // Chrome ends AR if the app is left
  if (!hiddenAt) return;
  const gone = Date.now() - hiddenAt, startedInGrace = hiddenAt < graceUntil, inPinGrace = hiddenAt < pinGraceUntil;
  hiddenAt = 0;
  if (startedInGrace && gone < 4000) return; // camera or AR switching inside the game
  if (inPinGrace && gone < 30000) return;
  if (gone >= LEAVE_LIMIT_MS) compromise('away for ' + Math.round(gone / 1000) + ' s');
  else { S.warnings++; save(); }
}
window.addEventListener('pagehide', save);

// ---------- UI ----------
function renderStart() {
  $('levels').innerHTML = Object.entries(LEVELS).map(([k, v]) =>
    `<button type="button" data-level="${k}" aria-pressed="${k === chosenLevel}">${v.name}, ages ${v.ages}<small>${v.minutes} minutes, ${v.hints} hint${v.hints > 1 ? 's' : ''} per clue${v.cost ? ', +' + v.cost + ' s each' : ', free'}${v.choicesAfter ? ', answer choices after 2 misses' : ''}</small></button>`).join('');
  $('rooms').innerHTML = ROOMS.map((r) =>
    `<button type="button" data-room="${r.id}" aria-pressed="${r.id === chosenRoom}" style="--sw:${r.colors.bg};--sw2:${r.colors.accent}"><i></i><span>${esc(r.title)}<small>${esc(r.tagline)}</small></span></button>`).join('');
  const room = roomById(chosenRoom); applyTheme(room);
  $('roomTitle').textContent = room.title;
  $('roomIntro').textContent = room.intro;
}
function renderUI() {
  if (!S) return;
  const st = T(), ch = C();
  $('objTitle').textContent = st.title;
  $('objText').innerHTML = fill(st.objective);
  $('levelTag').textContent = (S.team ? S.team + ' · ' : '') + L().name + (S.practice ? ' · practice' : '');
  $('stepNo').textContent = 'Clue ' + Math.min(S.step, 12) + ' of 12';
  for (const id of ['flag', 'flag3']) show($(id), S.compromised);
  const bag = $('bag'); bag.innerHTML = '';
  const things = [...S.bag]; if (S.parts) things.push(item('part').plural + ' × ' + S.parts);
  if (!things.length) bag.innerHTML = '<em>Empty</em>';
  for (const t of things) { const s = document.createElement('span'); s.textContent = t; bag.appendChild(s); }
  $('digits').textContent = S.digits.length ? 'Code digits found: ' + S.digits.join(' ') : '';
  const arStep = ['hunt', 'use', 'gather'].includes(ch.kind) || (['collect', 'device'].includes(ch.kind) && S.cardReady[S.step]);
  $('arBtn').disabled = !arStep || S.practice || !!S.finished;
  $('arBtn').textContent = S.practice ? 'AR not available here' : (arStep ? (['collect', 'device'].includes(ch.kind) ? 'Reveal the ' + item(ch.obj).name : 'Look around in AR') : 'Find and scan a card');
  show($('practiceBtn'), S.practice && arStep && !S.finished);
  $('scanBtn').disabled = !!S.finished;
  $('hintBtn').disabled = !!S.finished;
  const bl = R.bonus || [];
  $('bonusLine').textContent = bl.length ? 'Bonus items: ' + S.bonus.length + ' of ' + bl.length + (S.tokens ? ' · hint tokens: ' + S.tokens : '') : '';
  show($('bonusPractice'), S.practice && !S.finished && bonusAvail().length > 0);
  $('log').textContent = S.warnings ? 'Short exits noticed: ' + S.warnings : '';
}
function tick() {
  if (!S) return;
  const r = remaining();
  for (const id of ['timer', 'timer2', 'timer3']) { $(id).textContent = fmt(r); $(id).classList.toggle('low', r < 300); }
  if (running()) { save(); if (r <= 0 && !S.pausedAt) finish('timeup'); }
}
setInterval(tick, 1000);

function spendHint(list, usedMap, key) {
  const used = usedMap[key] || 0, max = Math.min(L().hints, list.length);
  if (used >= max) {
    if (!S.tokens || used >= list.length) return false;
    S.tokens--; usedMap[key] = used + 1; save(); renderUI(); return true; // bonus hint token: free extra hint
  }
  usedMap[key] = used + 1; S.penalty += L().cost; save(); tick(); return true;
}
function stepHint() {
  const list = T().hints || [];
  if (!spendHint(list, S.hintsUsed, S.step)) return modal({ title: 'No hints left', html: '<p>You have used every hint for this clue at this level.</p>' });
  const n = S.hintsUsed[S.step], max = Math.max(n, Math.min(L().hints, list.length));
  modal({ title: 'Hint ' + n + ' of ' + max, html: '<ol>' + list.slice(0, n).map((h) => '<li>' + fill(h) + '</li>').join('') + '</ol>' + (L().cost ? '<p class="small">+' + L().cost + ' seconds added.</p>' : '') });
}

// ---------- Progress ----------
function advance() { S.step++; save(); renderUI(); }
function giveDigit(i) { S.digits[i] = R.code[i]; save(); return R.code[i]; }

// ---------- Riddles and the code lock ----------
function riddleData(key) { const q = R.riddles[key], lv = q[S.level]; return { title: q.title, q: lv.q, a: lv.a, choices: lv.choices, hints: lv.hints || q.hints || [] }; }
function openRiddle(key) {
  const r = riddleData(key);
  modal({ title: r.title, ok: 'Close' });
  riddleKey = key;
  $('mBody').innerHTML = '<blockquote></blockquote><div id="rHints"></div>';
  $('mBody').querySelector('blockquote').textContent = r.q;
  show($('mForm')); show($('mHint'));
  $('mInput').value = ''; $('mInput').inputMode = 'text'; $('mInput').placeholder = 'Your answer';
  $('mFeedback').textContent = ''; $('mFeedback').className = 'feedback';
  renderRiddleExtras(); $('mInput').focus();
}
function openCode() {
  modal({ title: 'The final lock', ok: 'Close' });
  riddleKey = 'CODE';
  $('mBody').innerHTML = '<p>Enter the ' + R.code.length + '-digit code, in the order you found the digits.</p>' + (S.digits.length ? '<p><b>Digits found:</b> ' + S.digits.join(' ') + '</p>' : '');
  show($('mForm')); show($('mHint'), false);
  $('mInput').value = ''; $('mInput').inputMode = 'numeric'; $('mInput').placeholder = 'Code';
  $('mChoices').innerHTML = ''; $('mFeedback').textContent = ''; $('mFeedback').className = 'feedback';
  $('mInput').focus();
}
function renderRiddleExtras() {
  const key = riddleKey, r = riddleData(key), used = S.riddleHints[key] || 0;
  $('rHints').innerHTML = r.hints.slice(0, used).map((h) => '<p><b>Hint:</b> ' + esc(h) + '</p>').join('');
  $('mHint').disabled = used >= Math.min(L().hints, r.hints.length);
  const choices = L().choicesAfter && (S.wrong[key] || 0) >= L().choicesAfter && r.choices;
  $('mChoices').innerHTML = choices ? r.choices.map((c) => `<button type="button" data-choice="${esc(c)}">${esc(c)}</button>`).join('') : '';
}
function answer(text) {
  if (!text.trim()) return;
  const key = riddleKey;
  if (key === 'PW' || key === 'NEWPW') return submitPassword(text);
  if (key === 'CODE') {
    const guess = text.replace(/\D/g, '');
    if (guess === R.code) { show($('modal'), false); riddleKey = null; return escaped(); }
    let fb = 'That code does not open the lock.';
    if (L().codeHelp && guess.length === R.code.length) {
      const right = [...guess].filter((d, i) => d === R.code[i]).length;
      fb = right + ' of ' + R.code.length + ' digits are in the right place.';
    }
    $('mFeedback').textContent = fb; $('mFeedback').className = 'feedback bad'; $('mInput').select();
    return;
  }
  const r = riddleData(key);
  if (r.a.some((a) => norm(a) === norm(text))) { show($('modal'), false); riddleKey = null; riddleSolved(key); return; }
  S.wrong[key] = (S.wrong[key] || 0) + 1; save();
  $('mFeedback').textContent = 'Not quite. Try again.'; $('mFeedback').className = 'feedback bad';
  $('mInput').select(); renderRiddleExtras();
}
function riddleSolved(key) {
  const ch = C(), st = T();
  if (ch.riddle !== key) return;
  if (ch.kind === 'final') return modal({ title: 'The lock clicks', html: fill(st.solved), ok: 'Enter the code', onOk: openCode });
  if (ch.useTool) {
    return modal({ title: 'Solved', html: fill(st.solved), ok: 'Use the ' + item('tool').name, onOk: () => {
      bagDrop(item('tool').name); advanceWith(st.found, st.foundTitle || 'Look closer');
    } });
  }
  if (ch.kind === 'device') {
    const d = giveDigit(ch.digit);
    return advanceWith(fill(st.solved) + digitHtml(d), 'Solved', endAR);
  }
  if (ch.digit !== undefined) { const d = giveDigit(ch.digit); return advanceWith(fill(st.solved) + digitHtml(d), 'Solved'); }
  advanceWith(st.solved, 'Solved');
}
const digitHtml = (d) => '<p class="digit">Code digit: <b>' + d + '</b></p>';
function advanceWith(html, title, after) { advance(); modal({ title, html: fill(html), onOk: after || null }); }

// ---------- Cards ----------
function handleCard(id) {
  const idx = CHAIN.findIndex((c) => c && c.card === id);
  if (idx < 0) return modal({ title: 'Unknown card', html: '<p>That card is not part of this game.</p>' });
  if (S.step < idx) return modal({ title: 'Not yet', html: '<p>' + fill(R.teasers?.[id] || 'Something is hidden here, but it is not time yet. Follow the clues in order.') + '</p>' });
  if (S.step > idx) return modal({ title: 'Already done', html: '<p>Nothing more here. You solved this one.</p>' });
  const ch = C(), st = T();
  if (ch.kind === 'riddle') return openRiddle(ch.riddle);
  if (ch.kind === 'final') return modal({ title: st.cardTitle || 'The exit', html: fill(st.found), ok: 'Read the riddle', onOk: () => openRiddle(ch.riddle) });
  S.cardReady[S.step] = true; save(); renderUI();
  const nm = item(ch.obj).name;
  if (S.practice) return modal({ title: 'The ' + nm + ' is here', html: '<p>Practice mode: tap "Practice: pretend I found it".</p>' });
  modal({ title: 'The ' + nm + ' is here', html: '<p>Point the phone at the floor or surface next to this card, then tap the screen to reveal it. Tap it again to use it.</p>', ok: 'Reveal it', onOk: () => enterAR() });
}

// ---------- Step actions (tap an AR object, or the practice button) ----------
function stepAction() {
  const ch = C(), st = T();
  if (ch.kind === 'hunt') { bagAdd(item(ch.obj).name); return advanceWith(st.found, 'You found the ' + item(ch.obj).name, endAR); }
  if (ch.kind === 'collect') { bagAdd(item(ch.obj).name); return advanceWith(st.found, 'You picked up the ' + item(ch.obj).name, endAR); }
  if (ch.kind === 'use') {
    bagDrop(item(ch.needs).name); if (ch.gives) bagAdd(item(ch.gives).name);
    const d = giveDigit(ch.digit);
    return advanceWith(fill(st.found) + digitHtml(d), 'You used the ' + item(ch.needs).name, endAR);
  }
  if (ch.kind === 'device') {
    S.parts = 0; save(); renderUI();
    return modal({ title: 'The ' + item(ch.obj).name, html: fill(st.found), ok: 'Read the riddle', onOk: () => openRiddle(ch.riddle) });
  }
}
function partCollected() {
  S.parts++; save(); renderUI();
  const n = C().count, p = item('part');
  if (S.parts < n) { arMsg('You found ' + S.parts + ' of ' + n + ' ' + p.plural + '. Keep looking.'); return; }
  advanceWith(T(10).found, 'All ' + n + ' ' + p.plural + ' found', endAR);
}

// ---------- Bonus items ----------
const REWARD = {
  star: ['Treasure star!', 'A bonus point for your team.'],
  time: ['Time bonus!', 'One minute back on the clock.'],
  hint: ['Hint token!', 'Use it for one extra hint on any clue, at no time cost.'],
};
function bonusAvail() { return (R.bonus || []).map((b, i) => i).filter((i) => !S.bonus.includes(i) && S.step >= R.bonus[i].from); }
function collectBonus(i) {
  if (S.bonus.includes(i)) return;
  const b = R.bonus[i]; S.bonus.push(i);
  if (b.reward === 'time') S.bonusTime = (S.bonusTime || 0) + 60;
  if (b.reward === 'hint') S.tokens = (S.tokens || 0) + 1;
  save(); renderUI(); tick();
  const [t, d] = REWARD[b.reward];
  const msg = 'Bonus: the ' + b.name + '! ' + t + ' ' + d;
  if (session) arMsg(msg); else modal({ title: 'Bonus: the ' + b.name, html: '<p><b>' + t + '</b> ' + d + '</p><p class="small">' + S.bonus.length + ' of ' + R.bonus.length + ' bonus items found.</p>' });
}

// ---------- QR scanner ----------
let stream = null, scanTimer = 0, detector = null, scanCanvas = null;
async function openScanner() {
  show($('game'), false); show($('scanner'));
  $('scanMsg').textContent = 'Point the camera at a card.';
  show($('practiceCards'), S.practice);
  grace(5000);
  if (!S.practice && arMode() === 'native') { // the app reads the cards from its own AR camera, so the room scan stays valid
    if (!nativeOn()) { if (!window.VERNative.startAR()) { $('scanMsg').textContent = 'The camera could not start.'; return; } nativeRunning = true; }
    document.body.classList.add('cam-through'); show($('cam'), false);
    window.VERNative.showAR(true); window.VERNative.scanQR(true);
    return;
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    $('cam').srcObject = stream; await $('cam').play();
  } catch (e) {
    $('scanMsg').textContent = 'The camera could not start. Allow camera access for this site, then try again.';
    show($('practiceCards')); return;
  }
  if (!detector && 'BarcodeDetector' in window) { try { detector = new BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { detector = null; } }
  scanLoop();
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
  if (text) {
    const pre = CARD_PREFIXES.find((p) => text.startsWith(p));
    if (pre) { closeScanner(); handleCard(text.slice(pre.length).trim().toUpperCase()); return; }
    $('scanMsg').textContent = 'That code is not one of the game cards.';
  }
  scanTimer = setTimeout(scanLoop, 200);
}
window.__verNativeQR = (text) => {
  if ($('scanner').classList.contains('hidden')) return;
  const pre = CARD_PREFIXES.find((p) => text.startsWith(p));
  if (pre) { closeScanner(); handleCard(text.slice(pre.length).trim().toUpperCase()); return; }
  $('scanMsg').textContent = 'That code is not one of the game cards.';
};
function closeScanner() {
  clearTimeout(scanTimer);
  if (document.body.classList.contains('cam-through')) {
    document.body.classList.remove('cam-through'); show($('cam'), true);
    try { window.VERNative.scanQR(false); if (!session) window.VERNative.showAR(false); } catch (e) {}
  }
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  grace(3000);
  show($('scanner'), false); show($('game')); renderUI();
}

// ---------- AR (WebXR) ----------
let renderer, scene, camera, controller, reticle, session = null, refSpace, hitSource = null, ending = false;
let arStart = 0, cands = [], props = [], placedDone = false;
const raycaster = new THREE.Raycaster(), tmpM = new THREE.Matrix4();
const arMsg = (t) => { $('arMsg').textContent = t; };

function initThree() {
  if (renderer) return;
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.xr.enabled = true;
  renderer.domElement.style.cssText = 'position:fixed;inset:0;display:none';
  document.body.appendChild(renderer.domElement);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 40);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(1, 3, 2); scene.add(sun);
  reticle = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.08, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  reticle.matrixAutoUpdate = false; reticle.visible = false; scene.add(reticle);
  controller = renderer.xr.getController(0);
  controller.addEventListener('select', onSelect);
  scene.add(controller);
}
function addProp(spec, pos, role, normal) {
  const o = makeProp(spec);
  o.position.copy(pos);
  if (normal) { o.lookAt(pos.clone().add(normal)); o.userData.wall = true; }
  o.userData.role = role; o.userData.baseY = pos.y;
  scene.add(o); props.push(o); return o;
}
async function enterAR() {
  if (S.practice || session) return;
  const mode = arMode();
  if (mode === 'native') return enterNative();
  if (mode === 'look') return enterLook();
  initThree();
  reticle.material.color.set(R.colors.accent);
  grace(8000);
  try {
    session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay'], domOverlay: { root: $('app') } });
  } catch (e) {
    session = null;
    return modal({ title: 'AR could not start', html: '<p>Check that Google Play Services for AR is installed and up to date, and that camera access is allowed.</p>' });
  }
  arStart = performance.now(); cands = []; placedDone = false;
  renderer.xr.setReferenceSpaceType('local');
  await renderer.xr.setSession(session);
  refSpace = renderer.xr.getReferenceSpace();
  const viewer = await session.requestReferenceSpace('viewer');
  hitSource = await session.requestHitTestSource({ space: viewer });
  session.addEventListener('end', onSessionEnd);
  document.body.classList.add('in-ar');
  renderer.domElement.style.display = 'block';
  show($('game'), false); show($('arHud'));
  const ch = C();
  arMsg(['collect', 'device'].includes(ch.kind) ? 'Point at the surface next to the card, then tap the screen.'
    : ch.where === 'wall' ? 'Point at the walls and move the phone slowly.' : 'Point at the floor and move the phone slowly.');
  renderer.setAnimationLoop(render);
}
function endAR() { if (session && !ending) { ending = true; grace(5000); session.end().catch(() => {}); } }
function onSessionEnd() {
  renderer.setAnimationLoop(null);
  if (hitSource) { hitSource.cancel(); hitSource = null; }
  for (const o of props) scene.remove(o);
  props = []; reticle.visible = false; session = null; ending = false;
  renderer.domElement.style.display = 'none';
  document.body.classList.remove('in-ar');
  show($('arHud'), false);
  if (!$('scanner').classList.contains('hidden')) return;
  show($('game')); renderUI();
}
function render(t, frame) { // WebXR frame
  if (!frame) return;
  const vp = frame.getViewerPose(refSpace);
  let m = null, cam = null;
  if (hitSource && vp) { cam = vp.transform.position; const res = frame.getHitTestResults(hitSource); if (res.length) m = res[0].getPose(refSpace).transform.matrix; }
  arStep(performance.now(), cam, m, !!(hitSource && vp));
}
// One frame of game AR, whatever drives it (WebXR, the Android app's ARCore, or look-around mode).
function arStep(now, cam, m, tracking) {
  const ch = C();
  if (scan) { if (tracking) scanStep(cam, m); reticle.visible = false; renderer.render(scene, camera); return; }
  if (session && session.alt === 'native' && tracking) distanceHint(now, cam);
  if (tracking) {
    if (m) {
      reticle.matrix.fromArray(m);
      reticle.visible = !placedDone || ['collect', 'device'].includes(ch.kind);
      const floor = m[5] > 0.85 && m[13] < cam.y - 0.4, wall = Math.abs(m[5]) < 0.3;
      const want = ch.where === 'wall' ? wall : floor;
      if (!placedDone && ['hunt', 'use', 'gather'].includes(ch.kind) && (want || (ch.where === 'wall' && floor && (now - arStart) > 15000)))
        cands.push({ p: new THREE.Vector3(m[12], m[13], m[14]), n: wall ? new THREE.Vector3(m[4], m[5], m[6]) : null });
    } else reticle.visible = false;
    if (!placedDone && ['hunt', 'use', 'gather'].includes(ch.kind)) autoPlace(now, cam);
  }
  for (const o of props) { if (!o.userData.wall) o.rotation.y += 0.01; o.position.y = o.userData.baseY + (o.userData.wall ? 0 : 0.02) + Math.sin(now / 400) * 0.01; }
  renderer.render(scene, camera);
}
function autoPlace(now, cam) {
  const secs = (now - arStart) / 1000, ch = C();
  if (cands.length < 40 || secs < 5) {
    arMsg(secs > 15 && cands.length < 10 ? 'Still looking. Use good light and point at a patterned floor, rug or wall.' : 'Scanning... keep moving slowly.');
    return;
  }
  const here = new THREE.Vector3().setFromMatrixPosition(reticle.matrix);
  const ok = cands.filter((c) => { const d = Math.hypot(c.p.x - cam.x, c.p.z - cam.z); return d > 0.5 && d < 3.5; });
  const pool = ok.length ? ok : cands;
  // Spread items out: each new spot is the one farthest from the player's view and from items already placed.
  const chosen = [];
  const n = ch.kind === 'gather' ? ch.count : 1;
  for (let i = 0; i < n; i++) {
    let best = pool[0], bestD = -1;
    for (const c of pool) {
      const d = Math.min(c.p.distanceTo(here), ...chosen.map((x) => x.p.distanceTo(c.p) * 1.5));
      if (d > bestD) { best = c; bestD = d; }
    }
    chosen.push(best);
  }
  const spec = item(ch.obj);
  for (const c of chosen) addProp(spec, c.p, ch.kind === 'gather' ? 'part' : 'step', c.n);
  // Up to two bonus items, hidden well away from everything else.
  let bonusPlaced = 0;
  for (const i of bonusAvail().slice(0, 2)) {
    let best = null, bestD = 0.4;
    for (const c of pool) {
      const d = Math.min(c.p.distanceTo(here) * 0.7, ...chosen.map((x) => x.p.distanceTo(c.p)));
      if (d > bestD) { best = c; bestD = d; }
    }
    if (!best) break;
    const o = addProp(R.bonus[i], best.p, 'bonus', best.n); o.userData.bonus = i; o.scale.multiplyScalar(0.8);
    chosen.push(best); bonusPlaced++;
  }
  placedDone = true;
  arMsg(ch.kind === 'gather' ? n + ' ' + spec.plural + ' are hidden around the room. Find and tap them all.'
    : ch.kind === 'use' ? 'Something appeared nearby. Look around and tap it.' : 'Something glinted nearby. Look around and tap it.');
  if (bonusPlaced) arMsg($('arMsg').textContent + ' Bonus treasure is hidden here too!');
}
function onSelect() {
  if (modalOpen() || !session) return;
  tmpM.identity().extractRotation(controller.matrixWorld);
  raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
  raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tmpM);
  tapRay();
}
function tapRay() {
  const hit = raycaster.intersectObjects(props.map((o) => o.userData.hb), false)[0];
  const ch = C();
  if (hit) {
    const o = hit.object.parent;
    if (o.userData.role === 'bonus') { scene.remove(o); props = props.filter((p) => p !== o); return collectBonus(o.userData.bonus); }
    if (o.userData.role === 'part') { scene.remove(o); props = props.filter((p) => p !== o); return partCollected(); }
    return stepAction();
  }
  if (['collect', 'device'].includes(ch.kind) && !placedDone && reticle.visible) {
    addProp(item(ch.obj), new THREE.Vector3().setFromMatrixPosition(reticle.matrix), 'step');
    placedDone = true;
    arMsg('There it is! Tap the ' + item(ch.obj).name + '.');
  }
}

// ---------- AR without WebXR: look-around mode (iPhone, other browsers) and the Android app's ARCore ----------
// Both use a stand-in session object so the rest of the game treats them like a WebXR session.
const hasNative = () => !!(window.VERNative && window.VERNative.arAvailable && window.VERNative.arAvailable());
function arMode() { return S.practice ? 'practice' : S.lookOnly ? 'look' : arSupported ? 'ar' : hasNative() ? 'native' : 'look'; }
function startAltSession(kind, cleanup) {
  arStart = performance.now(); cands = []; placedDone = false;
  session = { alt: kind, end: () => { cleanup(); setTimeout(onSessionEnd, 0); return Promise.resolve(); } };
  document.body.classList.add('in-ar');
  renderer.domElement.style.display = 'block';
  show($('game'), false); show($('arHud'));
  const ch = C();
  arMsg(['collect', 'device'].includes(ch.kind) ? 'Point at the floor or a surface near the card, then tap the screen.'
    : kind === 'look' ? 'Turn around slowly and look at the floor and walls.' : ch.where === 'wall' ? 'Point at the walls and move the phone slowly.' : 'Point at the floor and move the phone slowly.');
}
// Taps on the 3D view (look-around and native modes).
let tapFrom = null, dragLook = false, yaw = 0, pitch = -0.6, oriented = false;
window.addEventListener('pointerdown', (e) => { if (session && session.alt && !e.target.closest('button, input, .modal, .hud')) tapFrom = { x: e.clientX, y: e.clientY, yaw, pitch }; });
window.addEventListener('pointermove', (e) => {
  if (!tapFrom || !session || session.alt !== 'look' || oriented) return;
  yaw = tapFrom.yaw + (e.clientX - tapFrom.x) * 0.006; pitch = Math.max(-1.45, Math.min(1.2, tapFrom.pitch + (e.clientY - tapFrom.y) * 0.006));
});
window.addEventListener('pointerup', (e) => {
  const f = tapFrom; tapFrom = null;
  if (!f || !session || !session.alt || modalOpen()) return;
  if (Math.hypot(e.clientX - f.x, e.clientY - f.y) > 12) return; // a drag, not a tap
  tapAt(e.clientX, e.clientY);
});
let lastTapAt = -1e9;
// A tap selects the item under the finger, or failing that the nearest item within a thumb's width of it.
function tapAt(x, y) {
  lastTapAt = performance.now();
  const ndc = new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  if (!raycaster.intersectObjects(props.map((o) => o.userData.hb), false).length && props.length) {
    let best = null, bd = 0.22; const q = new THREE.Vector3();
    for (const o of props) {
      o.userData.hb.getWorldPosition(q);
      if (q.distanceTo(camera.position) > 8) continue;
      q.project(camera); if (q.z > 1 || q.z < -1) continue;
      const d = Math.hypot((q.x - ndc.x) * innerWidth / innerHeight, q.y - ndc.y);
      if (d < bd) { bd = d; best = q.clone(); }
    }
    if (best) raycaster.setFromCamera(new THREE.Vector2(best.x, best.y), camera);
  }
  tapRay();
}

// Look-around mode: the camera feed fills the screen and the clues sit around the player, kept in place by the
// phone's motion sensors. A virtual floor (1.4 m below the phone) and a ring of walls 2.2 m away stand in for real surfaces.
const EYE = 1.4, WALL_R = 2.2;
const lookQ = { zee: new THREE.Vector3(0, 0, 1), e: new THREE.Euler(), q0: new THREE.Quaternion(), q1: new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)) };
let lookOri = null, lookStream = null;
function onOrient(e) {
  if (e.alpha == null && e.beta == null) return;
  oriented = true; lookOri = e;
}
function floorM(x, z) { return new THREE.Matrix4().makeTranslation(x, 0, z).toArray(); }
function wallM(p, n) {
  const y = n.clone(), z = new THREE.Vector3(0, 1, 0), x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(p).toArray();
}
function lookHit(dir) {
  const hz = Math.hypot(dir.x, dir.z);
  if (dir.y < -0.05) { const t = -EYE / dir.y, x = dir.x * t, z = dir.z * t; if (Math.hypot(x, z) <= WALL_R) return floorM(x, z); }
  if (hz > 0.05) {
    const t = WALL_R / hz, y = EYE + dir.y * t;
    if (y > 0.2 && y < 2.4) return wallM(new THREE.Vector3(dir.x * t, y, dir.z * t), new THREE.Vector3(-dir.x / hz, 0, -dir.z / hz));
  }
  return null;
}
async function enterLook() {
  initThree();
  grace(8000);
  const DOE = window.DeviceOrientationEvent;
  let perm = Promise.resolve();
  if (DOE && typeof DOE.requestPermission === 'function') perm = DOE.requestPermission().catch(() => 'denied'); // iPhone: must be asked on the tap
  const video = $('lookVideo');
  try {
    lookStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    video.srcObject = lookStream; await video.play().catch(() => {});
  } catch (e) { lookStream = null; }
  await perm;
  oriented = false; lookOri = null; yaw = 0; pitch = -0.6;
  window.addEventListener('deviceorientation', onOrient);
  show(video, !!lookStream);
  document.body.classList.toggle('nocam', !lookStream);
  camera.matrixAutoUpdate = true; camera.matrixWorldAutoUpdate = true;
  camera.fov = 60; camera.aspect = innerWidth / innerHeight; camera.position.set(0, EYE, 0); camera.updateProjectionMatrix();
  startAltSession('look', () => {
    window.removeEventListener('deviceorientation', onOrient);
    if (lookStream) lookStream.getTracks().forEach((t) => t.stop()); lookStream = null;
    video.srcObject = null; show(video, false); document.body.classList.remove('nocam');
  });
  // Seed hiding places all around the player, so things can hide behind them too.
  for (let i = 0; i < 48; i++) {
    const a = Math.random() * Math.PI * 2, r = 0.9 + Math.random() * 1.2;
    const m = (C().where === 'wall') ? wallM(new THREE.Vector3(Math.cos(a) * WALL_R, 0.6 + Math.random() * 1.2, Math.sin(a) * WALL_R), new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a))) : floorM(Math.cos(a) * r, Math.sin(a) * r);
    if (['hunt', 'use', 'gather'].includes(C().kind)) cands.push({ p: new THREE.Vector3(m[12], m[13], m[14]), n: C().where === 'wall' ? new THREE.Vector3(m[4], m[5], m[6]) : null });
  }
  if (!lookStream) arMsg('No camera here, so drag to look around and tap the clues.');
  renderer.setAnimationLoop(lookFrame);
}
function lookFrame() {
  if (!session || session.alt !== 'look') return;
  if (oriented && lookOri) {
    const o = lookOri, d = THREE.MathUtils.DEG2RAD, sa = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    lookQ.e.set((o.beta || 0) * d, (o.alpha || 0) * d, -(o.gamma || 0) * d, 'YXZ');
    camera.quaternion.setFromEuler(lookQ.e).multiply(lookQ.q1).multiply(lookQ.q0.setFromAxisAngle(lookQ.zee, -sa * d));
  } else camera.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
  camera.updateMatrixWorld();
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  arStep(performance.now(), camera.position, lookHit(dir), true);
}

// Android app: ARCore runs natively and draws the camera behind this page; each frame it sends the camera pose,
// projection and the surface under the screen centre, laid out like a WebXR hit-test result.
async function enterNative() {
  initThree();
  grace(8000);
  if (!nativeOn() && !window.VERNative.startAR()) { let why = ''; try { why = window.VERNative.lastError ? window.VERNative.lastError() : ''; } catch (e) {} return modal({ title: 'AR could not start', html: '<p>Check that Google Play Services for AR is installed and that camera access is allowed, then try again.</p>' + (why ? '<p class="small">' + esc(why) + '</p>' : '') }); }
  camera.matrixAutoUpdate = false; camera.matrixWorldAutoUpdate = false;
  Object.assign(dbg, { frames: 0, tracked: 0, hits: 0, virt: 0, native: 'starting', since: 0, floorY: null });
  setTimeout(() => { if (session && session.alt === 'native' && !dbg.frames) { dbg.native = 'no camera frames from the app yet'; showDebug(); } }, 3000);
  nativeRunning = true;
  startAltSession('native', () => { scan = null; show($('arDebug'), false); show($('arSwitch'), false); show($('arDone'), false); clearScanDots();
    try { window.VERNative.showAR(false); } catch (e) {} camera.matrixAutoUpdate = true; camera.matrixWorldAutoUpdate = true; });
  try { window.VERNative.showAR(true); } catch (e) {}
  if (!layoutValid()) startScan(); else placeFromLayout();
  pullNative();
}
// The page fetches each AR frame from the app on its own animation frame. (Pushing frames from the app kept the
// page so busy that taps and buttons stopped responding on real phones.)
let pulling = false;
function pullNative() {
  if (pulling || !window.VERNative || !window.VERNative.frame) return;
  pulling = true;
  const loop = () => {
    if (!session || session.alt !== 'native') { pulling = false; return; }
    let f = ''; try { f = window.VERNative.frame(); } catch (e) {}
    if (f) window.__verNativeFrame(f);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
// The app keeps ARCore running for the whole game, so positions found in the room scan stay valid between clues.
let nativeRunning = false;
const nativeOn = () => { try { return nativeRunning && window.VERNative.running(); } catch (e) { return false; } };
const nativeSid = () => { try { return window.VERNative.sessionId(); } catch (e) { return ''; } };
const layoutValid = () => !!(S.layout && S.layout.sid && S.layout.sid === nativeSid());
function nativeStop() { nativeRunning = false; try { if (window.VERNative) window.VERNative.stopAR(); } catch (e) {} }

// ---------- Room scan (Android app) ----------
// The players walk the phone around the room once. Floor and wall points found by ARCore are kept on a 50 cm grid,
// and every AR item of the game is then hidden across those points, well spread out.
const SCAN_FLOOR = 18, SCAN_WALL = 4;
let scan = null, scanDots = [];
function startScan() {
  scan = { t0: Date.now(), floor: new Map(), wall: new Map(), origin: null };
  placedDone = true; // no normal placement while scanning
  arMsg('Room scan: walk slowly around the room, pointing the phone at the floor, then at the walls. The bar fills as the room is mapped.');
  showScan();
}
function clearScanDots() { for (const d of scanDots) scene.remove(d); scanDots = []; }
function scanStep(cam, m) {
  if (!scan.origin) scan.origin = { x: cam.x, z: cam.z };
  if (!m) return;
  const floor = m[5] > 0.85 && m[13] < cam.y - 0.4, wall = Math.abs(m[5]) < 0.3;
  if (!floor && !wall) return;
  const x = m[12], y = m[13], z = m[14], key = Math.round(x * 2) + ',' + Math.round(z * 2) + (wall ? ',' + Math.round(y * 2) : '');
  const map = floor ? scan.floor : scan.wall;
  if (map.has(key)) return;
  map.set(key, { p: [x, y, z], n: wall ? [m[4], m[5], m[6]] : null });
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.05, 16), new THREE.MeshBasicMaterial({ color: R.colors.accent, transparent: true, opacity: 0.8 }));
  dot.position.set(x, y + (floor ? 0.01 : 0), z);
  if (floor) dot.rotation.x = -Math.PI / 2; else dot.lookAt(new THREE.Vector3(x + m[4], y + m[5], z + m[6]));
  scene.add(dot); scanDots.push(dot);
  showScan();
}
function scanProgress() { return Math.min(1, scan.floor.size / SCAN_FLOOR) * 0.75 + Math.min(1, scan.wall.size / SCAN_WALL) * 0.25; }
function showScan() {
  if (!scan) return;
  const pc = Math.round(scanProgress() * 100), secs = (Date.now() - scan.t0) / 1000;
  const enough = pc >= 100 || (scan.floor.size >= 6 && secs > 40);
  arMsg((pc >= 100 ? 'Room mapped! ' : 'Room scan: walk slowly around the room, pointing at the floor, then at the walls. ') +
    `${pc}% (floor ${Math.min(scan.floor.size, SCAN_FLOOR)}/${SCAN_FLOOR}, walls ${Math.min(scan.wall.size, SCAN_WALL)}/${SCAN_WALL})`);
  const b = $('arDone'); show(b, enough || secs > 60);
  b.textContent = enough ? 'Start the game' : 'Skip the scan';
}
function finishScan() {
  const secs = (Date.now() - scan.t0) / 1000;
  S.pausedTotal = (S.pausedTotal || 0) + secs * 1000; // the scan does not use up game time
  if (scan.floor.size >= 3) S.layout = makeLayout(scan); else S.layout = null;
  scan = null; clearScanDots(); save(); tick();
  placedDone = false; cands = []; arStart = performance.now();
  placeFromLayout();
}
// Farthest-point spreading: each new spot is as far as possible from the start point and from spots already used.
function makeLayout(sc) {
  const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const floor = [...sc.floor.values()], wall = [...sc.wall.values()], used = [];
  const o = new THREE.Vector3(sc.origin.x, 0, sc.origin.z);
  function pick(pool) {
    let best = null, bestD = -1;
    for (const c of pool) {
      const p = V(c.p); if (used.some((u) => u === c)) continue;
      const flat = new THREE.Vector3(p.x, 0, p.z);
      const d = Math.min(flat.distanceTo(o) * 0.8, ...used.map((u) => V(u.p).distanceTo(p)));
      if (d > bestD) { best = c; bestD = d; }
    }
    if (best) used.push(best);
    return best || pool[0];
  }
  const L = { sid: nativeSid(), start: pick(floor), container: pick(floor), wallObj: wall.length ? pick(wall) : pick(floor), parts: [pick(floor), pick(floor), pick(floor)], bonus: [] };
  for (let i = 0; i < 6; i++) L.bonus.push(i % 2 && wall.length >= 3 ? pick(wall) : pick(floor));
  return L;
}
function spotOf(key, i) { const L = S.layout; const c = i == null ? L[key] : L[key][i]; return c && { p: new THREE.Vector3(...c.p), n: c.n ? new THREE.Vector3(...c.n) : null }; }
function placeFromLayout() {
  const ch = C();
  if (!S.layout) { placedDone = false; return; } // scan skipped: fall back to finding surfaces as before
  if (['hunt', 'use', 'gather'].includes(ch.kind)) {
    if (ch.kind === 'gather') { for (let i = S.parts; i < ch.count; i++) { const s = spotOf('parts', i); addProp(item('part'), s.p, 'part', s.n); } }
    else { const s = spotOf(ch.kind === 'hunt' ? 'start' : ch.obj); addProp(item(ch.obj), s.p, 'step', s.n); }
    placedDone = true;
    arMsg(ch.kind === 'gather' ? 'Three ' + item('part').plural + ' are hidden around the room. Walk around and find them.' : 'Something is hidden somewhere in the room. Walk around and look for it.');
  } else placedDone = false; // card steps: tap to reveal next to the card, as before
  let n = 0;
  for (const i of bonusAvail()) { const s = spotOf('bonus', i); if (!s) continue; const o = addProp(R.bonus[i], s.p, 'bonus', s.n); o.userData.bonus = i; o.scale.multiplyScalar(0.8); n++; }
  if (n && ['hunt', 'use', 'gather'].includes(ch.kind)) arMsg($('arMsg').textContent + ' Bonus treasure is hidden around the room too!');
}
// Warmer / colder: how far the nearest thing to find is.
let lastNear = 0, lastDist = null;
function distanceHint(now, cam) {
  if (scan || !S.layout || now - lastNear < 700 || modalOpen()) return;
  const ch = C(); if (!['hunt', 'use', 'gather'].includes(ch.kind)) return;
  lastNear = now;
  const targets = props.filter((o) => o.userData.role === 'step' || o.userData.role === 'part'); if (!targets.length) return;
  const d = Math.min(...targets.map((o) => Math.hypot(o.position.x - cam.x, o.position.z - cam.z)));
  const trend = lastDist == null ? '' : d < lastDist - 0.15 ? 'Warmer! ' : d > lastDist + 0.15 ? 'Colder... ' : '';
  lastDist = d;
  arMsg(trend + (d < 1 ? 'It is very close. Look down and around you.' : 'It is about ' + d.toFixed(1) + ' m away.'));
}
// Status shown on screen in the app's AR view, so a tester can report what the phone sees.
const dbg = { frames: 0, tracked: 0, hits: 0, virt: 0, native: '', since: 0, floorY: null };
window.__verNativeStatus = (t) => { dbg.native = String(t); };
window.__verNativeFrame = (f) => {
  if (!session || session.alt !== 'native') return;
  if (typeof f === 'string') f = JSON.parse(f);
  dbg.frames++; if (f.tracking) dbg.tracked++;
  camera.matrixWorld.fromArray(f.v); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  camera.projectionMatrix.fromArray(f.p); camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  const cam = { x: f.v[12], y: f.v[13], z: f.v[14] }, now = performance.now();
  let hit = f.hit || null;
  if (hit) { dbg.hits++; if (hit[5] > 0.85 && hit[13] < cam.y - 0.4) dbg.floorY = dbg.floorY == null ? hit[13] : Math.min(dbg.floorY, hit[13]); }
  // Fallback: if the phone has found no surface after 8 s, use an estimated floor (1.3 m below the phone, or the lowest
  // floor point seen) so the clues still appear.
  if (!hit && f.tracking && !placedDone && now - arStart > 8000) {
    const fy = dbg.floorY != null ? dbg.floorY : cam.y - 1.3;
    const dir = new THREE.Vector3(-f.v[8], -f.v[9], -f.v[10]).normalize();
    if (dir.y < -0.15) { const t = (fy - cam.y) / dir.y; if (t > 0.3 && t < 4) { hit = new THREE.Matrix4().makeTranslation(cam.x + dir.x * t, fy, cam.z + dir.z * t).toArray(); dbg.virt++; } }
  }
  arStep(now, cam, hit, !!f.tracking);
  if (f.tap && now - lastTapAt > 500) { // a tap the app saw but the page did not
    const x = f.tap[0] * innerWidth, y = f.tap[1] * innerHeight, el = document.elementFromPoint(x, y);
    if (!(el && el.closest('button, input, .modal')) && !modalOpen()) tapAt(x, y);
  }
  if (now - dbg.since > 400) { dbg.since = now; showDebug(); }
};
function showDebug() {
  const el = $('arDebug'); if (!el) return;
  show(el, params.has('debug'));
  el.textContent = `AR status: frames ${dbg.frames}, tracking ${dbg.tracked ? Math.round(100 * dbg.tracked / dbg.frames) : 0}%, surfaces hit ${dbg.hits}` +
    (dbg.virt ? `, estimated floor ${dbg.virt}` : '') + `, spots ${cands.length}, items ${props.length}` + (dbg.native ? ` | ${dbg.native}` : '');
  const sw = $('arSwitch');
  if (sw) show(sw, !placedDone && ['hunt', 'use', 'gather'].includes(C().kind) && performance.now() - arStart > 20000);
}
if (params.has('debug')) window.__VER_DEBUG = {
  props: () => props,
  cam: () => camera,
  aim: (o) => { const c = camera.position, q = new THREE.Vector3(); o.userData.hb.getWorldPosition(q); const d = q.sub(c);
    yaw = Math.atan2(-d.x, -d.z); pitch = Math.atan2(d.y, Math.hypot(d.x, d.z)); return { x: innerWidth / 2, y: innerHeight / 2 }; },
};
const nativeLock = (on) => { if (on) pinGraceUntil = Date.now() + 30000; try { if (window.VERNative && window.VERNative.lock) window.VERNative.lock(!!on); } catch (e) {} };

// ---------- Finish ----------
function escaped() { finish('escaped'); }
function finish(how) {
  if (!S || S.finished) return;
  S.finished = how; S.finishedAt = Date.now(); save(); endAR(); renderUI(); nativeLock(false); nativeStop();
  const hints = Object.values(S.hintsUsed).reduce((a, b) => a + b, 0) + Object.values(S.riddleHints).reduce((a, b) => a + b, 0);
  const rows = [['Room', R.title], ['Team', S.team || '-'], ['Level', L().name], ['Time used', fmt(elapsed())], ['Hints used', hints],
    ['Time added for hints', fmt(S.penalty)],
    ...((R.bonus || []).length ? [['Bonus items found', S.bonus.length + ' of ' + R.bonus.length + ' (' + S.bonus.filter((i) => R.bonus[i].reward === 'star').length + ' stars)'], ['Time back from bonuses', fmt(S.bonusTime || 0)]] : []), ['Status', S.compromised ? 'COMPROMISED (' + S.reasons.join('; ') + ')' : 'Fair play'], ['Mode', S.practice ? 'Practice (no AR)' : ({ native: 'AR (Android app)', look: 'Look-around (no WebXR)' })[arMode()] || 'AR']];
  const win = how === 'escaped';
  modal({ title: win ? 'You escaped!' : 'Time is up', html: '<p>' + fill(win ? R.ending : R.timeup) + '</p><table class="results"></table>', ok: 'New game',
    onOk: () => { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} location.reload(); } });
  const tb = document.querySelector('#mBody table');
  for (const [k, v] of rows) { const tr = tb.insertRow(); tr.insertCell().textContent = k; tr.insertCell().textContent = v; }
}

// ---------- Back button: never leave the game ----------
let guarded = false;
const guard = () => { try { history.pushState({ ver: 1 }, ''); guarded = true; } catch (e) {} };
document.addEventListener('pointerdown', () => { if (S && !guarded) guard(); }, true); // Chrome skips entries added without a tap
window.addEventListener('popstate', () => {
  guarded = false;
  if (!S) return;
  grace(1500);
  if (S.pausedAt || ['PW', 'NEWPW'].includes(riddleKey)) { /* stay put */ }
  else if (modalOpen() && riddleKey) { show($('modal'), false); riddleKey = null; }
  else if (modalOpen() && !S.finished) closeModal();
  else if (!$('scanner').classList.contains('hidden')) closeScanner();
  else if (session) endAR();
  guard();
});

// ---------- Admin password, pause and host mode ----------
const ADMIN_KEY = 'ver-admin-hash';
// Opened from the Android app: it passes its admin password hash in the URL fragment, so pause uses the same password,
// and host tools live in the app.
(() => { const m = /[#&]ah=([0-9a-f]{64})/.exec(location.hash); if (m) { try { localStorage.setItem(ADMIN_KEY, m[1]); } catch (e) {} history.replaceState(history.state, '', location.pathname + location.search); } })();
if (params.has('app')) { const hb = document.getElementById('hostBtn'); if (hb) hb.style.display = 'none'; }
async function hash(text) {
  try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('ver:' + text)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); }
  catch (e) { return 'plain:' + text; }
}
async function checkAdmin(pw) { let stored = null; try { stored = localStorage.getItem(ADMIN_KEY); } catch (e) {} return (await hash(pw)) === (stored || await hash('admin')); }
let pwThen = null;
function pwForm(title, intro, placeholder, button) {
  modal({ title, ok: 'Cancel' });
  $('mBody').innerHTML = '<p>' + intro + '</p>';
  show($('mForm')); $('mInput').type = 'password'; $('mInput').value = ''; $('mInput').inputMode = 'text'; $('mInput').placeholder = placeholder;
  $('mChoices').innerHTML = ''; $('mFeedback').textContent = ''; $('mFeedback').className = 'feedback';
  $('mSubmit').textContent = button; $('mInput').focus();
}
function askPassword(title, then, intro = 'Enter the admin password.') { pwForm(title, intro, 'Admin password', 'OK'); riddleKey = 'PW'; pwThen = then; }
async function submitPassword(text) {
  if (riddleKey === 'NEWPW') {
    if (text.length < 4) { $('mFeedback').textContent = 'Use at least 4 characters.'; $('mFeedback').className = 'feedback bad'; return; }
    try { localStorage.setItem(ADMIN_KEY, await hash(text)); } catch (e) {}
    resetForm(); return modal({ title: 'Password changed', html: '<p>The new admin password is saved on this phone. Write it down somewhere safe.</p>' });
  }
  if (await checkAdmin(text)) { const f = pwThen; pwThen = null; resetForm(); show($('modal'), false); riddleKey = null; if (f) f(); return; }
  $('mFeedback').textContent = 'Wrong password.'; $('mFeedback').className = 'feedback bad'; $('mInput').select();
}
function resetForm() { $('mInput').type = 'text'; $('mSubmit').textContent = 'Answer'; }
function changePassword() {
  askPassword('Change admin password', () => { pwForm('New admin password', 'Type the new password (at least 4 characters).', 'New password', 'Save'); riddleKey = 'NEWPW'; },
    'Enter the current admin password first.');
}
function pauseGame() {
  if (!running() || S.pausedAt) return;
  askPassword('Pause the game', () => { endAR(); S.pausedAt = Date.now(); save(); tick(); showPaused(); nativeLock(false); });
}
function showPaused() {
  modal({ title: 'Game paused', html: '<p>The timer is stopped, and leaving the app is allowed while paused.</p><p>Tap Resume when the team is ready.</p>', ok: 'Resume', onOk: resumeGame });
}
function resumeGame() {
  if (!S || !S.pausedAt) return;
  S.pausedTotal = (S.pausedTotal || 0) + (Date.now() - S.pausedAt); S.pausedAt = 0; save(); tick(); renderUI(); nativeLock(true);
}

// Host mode: printable cards and answer sheets.
function openHost() { askPassword('Host mode', () => { show($('start'), false); show($('host')); renderHost(); }); }
function renderHost() {
  $('hostRooms').innerHTML = ROOMS.map((r) => `<label class="pick"><input type="checkbox" value="${r.id}" checked><i style="--sw:${r.colors.bg};--sw2:${r.colors.accent}"></i>${esc(r.title)}</label>`).join('');
}
const hostPicked = () => [...document.querySelectorAll('#hostRooms input:checked')].map((i) => roomById(i.value));
function printHtml(html) {
  if (window.VERNative && window.VERNative.print) { window.VERNative.print(html); return; }
  $('printArea').innerHTML = html; document.body.classList.add('printing');
  setTimeout(() => { try { window.print(); } catch (e) {} }, 300);
}
window.addEventListener('afterprint', () => { document.body.classList.remove('printing'); $('printArea').innerHTML = ''; });
function cardsHtml() {
  const cards = window.VER_CARDS || [];
  return '<div class="pcards">' + cards.map((c, i) => `<figure class="pcard"><p>Virtual Escape Room · card ${i + 1} of 8</p><h2>${c.name}</h2><div class="pqr">${c.svg}</div><p>Scan me with the game's Scan a card button</p></figure>`).join('') + '</div>' +
    '<section class="psheet"><h1>Where to hide the cards</h1><p>These 8 cards work in every room, but each room hides them in different places, so players cannot learn the spots. Print the answer sheet for the room you are playing: its first table says where each card goes and what props to set up.</p><p>Keep a clear patch of floor and one plain wall free for the virtual clues.</p></section>';
}
function answersHtml(r) {
  const strip = (h) => esc(String(h).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).replace(/\{(\w+)\}/g, (m, k) => r.items[k] ? esc(r.items[k].name) : m);
  const where = { A: 'SEAT', B: 'SHELF', C: 'PICTURE', D: 'TABLE', E: 'CORNER', F: 'DOOR' };
  const spot = (id) => (r.spots && r.spots[id]) || { n: CARDS.indexOf(id) + 1, place: id.toLowerCase(), setup: '' };
  let h = `<section class="psheet"><h1>${esc(r.title)}: host answer sheet</h1><p>${esc(r.intro)}</p><p class="pcode">Final code: <b>${r.code}</b></p>`;
  h += '<h2>Set up: where to hide the cards</h2><table><tr><th>Card</th><th>Hide it</th><th>How to set it up</th></tr>' +
    CARDS.map((id) => { const s = spot(id); return `<tr><td><b>Card ${s.n}</b></td><td>${esc(s.place)}</td><td>${esc(s.setup)}</td></tr>`; }).join('') + '</table>';
  h += '<h2>Clue chain</h2><table><tr><th>#</th><th>Clue</th><th>Where</th><th>What happens</th></tr>';
  for (let i = 1; i <= 12; i++) { const c = CHAIN[i], st = r.steps[i];
    h += `<tr><td>${i}</td><td>${esc(st.title)}</td><td>${c.card ? 'Card ' + spot(c.card).n + ', ' + esc(spot(c.card).place) : (c.where === 'wall' ? 'AR, on a wall' : 'AR, on the floor')}</td><td>${strip(st.found || st.solved)}</td></tr>`; }
  h += '</table><h2>Riddles and answers</h2><table><tr><th>Riddle</th><th>Easy</th><th>Medium</th><th>Hard</th></tr>';
  for (const k of 'ABCDEF') { const q = r.riddles[k];
    h += `<tr><td><b>${k}. ${esc(q.title)}</b><br>Card ${spot(where[k]).n}</td>` + ['easy', 'medium', 'hard'].map((lv) => `<td>${esc(q[lv].q)}<br><b>${esc(q[lv].a[0])}</b></td>`).join('') + '</tr>'; }
  return h + '</table></section>';
}

// ---------- Start ----------
function startGame(resume) {
  if (!resume) S = fresh($('team').value.trim(), chosenLevel, chosenRoom, forcePractice);
  R = roomById(S.room); applyTheme(R);
  $('gameRoom').textContent = R.title;
  show($('start'), false); show($('game')); renderUI(); tick();
  guard(); guard();
  if (!S.practice) nativeLock(true);
  if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
  if (!resume) modal({ title: R.title, html: '<p>' + esc(R.intro) + '</p><p>You have <b>' + L().minutes + ' minutes</b>. Stay in the game until you escape.</p>' + (S.practice ? '<p class="small">Practice mode: you can tap through the AR steps.</p>' : arMode() === 'native' ? '<p class="small">First, a quick room scan: walk around with the phone so the game can hide things all over the room. The scan does not use up game time.</p>' : arMode() === 'look' ? '<p class="small">Look-around mode: this browser has no AR, so the camera shows your room and the clues float around you. Turn slowly to find them.</p>' : '') , onOk: () => { if (arMode() === 'native' && S.step === 1) enterAR(); } });
}

async function init() {
  if (navigator.xr) { try { arSupported = await navigator.xr.isSessionSupported('immersive-ar'); } catch (e) { arSupported = false; } }
  $('arSupport').textContent = forcePractice ? 'Practice mode: AR steps can be tapped through.' : arSupported ? 'AR is ready on this device.' : hasNative() ? 'AR is ready (built into the app).' :
    (window.isSecureContext ? 'This browser has no AR (for example Safari on iPhone), so the game uses look-around mode: the camera shows your room and the clues float around you as you turn. For full AR, use Chrome on an ARCore Android phone or the Android app.' : 'This page must be opened over HTTPS for the camera and AR to work.');
  const saved = load();
  if (saved && !saved.finished && roomById(saved.room)) {
    const gap = Date.now() - (saved.lastSeen || 0);
    show($('resumeBtn'));
    $('resumeBtn').textContent = 'Resume saved game: ' + roomById(saved.room).title;
    $('resumeBtn').onclick = () => { S = saved; startGame(true); if (S.pausedAt) showPaused(); else if (gap > RELOAD_LIMIT_MS) compromise('page closed for ' + Math.round(gap / 1000) + ' s'); };
  }
  if (params.get('room') && roomById(params.get('room'))) chosenRoom = params.get('room');
  renderStart();
  $('practiceCards').innerHTML = CARDS.map((c, i) => `<button type="button" data-card="${c}">Card ${i + 1}</button>`).join('');
}

// ---------- Events ----------
$('levels').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; chosenLevel = b.dataset.level; renderStart(); });
$('rooms').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; chosenRoom = b.dataset.room; renderStart(); });
$('startBtn').addEventListener('click', () => { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} startGame(false); });
$('arBtn').addEventListener('click', enterAR);
$('scanBtn').addEventListener('click', openScanner);
$('hintBtn').addEventListener('click', stepHint);
$('arHint').addEventListener('click', stepHint);
$('arExit').addEventListener('click', endAR);
$('arSwitch').addEventListener('click', () => { S.lookOnly = true; save(); endAR(); nativeStop(); setTimeout(enterAR, 700); });
$('arDone').addEventListener('click', () => { if (scan) finishScan(); });
$('scanClose').addEventListener('click', closeScanner);
$('practiceBtn').addEventListener('click', () => {
  if (C().kind === 'gather') { while (C().kind === 'gather') partCollected(); return; }
  stepAction();
});
$('bonusPractice').addEventListener('click', () => { const a = bonusAvail(); if (a.length) collectBonus(a[0]); });
$('practiceCards').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; closeScanner(); handleCard(b.dataset.card); });
$('mOk').addEventListener('click', closeModal);
$('pauseBtn').addEventListener('click', pauseGame);
$('hostBtn').addEventListener('click', openHost);
window.VER_EXPORT = { cardsHtml, answersHtml };
$('hostBack').addEventListener('click', () => { show($('host'), false); show($('start')); });
$('hostPw').addEventListener('click', changePassword);
$('hostCards').addEventListener('click', () => printHtml(cardsHtml()));
$('hostAnswers').addEventListener('click', () => { const rs = hostPicked(); if (rs.length) printHtml(rs.map(answersHtml).join('')); });
$('hostClear').addEventListener('click', () => { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} show($('resumeBtn'), false); modal({ title: 'Cleared', html: '<p>The saved game on this phone was removed.</p>' }); });
$('mHint').addEventListener('click', () => {
  const key = riddleKey; if (!key || key === 'CODE') return;
  if (spendHint(riddleData(key).hints, S.riddleHints, key)) renderRiddleExtras();
});
$('mForm').addEventListener('submit', (e) => { e.preventDefault(); answer($('mInput').value); });
$('mChoices').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) answer(b.dataset.choice); });
$('app').addEventListener('beforexrselect', (e) => { if (e.target.closest('button, input, .modal, .hud')) e.preventDefault(); });

init();
if ('serviceWorker' in navigator && !window.VERNative) navigator.serviceWorker.register('sw.js').catch(() => {});
