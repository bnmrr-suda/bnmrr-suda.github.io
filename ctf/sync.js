// Capture the Flag: sharing the game between phones.
// Each game lives in one folder: ctf1/<GAMECODE>/ with cfg (set by the host), ev/<id> (one entry per event, never changed)
// and pos/<playerId> (last known position). Firebase Realtime Database is used through its REST interface: an EventSource
// stream keeps this phone's copy up to date, and writes are plain HTTP PUTs. Writes that fail (no signal) wait in a queue
// that is kept on the phone and retried, so nothing is lost when a player walks through a dead spot.
// The "local" transport keeps everything on this one device (practice games, and tests in several tabs).
(function () {
  const QKEY = 'ctf-queue-';
  const getPath = (tree, parts) => parts.reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), tree);
  function setPath(tree, parts, value) {
    if (!parts.length) return value == null ? {} : value;
    let o = tree;
    for (let i = 0; i < parts.length - 1; i++) { if (!o[parts[i]] || typeof o[parts[i]] !== 'object') o[parts[i]] = {}; o = o[parts[i]]; }
    const k = parts[parts.length - 1];
    if (value == null) delete o[k]; else o[k] = value;
    return tree;
  }
  const split = (p) => String(p || '').split('/').filter(Boolean);

  class Sync {
    constructor(opts) {
      this.db = (opts.db || '').replace(/\/+$/, '');
      this.code = opts.code;
      this.local = !this.db || this.db === 'local';
      this.onChange = opts.onChange || (() => {});
      this.onStatus = opts.onStatus || (() => {});
      this.tree = {};
      this.status = 'connecting';
      this.loaded = false;
      this.queue = [];
      try { this.queue = JSON.parse(localStorage.getItem(QKEY + this.code) || '[]'); } catch (e) { this.queue = []; }
      for (const w of this.queue) this.tree = setPath(this.tree, split(w.path), w.value); // show our own unsent writes at once
      this._changed = null;
    }
    get base() { return 'ctf1/' + this.code; }
    setStatus(s) { if (this.status !== s) { this.status = s; this.onStatus(s); } }
    changed() { if (this._changed) return; this._changed = setTimeout(() => { this._changed = null; this.onChange(this.tree); }, 30); }

    open() {
      if (this.local) return this.openLocal();
      this.connectStream();
      this.retryTimer = setInterval(() => this.flush(), 4000);
      this._online = () => { this.flush(); if (this.status !== 'live') this.connectStream(); };
      window.addEventListener('online', this._online);
      return this;
    }
    connectStream() {
      if (this.es) { try { this.es.close(); } catch (e) {} }
      const es = new EventSource(this.db + '/' + this.base + '.json');
      this.es = es;
      const apply = (ev, patch) => {
        let msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
        if (!msg) return;
        const parts = split(msg.path);
        if (patch) { for (const k in msg.data) this.tree = setPath(this.tree, parts.concat(split(k)), msg.data[k]); }
        else this.tree = setPath(this.tree, parts, msg.data);
        for (const w of this.queue) this.tree = setPath(this.tree, split(w.path), w.value); // unsent writes still count here
        this.loaded = true; this.setStatus('live'); this.changed();
      };
      es.addEventListener('put', (ev) => apply(ev, false));
      es.addEventListener('patch', (ev) => apply(ev, true));
      es.addEventListener('keep-alive', () => this.setStatus('live'));
      es.addEventListener('cancel', () => this.setStatus('denied'));
      es.onerror = () => { this.setStatus(navigator.onLine === false ? 'offline' : 'reconnecting'); };
      es.onopen = () => this.flush();
    }
    close() {
      if (this.es) this.es.close();
      clearInterval(this.retryTimer);
      if (this._online) window.removeEventListener('online', this._online);
      if (this.bc) this.bc.close();
    }

    // ---- writes ----
    set(path, value) {
      const full = path;
      this.tree = setPath(this.tree, split(full), value); this.changed();
      if (this.local) return this.localSet(full, value);
      this.queue = this.queue.filter((w) => w.path !== full); // only the newest value of a path matters
      this.queue.push({ path: full, value });
      this.saveQueue(); this.flush();
    }
    saveQueue() { try { localStorage.setItem(QKEY + this.code, JSON.stringify(this.queue)); } catch (e) {} }
    async flush() {
      if (this.flushing || !this.queue.length) return;
      this.flushing = true;
      try {
        while (this.queue.length) {
          const w = this.queue[0];
          const r = await fetch(this.db + '/' + this.base + '/' + w.path + '.json', { method: 'PUT', body: JSON.stringify(w.value) });
          if (r.status === 401 || r.status === 403) { this.setStatus('denied'); break; }
          if (!r.ok) break;
          this.queue.shift(); this.saveQueue();
        }
      } catch (e) { /* no signal: try again later */ }
      this.flushing = false;
      this.onStatus(this.status);
    }
    pending() { return this.queue.length; }

    // ---- one-device transport ----
    openLocal() {
      const key = 'ctf-local-' + this.code;
      try { this.tree = JSON.parse(localStorage.getItem(key) || '{}'); } catch (e) { this.tree = {}; }
      this.localKey = key;
      if ('BroadcastChannel' in window) {
        this.bc = new BroadcastChannel(key);
        this.bc.onmessage = (m) => { this.tree = setPath(this.tree, split(m.data.path), m.data.value); this.changed(); };
      }
      this.loaded = true; this.setStatus('live');
      setTimeout(() => this.onChange(this.tree), 0);
      return this;
    }
    localSet(path, value) {
      let stored = {};
      try { stored = JSON.parse(localStorage.getItem(this.localKey) || '{}'); } catch (e) {}
      stored = setPath(stored, split(path), value);
      try { localStorage.setItem(this.localKey, JSON.stringify(stored)); } catch (e) {}
      if (this.bc) this.bc.postMessage({ path, value });
    }

    // ---- helpers for the game ----
    get cfg() { return Sync.merge(this.tree.cfg, this.tree.joined); }
    events() { const ev = this.tree.ev || {}; return Object.keys(ev).map((k) => Object.assign({ id: k }, ev[k])); }
    positions() { return this.tree.pos || {}; }
  }

  // Players who signed themselves up (joined/<id>) are added to the host's player list.
  Sync.merge = (c, joined) => {
    if (!c) return null;
    const base = Array.isArray(c.players) ? c.players : Object.values(c.players || {});
    const extra = Object.values(joined || {}).filter((p) => p && p.id && p.name && !base.some((x) => x.id === p.id) && (c.teams || []).some((t) => t.id === p.team)).sort((a, b) => (a.t || 0) - (b.t || 0));
    return Object.assign({}, c, { players: base.concat(extra) });
  };
  // One-shot read (used to check a game code exists before joining).
  Sync.fetchCfg = async (db, code) => {
    if (!db || db === 'local') { try { const t = JSON.parse(localStorage.getItem('ctf-local-' + code) || '{}'); return Sync.merge(t.cfg, t.joined); } catch (e) { return null; } }
    const base = db.replace(/\/+$/, '') + '/ctf1/' + code;
    const [r, j] = await Promise.all([fetch(base + '/cfg.json'), fetch(base + '/joined.json')]);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return Sync.merge(await r.json(), j.ok ? await j.json() : null);
  };
  window.CTFSync = Sync;
})();
