// The Clockmaker's Room: AR escape room prototype (Act 1, clues 1 to 3).
// Static page: needs HTTPS for the camera and WebXR. Tested target: Chrome on Android.
import * as THREE from 'three';

// ---------- Settings you may want to tune ----------
const LEAVE_LIMIT_MS = 2000;   // leaving the game longer than this marks it compromised
const RELOAD_LIMIT_MS = 10000; // page closed or reloaded for longer than this marks it compromised
const SAVE_KEY = 'clockroom-v1';

const LEVELS = {
  easy:   { name: 'Easy',   ages: '8 to 10', minutes: 50, hints: 3, cost: 0,  choicesAfter: 2 },
  medium: { name: 'Medium', ages: '11 to 14', minutes: 45, hints: 2, cost: 30, choicesAfter: 0 },
  hard:   { name: 'Hard',   ages: '15+',     minutes: 40, hints: 1, cost: 60, choicesAfter: 0 },
};

// All six riddles from the design doc (only A is used in this prototype).
const RIDDLES = {
  A: { title: 'The Scroll',
    easy:   { q: 'I have hands but I cannot clap. I go tick, tock all day. What am I?', a: ['clock', 'watch'], choices: ['clock', 'spoon', 'bell'], hints: ['What did Elias make?', 'Look at the pocket watch you found.', 'It ticks.'] },
    medium: { q: 'I have a face but never smile, and hands but never wave. I talk all day without a word. What am I?', a: ['clock', 'watch'], hints: ['What did Elias make?', 'Look at the pocket watch you found.'] },
    hard:   { q: 'I run all day without legs, hold no one in my hands, and keep count of everything except myself. What am I?', a: ['clock', 'watch', 'time'], hints: ['What did Elias make?'] } },
  B: { title: 'The Diary',
    easy:   { q: 'I have pages and a cover, and you read me at bedtime. What am I?', a: ['book', 'diary'], choices: ['book', 'pillow', 'sock'], hints: ['Look at what sits on a shelf.', 'Its leaves are made of paper.', 'You read it.'] },
    medium: { q: 'I have a spine but no bones, and leaves but no branches. What am I?', a: ['book', 'diary'], hints: ['Look at what sits on a shelf.', 'Its leaves are made of paper.'] },
    hard:   { q: 'Full of words, I never speak; I have a spine but cannot stand alone, and people judge me by my cover. What am I?', a: ['book', 'diary'], hints: ['Look at what sits on a shelf.'] } },
  C: { title: 'The Painting',
    easy:   { q: 'I hang on the wall and show you a picture made with paint. What am I?', a: ['painting', 'picture'], choices: ['painting', 'door', 'mirror'], hints: ['You are standing in front of it.', 'It has a frame.', 'An artist made it with a brush.'] },
    medium: { q: "Look at me and you see a world that isn't there. I'm framed, but I did nothing wrong. What am I?", a: ['painting', 'picture', 'portrait'], hints: ['You are standing in front of it.', 'It has a frame.'] },
    hard:   { q: 'Framed but innocent, hung but never punished, I hold one moment forever. What am I?', a: ['painting', 'picture', 'portrait'], hints: ['You are standing in front of it.'] } },
  D: { title: 'The Sum',
    easy:   { q: 'Elias had 5 gears. He found 4 more. How many gears does he have now?', a: ['9', 'nine'], choices: ['8', '9', '10'], hints: ['Count on from 5.', 'Use your fingers.', '5, 6, 7, 8, ...'] },
    medium: { q: 'Think of my number. Double it, then add 4, and you reach 22. What is my number?', a: ['9', 'nine'], hints: ['Take the 4 away from 22 first.', 'Then halve it.'] },
    hard:   { q: 'Multiply me by myself, take me away once, and 72 is left. What number am I?', a: ['9', 'nine'], hints: ['Try numbers near the square root of 72.'] } },
  E: { title: 'The Music Box',
    easy:   { q: 'Tick, tock, tick, tock, tick... What comes next?', a: ['tock'], choices: ['tick', 'tock', 'bong'], hints: ['Say it out loud.', 'They take turns.', 'Not tick.'] },
    medium: { q: '2, 4, 8, 16... What comes next?', a: ['32', 'thirtytwo'], hints: ['Each number is doubled.', '16 + 16.'] },
    hard:   { q: '1, 1, 2, 3, 5, 8... What comes next?', a: ['13', 'thirteen'], hints: ['Add the two numbers before it.'] } },
  F: { title: 'The Clockwork Lock',
    easy:   { q: 'I have lots of keys, but I cannot open a single door. What am I?', a: ['piano', 'keyboard'], choices: ['piano', 'chest', 'car'], hints: ['Its keys are black and white.', 'You play music on it.', 'It starts with P.'] },
    medium: { q: 'I am always coming, but I never arrive. What am I?', a: ['tomorrow'], hints: ['Think about time.', 'It is the day after today.'] },
    hard:   { q: 'The more of me there is, the less you can see. What am I?', a: ['darkness', 'dark'], hints: ['Turn off the lights.'] } },
};

// Prototype stages (clue numbers from the design doc).
const STAGES = {
  1: { title: 'The pocket watch', text: 'Something small glints somewhere on the floor. Tap "Look around in AR" and scan the floor slowly.',
       hints: ['Point the phone at the floor and look around slowly.', 'Something small and gold is near you.', 'Tap the gold watch.'] },
  2: { title: 'Where you sit', text: '"Rest a while, and read what I left where you sit." Find Elias\'s card and scan it.',
       hints: ['Where do people sit?', 'Check chairs and the sofa.', 'Look for the SEAT card and tap "Scan a card".'] },
  3: { title: 'The brass key', text: '"Look where the lamp shines." Find the card by the lamp and scan it.',
       hints: ['Where does light come from at night?', 'Look for a QR card by a lamp.', 'Scan the LIGHT card.'] },
  4: { title: 'End of the prototype', text: 'You have the brass key. In the full game a locked chest now appears on the floor.', hints: [] },
};
const LATER_CARDS = ['SHELF', 'WINDOW', 'PICTURE', 'TABLE', 'CORNER', 'DOOR'];

// ---------- Helpers ----------
const $ = (id) => document.getElementById(id);
const show = (el, on = true) => el.classList.toggle('hidden', !on);
const norm = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, '').trim().replace(/^(a|an|the) /, '').replace(/\s+/g, '');
const fmt = (sec) => { sec = Math.max(0, Math.round(sec)); return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'); };

let S = null;          // game state
let chosenLevel = 'medium';
let arSupported = false;
const params = new URLSearchParams(location.search);
const forcePractice = params.has('practice');

function fresh(team, level, practice) {
  return { team, level, practice, startedAt: Date.now(), lastSeen: Date.now(), stage: 1, penalty: 0,
           hintsUsed: {}, riddleHints: {}, wrong: {}, solved: {}, bag: [], lightScanned: false,
           compromised: false, reasons: [], warnings: 0, finished: null, finishedAt: 0 };
}
function save() { if (!S) return; S.lastSeen = Date.now(); try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {} }
function load() { try { return JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { return null; } }
const running = () => S && !S.finished;
const L = () => LEVELS[S.level];
const elapsed = () => ((S.finishedAt || Date.now()) - S.startedAt) / 1000 + S.penalty;
const remaining = () => L().minutes * 60 - elapsed();

// ---------- Modal ----------
let modalOk = null;
let riddleKey = null;
function modal({ title, html = '', ok = 'OK', onOk = null }) {
  riddleKey = null;
  $('mTitle').textContent = title;
  $('mBody').innerHTML = html;
  show($('mForm'), false); show($('mHint'), false);
  $('mOk').textContent = ok; show($('mOk'));
  modalOk = onOk;
  show($('modal'));
  $('mOk').focus();
}
function closeModal() { show($('modal'), false); const f = modalOk; modalOk = null; riddleKey = null; if (f) f(); }
const modalOpen = () => !$('modal').classList.contains('hidden');

// ---------- Anti-cheat: leaving the game ----------
let graceUntil = 0, hiddenAt = 0;
const grace = (ms) => { graceUntil = Math.max(graceUntil, Date.now() + ms); };
function compromise(reason) {
  if (!S || S.compromised) { if (S) S.reasons.push(reason); return; }
  S.compromised = true; S.reasons.push(reason); save(); renderUI();
  modal({ title: 'Game compromised', html: '<p>You left the game (' + reason + '). To stop players looking up answers, leaving the game screen is not allowed.</p><p>You can keep playing, but your result will be marked <b>compromised</b>.</p>' });
}
document.addEventListener('visibilitychange', () => {
  if (!running()) return;
  if (document.hidden) { if (!session) hiddenAt = Date.now(); save(); return; } // AR sessions can report hidden; Chrome ends AR if you leave the app
  if (!hiddenAt) return;
  const gone = Date.now() - hiddenAt, startedInGrace = hiddenAt < graceUntil;
  hiddenAt = 0;
  if (startedInGrace && gone < 4000) return; // camera or AR switching inside the game
  if (gone >= LEAVE_LIMIT_MS) compromise('away for ' + Math.round(gone / 1000) + ' s');
  else { S.warnings++; save(); }
});
window.addEventListener('pagehide', save);

// ---------- UI ----------
function renderLevels() {
  $('levels').innerHTML = Object.entries(LEVELS).map(([k, v]) =>
    `<button type="button" data-level="${k}" aria-pressed="${k === chosenLevel}">${v.name}, ages ${v.ages}<small>${v.minutes} minutes, ${v.hints} hint${v.hints > 1 ? 's' : ''} per clue${v.cost ? ', +' + v.cost + ' s each' : ', free'}${v.choicesAfter ? ', answer choices after 2 misses' : ''}</small></button>`).join('');
}
function renderUI() {
  if (!S) return;
  const st = STAGES[S.stage];
  $('objTitle').textContent = st.title;
  $('objText').textContent = st.text;
  $('levelTag').textContent = (S.team ? S.team + ' · ' : '') + L().name + (S.practice ? ' · practice' : '');
  for (const id of ['flag', 'flag3']) show($(id), S.compromised);
  $('bag').innerHTML = S.bag.length ? '' : '<em>Empty</em>';
  for (const item of S.bag) { const s = document.createElement('span'); s.textContent = item; $('bag').appendChild(s); }
  const canAR = S.stage === 1 || (S.stage === 3 && S.lightScanned);
  $('arBtn').disabled = !canAR || S.practice;
  $('arBtn').textContent = S.practice ? 'AR not available here' : (S.stage === 3 && S.lightScanned ? 'Place the key in AR' : 'Look around in AR');
  show($('practiceBtn'), S.practice && canAR);
  $('scanBtn').disabled = S.stage >= 4;
  $('hintBtn').disabled = S.stage >= 4;
  $('log').textContent = S.warnings ? 'Short exits noticed: ' + S.warnings : '';
}
function tick() {
  if (!S) return;
  const r = remaining();
  for (const id of ['timer', 'timer2', 'timer3']) { $(id).textContent = fmt(r); $(id).classList.toggle('low', r < 300); }
  if (running()) {
    save();
    if (r <= 0) finish('timeup');
  }
}
setInterval(tick, 1000);

function stageHint() {
  const st = STAGES[S.stage], used = S.hintsUsed[S.stage] || 0, max = Math.min(L().hints, st.hints.length);
  if (used >= max) return modal({ title: 'No hints left', html: '<p>You have used every hint for this clue at this level.</p>' });
  S.hintsUsed[S.stage] = used + 1; S.penalty += L().cost; save(); tick();
  const list = st.hints.slice(0, used + 1).map((h) => '<li>' + h + '</li>').join('');
  modal({ title: 'Hint ' + (used + 1) + ' of ' + max, html: '<ol>' + list + '</ol>' + (L().cost ? '<p class="small">+' + L().cost + ' seconds added.</p>' : '') });
}

// ---------- Riddles ----------
function openRiddle(key) {
  const R = RIDDLES[key], r = R[S.level];
  modal({ title: R.title });
  riddleKey = key;
  $('mBody').innerHTML = '<p>A note in Elias\'s handwriting:</p><blockquote></blockquote><div id="rHints"></div>';
  $('mBody').querySelector('blockquote').textContent = r.q;
  show($('mForm')); show($('mHint')); $('mOk').textContent = 'Close';
  $('mInput').value = ''; $('mFeedback').textContent = ''; $('mFeedback').className = 'feedback';
  renderRiddleExtras();
  $('mInput').focus();
}
function renderRiddleExtras() {
  const key = riddleKey, r = RIDDLES[key][S.level], used = S.riddleHints[key] || 0;
  $('rHints').innerHTML = r.hints.slice(0, used).map((h) => '<p><b>Hint:</b> ' + h + '</p>').join('');
  $('mHint').disabled = used >= Math.min(L().hints, r.hints.length);
  const showChoices = L().choicesAfter && (S.wrong[key] || 0) >= L().choicesAfter && r.choices;
  $('mChoices').innerHTML = showChoices ? r.choices.map((c) => `<button type="button" data-choice="${c}">${c}</button>`).join('') : '';
}
function answerRiddle(text) {
  const key = riddleKey, r = RIDDLES[key][S.level];
  if (!text.trim()) return;
  if (r.a.some((a) => norm(a) === norm(text))) {
    S.solved[key] = true; save();
    show($('modal'), false); riddleKey = null;
    onRiddleSolved(key);
  } else {
    S.wrong[key] = (S.wrong[key] || 0) + 1; save();
    $('mFeedback').textContent = 'Not quite. Try again.'; $('mFeedback').className = 'feedback bad';
    $('mInput').select();
    renderRiddleExtras();
  }
}
function onRiddleSolved(key) {
  if (key === 'A') {
    S.stage = 3; save(); renderUI();
    modal({ title: 'The scroll unrolls', html: '<p>Inside is a drawing of a brass key and the words:</p><blockquote>Look where the lamp shines.</blockquote>' });
  }
}

// ---------- Cards ----------
function handleCard(id) {
  if (id === 'SEAT') {
    if (S.stage < 2) return modal({ title: 'Not yet', html: '<p>A rolled-up scroll is tucked here, tied shut with wire. Find something else first.</p>' });
    if (S.stage === 2) return openRiddle('A');
    return modal({ title: 'The Scroll', html: '<p>The scroll is empty now. You already solved it.</p>' });
  }
  if (id === 'LIGHT') {
    if (S.stage < 3) return modal({ title: 'Not yet', html: '<p>Something glints by the lamp, but it is locked away.</p>' });
    if (S.stage === 3) {
      S.lightScanned = true; save(); renderUI();
      if (S.practice) return modal({ title: 'The brass key is here', html: '<p>Practice mode: tap "Practice: pretend I found it" to pick it up.</p>' });
      return modal({ title: 'The brass key is here', html: '<p>Point the phone at the surface next to this card, then tap the screen to reveal the key. Tap the key to pick it up.</p>', ok: 'Reveal the key', onOk: () => enterAR('place-key') });
    }
    return modal({ title: 'By the lamp', html: '<p>Nothing more here.</p>' });
  }
  if (LATER_CARDS.includes(id)) return modal({ title: 'A later clue', html: '<p>Something is hidden here, but it belongs to a later part of the game. This prototype covers Act 1 only.</p>' });
  modal({ title: 'Unknown card', html: '<p>That card is not one of Elias\'s.</p>' });
}

// ---------- QR scanner ----------
let stream = null, scanTimer = 0, detector = null, scanCanvas = null;
async function openScanner() {
  show($('game'), false); show($('scanner'));
  $('scanMsg').textContent = 'Point the camera at a card.';
  show($('practiceCards'), S.practice);
  grace(5000);
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    $('cam').srcObject = stream; await $('cam').play();
  } catch (e) {
    $('scanMsg').textContent = 'The camera could not start. Allow camera access for this site, then try again.';
    show($('practiceCards'));
    return;
  }
  if (!detector && 'BarcodeDetector' in window) { try { detector = new BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { detector = null; } }
  scanLoop();
}
async function scanLoop() {
  if (!stream) return;
  const v = $('cam');
  let text = null;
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
    if (text.startsWith('CLOCKROOM:')) { closeScanner(); handleCard(text.slice(10).trim().toUpperCase()); return; }
    $('scanMsg').textContent = 'That code is not one of Elias\'s cards.';
  }
  scanTimer = setTimeout(scanLoop, 200);
}
function closeScanner() {
  clearTimeout(scanTimer);
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  grace(3000);
  show($('scanner'), false); show($('game')); renderUI();
}

// ---------- AR (WebXR) ----------
let renderer, scene, camera, controller, reticle, session = null, refSpace, hitSource = null;
let arMode = null, arStart = 0, floorHits = [], watchObj = null, keyObj = null;
const raycaster = new THREE.Raycaster(), tmpM = new THREE.Matrix4();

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
  reticle = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.08, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xc79a3a }));
  reticle.matrixAutoUpdate = false; reticle.visible = false; scene.add(reticle);
  controller = renderer.xr.getController(0);
  controller.addEventListener('select', onSelect);
  scene.add(controller);
}
function hitbox(r) {
  return new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
}
function makeWatch() {
  const g = new THREE.Group(), gold = new THREE.MeshStandardMaterial({ color: 0xd4a83a, metalness: 0.9, roughness: 0.25, emissive: 0x3a2a05 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x222222 });
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 40), gold));
  const face = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.022, 40), new THREE.MeshStandardMaterial({ color: 0xfaf6ea })); g.add(face);
  const h1 = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.004, 0.045), dark); h1.position.set(0, 0.013, -0.018); g.add(h1);
  const h2 = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.004, 0.006), dark); h2.position.set(0.014, 0.013, 0); g.add(h2);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.005, 12, 24), gold); ring.rotation.x = Math.PI / 2; ring.position.set(0, 0, -0.088); g.add(ring);
  g.scale.setScalar(1.5);
  const hb = hitbox(0.12); g.add(hb); g.userData = { kind: 'watch', hb };
  return g;
}
function makeKey() {
  const g = new THREE.Group(), brass = new THREE.MeshStandardMaterial({ color: 0xc79a3a, metalness: 0.85, roughness: 0.3, emissive: 0x2a1c04 });
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.008, 12, 32), brass); bow.rotation.x = Math.PI / 2; bow.position.x = -0.07; g.add(bow);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.11, 16), brass); shaft.rotation.z = Math.PI / 2; shaft.position.x = 0.012; g.add(shaft);
  for (const [x, l] of [[0.05, 0.03], [0.035, 0.022]]) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, l), brass); t.position.set(x, 0, l / 2); g.add(t); }
  g.scale.setScalar(1.6);
  const hb = hitbox(0.1); g.add(hb); g.userData = { kind: 'key', hb };
  return g;
}
const arMsg = (t) => { $('arMsg').textContent = t; };

async function enterAR(mode) {
  if (S.practice || !arSupported) return;
  initThree();
  grace(8000);
  try {
    session = await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay'], domOverlay: { root: $('app') } });
  } catch (e) {
    session = null;
    return modal({ title: 'AR could not start', html: '<p>Check that Google Play Services for AR is installed and up to date, and that camera access is allowed.</p>' });
  }
  arMode = mode; arStart = performance.now(); floorHits = [];
  renderer.xr.setReferenceSpaceType('local');
  await renderer.xr.setSession(session);
  refSpace = renderer.xr.getReferenceSpace();
  const viewer = await session.requestReferenceSpace('viewer');
  hitSource = await session.requestHitTestSource({ space: viewer });
  session.addEventListener('end', onSessionEnd);
  document.body.classList.add('in-ar');
  renderer.domElement.style.display = 'block';
  show($('game'), false); show($('arHud'));
  arMsg(mode === 'hunt-watch' ? 'Point at the floor and move the phone slowly.' : 'Point at the surface next to the LIGHT card, then tap the screen.');
  renderer.setAnimationLoop(render);
}
let ending = false;
function endAR() { if (session && !ending) { ending = true; grace(5000); session.end().catch(() => {}); } }
function onSessionEnd() {
  renderer.setAnimationLoop(null);
  if (hitSource) { hitSource.cancel(); hitSource = null; }
  for (const o of [watchObj, keyObj]) if (o) scene.remove(o);
  watchObj = keyObj = null; reticle.visible = false; session = null; arMode = null; ending = false;
  renderer.domElement.style.display = 'none';
  document.body.classList.remove('in-ar');
  show($('arHud'), false);
  if (!$('scanner').classList.contains('hidden')) return;
  show($('game')); renderUI();
}
function render(t, frame) {
  if (!frame) return;
  const now = performance.now();
  const vp = frame.getViewerPose(refSpace);
  if (hitSource && vp) {
    const res = frame.getHitTestResults(hitSource);
    if (res.length) {
      const m = res[0].getPose(refSpace).transform.matrix;
      reticle.visible = !(arMode === 'hunt-watch' && watchObj); reticle.matrix.fromArray(m);
      const isFloor = m[5] > 0.85 && m[13] < vp.transform.position.y - 0.4;
      if (arMode === 'hunt-watch' && !watchObj && isFloor) floorHits.push(new THREE.Vector3(m[12], m[13], m[14]));
    } else reticle.visible = false;
    if (arMode === 'hunt-watch' && !watchObj) huntStep(now, vp);
  }
  for (const o of [watchObj, keyObj]) if (o) { o.rotation.y += 0.01; o.position.y = o.userData.baseY + 0.03 + Math.sin(now / 400) * 0.01; }
  renderer.render(scene, camera);
}
function huntStep(now, vp) {
  const secs = (now - arStart) / 1000;
  if (floorHits.length < 40 || secs < 5) {
    arMsg(secs > 15 && floorHits.length < 10 ? 'Still looking for the floor. Use good light and point at a patterned floor or rug.' : 'Scanning the floor... keep moving slowly.');
    return;
  }
  // Hide the watch somewhere the player looked earlier, away from where they look now.
  const here = reticle.position.setFromMatrixPosition(reticle.matrix).clone();
  const cam = new THREE.Vector3(vp.transform.position.x, vp.transform.position.y, vp.transform.position.z);
  let best = floorHits[0], bestD = -1;
  for (const p of floorHits) {
    const dCam = Math.hypot(p.x - cam.x, p.z - cam.z), d = p.distanceTo(here);
    if (dCam > 0.6 && dCam < 3 && d > bestD) { best = p; bestD = d; }
  }
  watchObj = makeWatch(); watchObj.position.copy(best); watchObj.userData.baseY = best.y; scene.add(watchObj);
  arMsg('Something glinted nearby. Look around the floor and tap it.');
}
function onSelect() {
  if (modalOpen() || !session) return;
  tmpM.identity().extractRotation(controller.matrixWorld);
  raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
  raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tmpM);
  const targets = [watchObj, keyObj].filter(Boolean).map((o) => o.userData.hb);
  const hit = raycaster.intersectObjects(targets, false)[0];
  if (hit) {
    const kind = hit.object.parent.userData.kind;
    if (kind === 'watch') return foundWatch();
    if (kind === 'key') return foundKey();
  }
  if (arMode === 'place-key' && !keyObj && reticle.visible) {
    const p = new THREE.Vector3().setFromMatrixPosition(reticle.matrix);
    keyObj = makeKey(); keyObj.position.copy(p); keyObj.userData.baseY = p.y; scene.add(keyObj);
    arMsg('There it is! Tap the key to pick it up.');
  }
}
function foundWatch() {
  if (watchObj && scene) { scene.remove(watchObj); watchObj = null; }
  S.stage = 2; S.bag.push('Pocket watch'); save(); renderUI();
  modal({ title: 'A pocket watch', html: '<p>It has stopped at five to midnight. Engraved inside the lid:</p><blockquote>Rest a while, and read what I left where you sit.</blockquote>', onOk: endAR });
}
function foundKey() {
  if (keyObj && scene) { scene.remove(keyObj); keyObj = null; }
  S.bag.push('Brass key'); S.stage = 4; save(); renderUI();
  modal({ title: 'You found the brass key', html: '<p>It is heavy and old, with tiny gears worked into the handle.</p>', onOk: () => { endAR(); finish('act1'); } });
}

// ---------- Finish ----------
function finish(how) {
  if (!S || S.finished) return;
  S.finished = how; S.finishedAt = Date.now(); save();
  endAR();
  const hints = Object.values(S.hintsUsed).reduce((a, b) => a + b, 0) + Object.values(S.riddleHints).reduce((a, b) => a + b, 0);
  const rows = [['Team', S.team || '-'], ['Level', L().name], ['Time used', fmt(elapsed())], ['Hints used', hints], ['Time added for hints', fmt(S.penalty)],
    ['Status', S.compromised ? 'COMPROMISED (' + S.reasons.join('; ') + ')' : 'Fair play'], ['Mode', S.practice ? 'Practice (no AR)' : 'AR']];
  const title = how === 'timeup' ? 'The clock struck midnight' : 'Act 1 complete';
  const intro = how === 'timeup' ? '<p>Time ran out. The workshop is sealed.</p>' : '<p>You found the watch, solved the scroll and took the brass key. That is the end of this prototype.</p>';
  modal({ title, html: intro + '<table class="results"></table>', ok: 'New game', onOk: () => { localStorage.removeItem(SAVE_KEY); location.reload(); } });
  const tb = document.querySelector('#mBody table');
  for (const [k, v] of rows) { const tr = tb.insertRow(); tr.insertCell().textContent = k; tr.insertCell().textContent = v; }
}

// ---------- Back button: never leave the game ----------
// Each time the phone's back button is pressed we step back inside the game
// (close a dialog, the scanner or AR) and put a guard entry back in the history.
let guarded = false;
const guard = () => { try { history.pushState({ clockroom: 1 }, ''); guarded = true; } catch (e) {} };
// Chrome skips history entries added without a tap, so re-arm the guard on the next tap too.
document.addEventListener('pointerdown', () => { if (S && !guarded) guard(); }, true);
window.addEventListener('popstate', () => {
  guarded = false;
  if (!S) return;
  grace(1500);
  if (modalOpen() && !riddleKey && !S.finished) closeModal();
  else if (modalOpen() && riddleKey) { show($('modal'), false); riddleKey = null; }
  else if (!$('scanner').classList.contains('hidden')) closeScanner();
  else if (session) endAR();
  guard();
});

// ---------- Start ----------
function startGame(resume) {
  if (!resume) S = fresh($('team').value.trim(), chosenLevel, forcePractice || !arSupported);
  show($('start'), false); show($('game')); renderUI(); tick();
  guard(); guard();
  if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
  if (!resume) modal({ title: 'The clock is ticking', html: '<p>You have ' + L().minutes + ' minutes. Stay in the game until you escape.</p>' + (S.practice ? '<p class="small">Practice mode: this device has no AR, so you can tap through the AR steps.</p>' : '') });
}

async function init() {
  renderLevels();
  if (navigator.xr) { try { arSupported = await navigator.xr.isSessionSupported('immersive-ar'); } catch (e) { arSupported = false; } }
  $('arSupport').textContent = arSupported ? 'AR is ready on this device.' :
    (window.isSecureContext ? 'AR is not available on this device or browser, so the game will run in practice mode. Use Chrome on an ARCore Android phone for AR.' : 'This page must be opened over HTTPS for the camera and AR to work.');
  const saved = load();
  if (saved && !saved.finished) {
    S = saved;
    const gap = Date.now() - (S.lastSeen || 0);
    show($('resumeBtn'));
    $('resumeBtn').onclick = () => { startGame(true); if (gap > RELOAD_LIMIT_MS) compromise('page closed for ' + Math.round(gap / 1000) + ' s'); };
  }
  $('practiceCards').innerHTML = ['SEAT', 'LIGHT', ...LATER_CARDS].map((c) => `<button type="button" data-card="${c}">${c}</button>`).join('');
}

// ---------- Events ----------
$('levels').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; chosenLevel = b.dataset.level; renderLevels(); });
$('startBtn').addEventListener('click', () => { localStorage.removeItem(SAVE_KEY); startGame(false); });
$('arBtn').addEventListener('click', () => enterAR(S.stage === 1 ? 'hunt-watch' : 'place-key'));
$('scanBtn').addEventListener('click', openScanner);
$('hintBtn').addEventListener('click', stageHint);
$('arHint').addEventListener('click', stageHint);
$('arExit').addEventListener('click', endAR);
$('scanClose').addEventListener('click', closeScanner);
$('practiceBtn').addEventListener('click', () => { if (S.stage === 1) foundWatch(); else if (S.stage === 3 && S.lightScanned) foundKey(); });
$('practiceCards').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; closeScanner(); handleCard(b.dataset.card); });
$('mOk').addEventListener('click', closeModal);
$('mHint').addEventListener('click', () => {
  const key = riddleKey, r = RIDDLES[key][S.level], used = S.riddleHints[key] || 0;
  if (used >= Math.min(L().hints, r.hints.length)) return;
  S.riddleHints[key] = used + 1; S.penalty += L().cost; save(); tick(); renderRiddleExtras();
});
$('mForm').addEventListener('submit', (e) => { e.preventDefault(); answerRiddle($('mInput').value); });
$('mChoices').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) answerRiddle(b.dataset.choice); });
// Taps on buttons and dialogs inside AR must not also count as taps in the 3D scene.
$('app').addEventListener('beforexrselect', (e) => { if (e.target.closest('button, input, .modal, .hud')) e.preventDefault(); });

init();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
