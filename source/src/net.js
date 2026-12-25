/* ============================================================
   5. NET — the multiplayer rules, with no DOM and no WebRTC in them (netlink.js carries the bytes).
   The host's device runs the one real game. Each guest gets only its own viewFor() picture of it,
   and sends back nothing but its own inputs.
     reliable, ordered (JSON):   hello / welcome / room / start / ev / results / ... (lobby and events)
     fast, may be lost (binary): snapshots host -> guest, inputs guest -> host
   Everything that arrives is checked before it is used; nothing received is ever run or put in the page as markup.
   ============================================================ */
const BUILD = '__BUILD__';   // build.js stamps a hash of the source here; two devices must match
CONFIG.build = BUILD;
const NET_KINDS = ['plain'].concat(Object.keys(POWERS)), NET_CARDS = Object.keys(CARDS);
const NAME_JUNK = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/g;
const netName = s => normName((typeof s === 'string' ? s : '').slice(0, 64).replace(NAME_JUNK, ' '));
const isInt = (v, a, b) => typeof v === 'number' && Math.floor(v) === v && v >= a && v <= b;
const seqNewer = (a, b) => { const d = (a - b) & 0xffff; return d !== 0 && d < 0x8000; };   // 16-bit counters that wrap
function roomCode() { let s = ''; for (let i = 0; i < CONFIG.codeLen; i++) s += CONFIG.codeChars[(Math.random() * CONFIG.codeChars.length) | 0]; return s; }
function cleanCode(s) { let o = ''; for (const ch of String(s == null ? '' : s).toUpperCase()) if (CONFIG.codeChars.indexOf(ch) >= 0 && o.length < CONFIG.codeLen) o += ch; return o; }

/* ---------------- binary packing ---------------- */
const NB = { dv: new DataView(new ArrayBuffer(8192)), o: 0 };
const w8 = v => { NB.dv.setUint8(NB.o++, v); }, w16 = v => { NB.dv.setUint16(NB.o, v); NB.o += 2; }, wi16 = v => { NB.dv.setInt16(NB.o, v); NB.o += 2; };
const q8 = (v, max) => Math.round(clamp((+v || 0) / max, 0, 1) * 255), qp = v => Math.round(clamp((+v || 0) * 64, -32767, 32767));

/* One player's picture of the game, about 0.4-0.9 kB. Only the viewer's own hand is ever written. */
function encodeSnap(V, m) {
  const C = CONFIG, d = NB.dv; NB.o = 0;
  w8(2); w16(m.seq & 0xffff); d.setUint32(NB.o, m.ms >>> 0); NB.o += 4; w16(m.ack & 0xffff); w16(m.evk & 0xffff); d.setFloat32(NB.o, V.t); NB.o += 4;
  w8(V.n | (V.phase === 'over' ? 16 : 0)); w8(V.winner + 1); w8(V.viewer + 1); w16(Math.round(V.poolR * 64));
  for (const p of V.players) {
    wi16(qp(p.noz.x)); wi16(qp(p.noz.y));
    w8((p.noz.on ? 1 : 0) | (p.noz.docked ? 2 : 0) | (p.wantSuck ? 4 : 0) | (p.locked ? 8 : 0) | (p.shield ? 16 : 0));
    w8(p.target < 0 ? 255 : p.target); w8(p.fullTarget < 0 ? 255 : p.fullTarget);
    w8(q8(p.puff, 2)); w8(q8(p.suckF, 4)); w8(q8(p.pull, 1)); w8(p.aim < 0 ? 255 : p.aim); w8(q8(p.shieldAim, Math.PI));
    w8(q8(p.meter, 1)); w8(q8(p.mirror, 10)); w8(q8(p.superT, 51)); w8(p.superKind ? NET_KINDS.indexOf(p.superKind) + 1 : 0); w8(q8(p.cool, 2.55)); w8(p.stars);
    w8(p.credit); w8(p.draws); w8(p.cardCount); w8(p.loaded ? NET_CARDS.indexOf(p.loaded) + 1 : 0);
    for (let c = 0; c < C.colors; c++) w8(p.tubes[c].length | (p.inc[c] << 4));
    w8(p.inAmmo | (p.ammo.length << 4)); for (const id of p.ammo) w8(id);
  }
  const hand = V.viewer >= 0 ? V.players[V.viewer].cards : []; w8(hand.length); for (const c of hand) w8(NET_CARDS.indexOf(c));
  w8(V.balls.length);
  for (const b of V.balls) {
    const pulled = b.state === POOL && (b.strain > 0 || b.nPull > 0 || !!b.prog);
    w8(b.state | (b.color << 3) | (NET_KINDS.indexOf(b.kind) << 5));
    w8((b.to + 1) | (Math.round(clamp(b.shell, 0, 1) * 7) << 2) | (Math.round(clamp(b.bump, 0, 1) * 3) << 5) | (pulled ? 128 : 0));
    if (b.state === POOL) {
      wi16(qp(b.x)); wi16(qp(b.y));
      if (pulled) { w8(q8(b.strain, 1)); w8((b.puller < 0 ? 15 : b.puller) | (Math.min(b.nPull, 15) << 4)); let mask = 0; if (b.prog) for (const k in b.prog) mask |= 1 << k; w8(mask); for (let k = 0; k < 8; k++) if (mask & (1 << k)) w8(q8(b.prog[k], 1)); }
    } else if (b.state === HOSE) { w8(b.owner | (b.air ? 128 : 0)); w8(q8(b.t, 1)); wi16(qp(b.px)); wi16(qp(b.py)); w8(b.src + 1); }
    else if (b.state === RET) { w8(q8(b.t, 1)); wi16(qp(b.lx)); wi16(qp(b.ly)); w8((b.src + 1) | ((b.src2 + 1) << 4)); w8(q8(b.srcU, 1)); }
  }
  const ns = Math.min(V.shots.length, 40); w8(ns);
  for (let i = 0; i < ns; i++) { const s = V.shots[i];
    w16(s.id & 0xffff); w8(s.from | (s.to << 4)); w8(s.ball < 0 ? 255 : s.ball);
    w8((s.kind === 'card' ? 7 : NET_KINDS.indexOf(s.kind)) | (s.refl ? 16 : 0) | (s.piece ? 32 : 0) | (s.split ? 64 : 0));
    w8(s.card ? NET_CARDS.indexOf(s.card) + 1 : 0); w8((s.color + 1) | ((s.toColor + 1) << 4)); w16(Math.round(clamp(s.t, 0, 1) * 65535)); w8((s.o1 + 1) | ((s.o2 + 1) << 4)); w8(q8(s.oU, 1));
  }
  return NB.dv.buffer.slice(0, NB.o);
}
function patchSnap(buf, ack, evk) { const d = new DataView(buf); d.setUint16(7, ack & 0xffff); d.setUint16(9, evk & 0xffff); return buf; }

/* Reads a snapshot back into the shape viewFor() gives. Returns null for anything malformed. */
function decodeSnap(buf) {
  try {
    if (!(buf instanceof ArrayBuffer) || buf.byteLength < 20 || buf.byteLength > 8192) return null;
    const C = CONFIG, d = new DataView(buf); let o = 0;
    const r8 = () => d.getUint8(o++), r16 = () => { const v = d.getUint16(o); o += 2; return v; }, ri16 = () => { const v = d.getInt16(o); o += 2; return v / 64; };
    if (r8() !== 2) return null;
    const V = { seq: r16(), ms: d.getUint32(o), ack: 0, evk: 0, t: 0, n: 0, phase: 'play', winner: -1, viewer: -1, poolR: 0, players: [], balls: [], shots: [], events: [] }; o += 4;
    V.ack = r16(); V.evk = r16(); V.t = d.getFloat32(o); o += 4; if (!(V.t >= 0)) return null;
    const nb0 = r8(), n = nb0 & 15; V.n = n; V.phase = nb0 & 16 ? 'over' : 'play'; V.winner = r8() - 1; V.viewer = r8() - 1; V.poolR = r16() / 64;
    if (n < C.minPlayers || n > C.maxPlayers || V.winner >= n || V.viewer >= n || !(V.poolR > 10)) return null;
    const idx = v => (v === 255 ? -1 : v);
    for (let i = 0; i < n; i++) {
      const p = { id: i, name: '', ctrl: 'human', noz: { x: ri16(), y: ri16(), on: false, docked: false, spd: 0 }, cards: [] }, f = r8();
      p.noz.on = !!(f & 1); p.noz.docked = !!(f & 2); p.wantSuck = !!(f & 4); p.locked = !!(f & 8); p.shield = !!(f & 16);
      p.target = idx(r8()); p.fullTarget = idx(r8()); p.puff = r8() / 255 * 2; p.suckF = r8() / 255 * 4; p.pull = r8() / 255; p.aim = idx(r8()); p.shieldAim = r8() / 255 * Math.PI;
      p.meter = r8() / 255; p.mirror = r8() / 255 * 10; p.superT = r8() / 255 * 51; const sk = r8(); p.superKind = sk ? NET_KINDS[sk - 1] : null; p.cool = r8() / 255 * 2.55; p.stars = r8(); if (p.stars > C.tubesToWin) return null;
      p.credit = r8(); p.draws = r8(); p.cardCount = r8(); const ld = r8(); p.loaded = ld ? NET_CARDS[ld - 1] : null;
      if (p.aim >= n || (sk && (!p.superKind || sk === 1)) || (ld && !p.loaded) || p.cardCount > C.maxHand + 1) return null;
      p.tubes = []; p.inc = [];
      for (let c = 0; c < C.colors; c++) { const v = r8(), len = v & 15; if (len > C.tubeCap) return null; p.tubes.push(new Array(len).fill(0)); p.inc.push(v >> 4); }
      const a = r8(); p.inAmmo = a & 15; p.ammo = []; if ((a >> 4) > C.ammoCap) return null; for (let k = 0; k < (a >> 4); k++) p.ammo.push(r8());
      V.players.push(p);
    }
    const nh = r8(); if (nh > C.maxHand + 1 || (nh && V.viewer < 0)) return null;
    for (let k = 0; k < nh; k++) { const c = NET_CARDS[r8()]; if (!c) return null; V.players[V.viewer].cards.push(c); }
    const nb = r8(); if (nb < 1 || nb > 250) return null;
    for (let i = 0; i < nb; i++) {
      const a = r8(), f = r8(), b = { id: i, state: a & 7, color: (a >> 3) & 3, kind: NET_KINDS[a >> 5], to: (f & 3) - 1, shell: ((f >> 2) & 7) / 7, bump: ((f >> 5) & 3) / 3,
        x: 0, y: 0, strain: 0, puller: -1, nPull: 0, prog: null, owner: -1, t: 0, px: 0, py: 0, lx: 0, ly: 0, air: false, src: -1, src2: -1, srcU: 0 };
      if (b.state > RET || b.color >= C.colors || !b.kind || b.to >= C.colors) return null;
      if (b.state === POOL) {
        b.x = ri16(); b.y = ri16();
        if (f & 128) { b.strain = r8() / 255; const v = r8(); b.puller = (v & 15) === 15 ? -1 : v & 15; b.nPull = v >> 4; const mask = r8(); if (b.puller >= n || mask >> n) return null; if (mask) { b.prog = {}; for (let k = 0; k < 8; k++) if (mask & (1 << k)) b.prog[k] = r8() / 255; } }
      } else if (b.state === HOSE) { const v = r8(); b.owner = v & 15; b.air = !!(v & 128); b.t = r8() / 255; b.px = ri16(); b.py = ri16(); b.src = r8() - 1; if (b.owner >= n || b.src >= n) return null; }
      else if (b.state === RET) { b.t = r8() / 255; b.lx = ri16(); b.ly = ri16(); const v = r8(); b.src = (v & 15) - 1; b.src2 = (v >> 4) - 1; b.srcU = r8() / 255; if (b.src >= n || b.src2 >= n) return null; }
      V.balls.push(b);
    }
    for (const p of V.players) { if (p.target >= nb || p.fullTarget >= nb) return null; for (const id of p.ammo) if (id >= nb) return null; }
    const ns = r8(); if (ns > 40) return null;
    for (let i = 0; i < ns; i++) {
      const s = { id: r16(), from: 0, to: 0, ball: -1, kind: 'knock', card: null, color: -1, toColor: -1, t: 0, dur: 1, refl: false, piece: false, split: 0, o1: -1, o2: -1, oU: 0 };
      let v = r8(); s.from = v & 15; s.to = v >> 4; s.ball = idx(r8()); v = r8(); s.kind = (v & 15) === 7 ? 'card' : NET_KINDS[v & 15]; s.refl = !!(v & 16); s.piece = !!(v & 32); s.split = v & 64 ? 1 : 0;
      v = r8(); s.card = v ? NET_CARDS[v - 1] : null; v = r8(); s.color = (v & 15) - 1; s.toColor = (v >> 4) - 1; s.t = r16() / 65535; v = r8(); s.o1 = (v & 15) - 1; s.o2 = (v >> 4) - 1; s.oU = r8() / 255;
      if (s.from >= n || s.to >= n || s.ball >= nb || !s.kind || (s.kind === 'card') !== !!s.card || s.color >= C.colors || s.toColor >= C.colors || s.o1 >= n || s.o2 >= n || (s.color < 0 && !s.card)) return null;
      V.shots.push(s);
    }
    return o === buf.byteLength ? V : null;
  } catch (e) { return null; }
}

/* A guest's controls: 12-21 bytes. acts = up to 3 recent one-off presses [{ s: counter, a: 1 card | 2 draw | 3 unload | 4 abort, v }],
   repeated in every packet for a moment so a lost packet cannot lose a press. */
function encodeInput(seq, inp, acts) {
  NB.o = 0; w8(1); w16(seq & 0xffff);
  w8((inp.nz ? 1 : 0) | (inp.suck ? 2 : 0) | (inp.shield ? 4 : 0)); wi16(inp.nz ? qp(inp.nz.x) : 0); wi16(inp.nz ? qp(inp.nz.y) : 0);
  w8(q8(inp.shieldAim, Math.PI)); w8(q8(inp.pull, 1)); w8(inp.aim >= 0 && inp.aim < 15 ? inp.aim : 255);
  const n = Math.min(3, acts ? acts.length : 0); w8(n); for (let i = 0; i < n; i++) { w8(acts[i].s & 255); w8(acts[i].a); w8(acts[i].v & 255); }
  return NB.dv.buffer.slice(0, NB.o);
}
function decodeInput(buf) {
  try {
    if (!(buf instanceof ArrayBuffer) || buf.byteLength < 12 || buf.byteLength > 21) return null;
    const d = new DataView(buf); if (d.getUint8(0) !== 1) return null;
    const f = d.getUint8(3), na = d.getUint8(11); if (f > 7 || na > 3 || buf.byteLength !== 12 + na * 3) return null;
    const I = { seq: d.getUint16(1), nz: f & 1 ? { x: d.getInt16(4) / 64, y: d.getInt16(6) / 64 } : null, suck: !!(f & 2), shield: !!(f & 4),
      shieldAim: d.getUint8(8) / 255 * Math.PI, pull: d.getUint8(9) / 255, aim: d.getUint8(10), acts: [] };
    if (I.aim === 255) I.aim = -1; else if (I.aim >= CONFIG.maxPlayers) return null;
    for (let i = 0; i < na; i++) { const a = { s: d.getUint8(12 + i * 3), a: d.getUint8(13 + i * 3), v: d.getUint8(14 + i * 3) }; if (a.a < 1 || a.a > 4 || (a.a === 1 && a.v >= CONFIG.maxHand)) return null; I.acts.push(a); }
    return I;
  } catch (e) { return null; }
}

/* ---------------- events: what a guest will accept ---------------- */
/* field kinds: P player, p player or -1, B ball, C colour, c colour or -1, K ball kind, Q power, k ball kind or 'card',
   D card or null, E card (required), b yes/no, n 0..99, i -1..99, u 0..1, A list of players, W short word */
const EV_SPEC = {
  pop: { player: 'P', ball: 'B', color: 'C', kind: 'K', contested: 'b', snap: 'b', chain: 'n' }, deal: { player: 'P', n: 'n' }, lost: { player: 'P', ball: 'B' }, lock: { player: 'P', ball: 'B' },
  full: { player: 'P', color: 'C', ammo: 'b' }, retract: { player: 'P' }, deposit: { player: 'P', color: 'C', ammo: 'b', kind: 'K', count: 'n' },
  land: { ball: 'B', color: 'C' }, dry: { player: 'P', why: 'W' }, fire: { from: 'P', to: 'P', kind: 'k', card: 'D', color: 'c', toColor: 'c', shot: 'N' },
  split: { from: 'P', to: 'P', u: 'u', color: 'C', targets: 'A' }, hit: { target: 'P', from: 'P', kind: 'k', card: 'D', color: 'c', toColor: 'c', dud: 'b', piece: 'b', refl: 'b', n: 'n', gain: 'n' },
  block: { player: 'P', from: 'P', card: 'D', kind: 'k', color: 'c', piece: 'b' }, mirror: { player: 'P', from: 'P', shot: 'N' },
  mirrorReady: { player: 'P' }, mirrorEnd: { player: 'P' }, superEnd: { player: 'P' }, drawReady: { player: 'P' }, unload: { player: 'P' },
  arm: { ball: 'B', kind: 'Q', color: 'C', to: 'c', player: 'p' }, disarm: { ball: 'B' }, load: { player: 'P', card: 'E' },
  draw: { player: 'P', card: 'D', bad: 'b', global: 'b' }, card: { player: 'P', card: 'E', global: 'b' }, surge: { player: 'P', color: 'C' },
  shuffle: { player: 'P', global: 'b', n: 'n' }, supercharge: { player: 'P', global: 'b', kind: 'Q' }, wipeout: { player: 'P', global: 'b' },
  backfire: { target: 'P', color: 'C', n: 'n' }, abduct: { target: 'P', to: 'P', color: 'C', n: 'n', steal: 'b' }, recolor: { target: 'P', from: 'C', color: 'C', count: 'i' },
  quake: {}, win: { player: 'P' }, cash: { player: 'P', color: 'C', count: 'n' },
};
function cleanEvent(e, n, nb) {
  if (!e || typeof e !== 'object' || typeof e.type !== 'string' || !Object.prototype.hasOwnProperty.call(EV_SPEC, e.type)) return null;
  const spec = EV_SPEC[e.type], o = { type: e.type }, C = CONFIG;
  for (const k in spec) {
    const v = e[k]; let ok;
    switch (spec[k]) {
      case 'P': ok = isInt(v, 0, n - 1); break; case 'p': ok = isInt(v, -1, n - 1); break; case 'B': ok = isInt(v, 0, nb - 1); break;
      case 'C': ok = isInt(v, 0, C.colors - 1); break; case 'c': ok = isInt(v, -1, C.colors - 1); break;
      case 'K': ok = NET_KINDS.indexOf(v) >= 0; break; case 'Q': ok = NET_KINDS.indexOf(v) >= 1; break; case 'k': ok = v === 'card' || NET_KINDS.indexOf(v) >= 0; break;
      case 'D': if (v === undefined || v === null) { o[k] = null; continue; } ok = NET_CARDS.indexOf(v) >= 0; break; case 'E': ok = NET_CARDS.indexOf(v) >= 0; break;
      case 'b': o[k] = v === true; continue; case 'n': ok = isInt(v, 0, 99); if (!ok && v === undefined) { o[k] = 0; continue; } break;
      case 'i': ok = isInt(v, -1, 99); break; case 'N': o[k] = isInt(v, 0, 1e9) ? v : 0; continue; case 'u': ok = typeof v === 'number' && v >= 0 && v <= 1; break;
      case 'A': ok = Array.isArray(v) && v.length <= 8 && v.every(x => isInt(x, 0, n - 1)); if (ok) { o[k] = v.slice(); continue; } break;
      case 'W': ok = v === 'empty' || v === 'cool' || v === 'aim'; break;
    }
    if (!ok) return null; o[k] = v;
  }
  if ((e.type === 'hit' || e.type === 'fire') && o.color < 0 && !o.card) return null;
  if ((e.type === 'hit' || e.type === 'fire' || e.type === 'block') && (o.kind === 'card') !== !!o.card) return null;
  return o;
}

/* ============================================================
   HOST — owns the room. A "link" is anything with send(obj), fast(arrayBuffer), close() and a free field h.
   opt: { selfId, changed(), later(fn, ms) }
   ============================================================ */
function netHost(R, opt) {
  const C = CONFIG, people = {}, links = new Set();
  const H = { people, links, seq: 0, lastSnap: 0, res: null, stats: { snaps: 0, snapBytes: 0, maxSnap: 0, evMsgs: 0, bad: 0, limited: 0 } };
  const later = opt.later || ((f, ms) => setTimeout(f, ms));
  R.away = [];
  const newInp = () => ({ seq: -1, at: -1e9, nz: null, suck: false, shield: false, shieldAim: Math.PI / 2, pull: 0, aim: -1, actSeq: -1, card: -1, draw: false, unload: false, abort: false, live: false });
  const tx = (link, m) => { try { link.send(m); } catch (e) { } };
  const seatOf = id => { const s = R.session; if (!s || R.phase !== 'round') return -1; const k = s.seatIds.indexOf(id); return k >= 0 && !s.brains[k] ? k : -1; };
  const pub = s => ({ id: s.id, name: s.name, type: s.type, level: s.level || '' });
  function roomMsg(id, extra) {
    const m = { t: 'room', phase: R.phase, round: R.round, max: R.max, seats: R.seats.map(pub), queue: R.queue.map(pub), watchers: R.watchers.map(pub), you: id, host: opt.selfId,
      cd: R.phase === 'results' ? Math.max(0, Math.ceil(R.countdown)) : 0, again: [], gave: [] };
    for (const k in R.choices) (R.choices[k] === 'again' ? m.again : m.gave).push(+k);
    return extra ? Object.assign(m, extra) : m;
  }
  function startMsg(id) { const S = R.session.state; return { t: 'start', round: R.round, n: S.n, me: seatOf(id), names: S.players.map(p => p.name), ctrl: S.players.map(p => p.ctrl), feel: C.rules || C.feel }; }
  function syncNames() { const s = R.session; if (!s || R.phase !== 'round') return; s.state.players.forEach((p, k) => { const seat = R.seats.find(q => q.id === s.seatIds[k]); if (seat) p.name = seat.name; }); }
  /* Tell every device how the room stands now (and, mid-round, who sits where). */
  function sync(extra) {
    syncNames();
    for (const id in people) { const P = people[id]; if (!P.link) continue; tx(P.link, roomMsg(P.id, extra)); if (R.phase === 'round' && R.session) tx(P.link, startMsg(P.id)); }
    if (opt.changed) opt.changed();
  }
  function bad(link, n) { // strikes fade (20 a second), so only a steady stream of junk gets a connection closed
    const h = link.h, t = Math.max(h.rb.t, h.fb.t); h.bad = Math.max(0, h.bad - (t - h.badT) * 0.02); h.badT = t;
    H.stats.bad++; link.h.bad += n || 25; if (link.h.bad > 600) { closed(link, link.h.at); try { link.close(); } catch (e) { } } }
  function allow(link, now, fast) { // token buckets: about 30 lobby messages or 200 input packets a second
    const b = fast ? link.h.fb : link.h.rb, rate = fast ? 200 : 30, cap = fast ? 300 : 60;
    b.n = Math.min(cap, b.n + (now - b.t) * rate / 1000); b.t = now;
    if (b.n < 1) { H.stats.limited++; bad(link, 1); return false; } b.n--; return true;
  }
  function accept(link, now) {
    link.h = { at: now, id: 0, bad: 0, badT: now, rb: { n: 60, t: now }, fb: { n: 300, t: now } }; links.add(link);
    if (links.size > C.netMaxPeople + 4) { tx(link, { t: 'no', why: 'full' }); links.delete(link); later(() => { try { link.close(); } catch (e) { } }, 400); }
  }
  /* mid-round, a bot takes over the seat; the person is remembered so they can have it back this round */
  function goAway(id) {
    const i = R.seats.findIndex(s => s.id === id && s.type === 'human'); if (i < 0 || R.phase !== 'round') return false;
    const person = R.seats[i], bot = botTakesSeat(R, i); R.away.push({ person, botId: bot.id, round: R.round }); return true;
  }
  function comeBack(P) {
    const ai = R.away.findIndex(a => a.person.id === P.id); if (ai < 0) return false;
    const a = R.away.splice(ai, 1)[0]; let back = false;
    if (R.phase === 'round' && a.round === R.round && R.session) {
      const i = R.seats.findIndex(s => s.id === a.botId), k = R.session.seatIds.indexOf(a.botId);
      if (i >= 0 && k >= 0) { const n = claimName(R, a.person.name, a.person.id); if (n !== null) a.person.name = n; else a.person.name = claimName(R, '', a.person.id);
        R.seats[i] = a.person; R.session.seatIds[k] = a.person.id; seatToHuman(R.session, k, a.person.name); back = true; }
    }
    if (!back) { const n = claimName(R, a.person.name, a.person.id); a.person.name = n === null ? claimName(R, '', a.person.id) : n; placePerson(R, a.person); }
    P.inp = newInp(); P.auto = false; return true;
  }
  function touch(P, now) { P.lastRx = now;
    if (P.limbo) { const s = P.limbo; P.limbo = null; P.auto = false; const n = claimName(R, s.name, s.id); s.name = n === null ? claimName(R, '', s.id) : n; R.watchers.push(s); sync(); }   // fell silent during a round that has since ended: back as a watcher
    else if (P.auto) { P.auto = false; if (comeBack(P)) sync(); } }
  function hello(link, m, now) {
    if (link.h.id) return;
    if (m.v !== C.build) { tx(link, { t: 'no', why: 'version' }); later(() => { try { link.close(); } catch (e) { } }, 600); return; }
    if (typeof m.token !== 'string' || !/^[A-Za-z0-9]{12,32}$/.test(m.token)) return bad(link, 200);
    let P = null; for (const id in people) if (people[id].token === m.token) P = people[id];
    if (P) { // the same person coming back (refresh, lost connection, locked phone)
      if (P.link && P.link !== link) { const old = P.link; tx(old, { t: 'end', why: 'moved' }); links.delete(old); later(() => { try { old.close(); } catch (e) { } }, 400); }
      P.link = link; P.graceAt = 0; P.gone = false; P.hidden = false; P.lastRx = now; P.inp = newInp(); P.evq = []; P.evk = 0; P.limbo = null; link.h.id = P.id;
      if (!comeBack(P) && !personState(R, P.id)) { delete people[P.id]; link.h.id = 0; P = null; }   // their place is long gone: treat as a new arrival
    }
    if (!P) {
      let cnt = 0; for (const id in people) cnt++;
      if (cnt >= C.netMaxPeople) { tx(link, { t: 'no', why: 'full' }); return; }
      const r = m.want === 'watch' ? joinWatcher(R, netName(m.name)) : joinHuman(R, netName(m.name));
      if (!r.ok) { tx(link, { t: 'no', why: 'name' }); return; }   // the link stays open: they can try another name
      P = people[r.seat.id] = { id: r.seat.id, token: m.token, link, lastRx: now, graceAt: 0, gone: false, hidden: false, auto: false, inp: newInp(), evq: [], evk: 0 };
      link.h.id = P.id;
    }
    const s = R.seats.find(q => q.id === P.id) || R.queue.find(q => q.id === P.id) || R.watchers.find(q => q.id === P.id);
    tx(link, { t: 'welcome', id: P.id, v: C.build, name: s ? s.name : '' });
    if (R.phase === 'results' && H.res) tx(link, H.res);
    sync();
  }
  function act(P, a) { const st = P && personState(R, P.id);
    if (a === 'line') { if (st === 'watching') joinLine(R, P.id); else return; }
    else if (a === 'watch') {
      if (st === 'waiting') leaveLine(R, P.id);
      else if (st === 'playing') { if (R.phase === 'round') giveUpSeat(R, P.id); else if (R.phase === 'results') choose(R, P.id, 'giveup'); else { const i = R.seats.findIndex(q => q.id === P.id); R.watchers.push(R.seats.splice(i, 1)[0]); } }
      else return;
    } else return;
    sync();
  }
  /* a message on the reliable channel */
  function recv(link, m, now) {
    if (!links.has(link)) return;
    if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.t !== 'string' || m.t.length > 12) return bad(link);
    if (!allow(link, now, false)) return;
    const P = link.h.id ? people[link.h.id] : null; if (P) touch(P, now);
    switch (m.t) {
      case 'hello': return hello(link, m, now);
      case 'ping': if (isInt(m.n, 0, 1e9)) tx(link, { t: 'pong', n: m.n }); return;
      case 'f': if (P && typeof m.d === 'string' && m.d.length <= 32) { const b = b64dec(m.d); if (b) fastIn(P, link, b, now); else bad(link); } else bad(link); return;
    }
    if (!P) return bad(link);
    switch (m.t) {
      case 'name': { if (R.phase === 'round' && personState(R, P.id) === 'playing') { tx(link, { t: 'named', ok: false, why: 'round' }); return; }
        if (typeof m.name !== 'string') return bad(link);
        const r = setName(R, P.id, netName(m.name)); tx(link, { t: 'named', ok: !!r.ok, name: typeof r.name === 'string' ? r.name : '' }); if (r.ok) sync(); return; }
      case 'seat': if (m.a === 'line' || m.a === 'watch') act(P, m.a); else bad(link); return;
      case 'choice': if ((m.c === 'again' || m.c === 'giveup') && choose(R, P.id, m.c)) { sync(); if (opt.chose) opt.chose(); } return;
      case 'away': P.hidden = true; if (goAway(P.id)) sync(); return;
      case 'back': P.hidden = false; if (comeBack(P)) sync(); return;
      case 'bye': leave(P); return;
      default: bad(link);
    }
  }
  function leave(P) { const link = P.link; P.link = null; if (link) { links.delete(link); later(() => { try { link.close(); } catch (e) { } }, 300); }
    if (R.phase === 'round' && seatOf(P.id) >= 0) botTakesSeat(R, R.seats.findIndex(s => s.id === P.id)); else if (R.phase === 'results' && personState(R, P.id) === 'playing') { P.gone = true; delete R.choices[P.id]; sync(); return; } else leaveRoom(R, P.id);
    R.away = R.away.filter(a => a.person.id !== P.id); delete people[P.id]; sync(); }
  /* a packet on the fast channel (or the same bytes sent the slow way) */
  function fastIn(P, link, buf, now) {
    if (buf.byteLength === 1) return;   // keep-alive
    const I = decodeInput(buf); if (!I) return bad(link);
    const s = P.inp; if (s.seq >= 0 && !seqNewer(I.seq, s.seq)) return;   // late or repeated
    s.seq = I.seq; s.at = now; s.live = true; s.nz = I.nz; s.suck = I.suck; s.shield = I.shield; s.shieldAim = I.shieldAim; s.pull = I.pull; s.aim = I.aim;
    let top = s.actSeq;
    for (const a of I.acts) { if (s.actSeq >= 0 && !(((a.s - s.actSeq) & 255) >= 1 && ((a.s - s.actSeq) & 255) < 128)) continue;
      if (a.a === 1) s.card = a.v; else if (a.a === 2) s.draw = true; else if (a.a === 3) s.unload = true; else s.abort = true;
      if (top < 0 || (((a.s - top) & 255) >= 1 && ((a.s - top) & 255) < 128)) top = a.s; }
    s.actSeq = top;
  }
  function recvFast(link, buf, now) {
    if (!links.has(link) || !(buf instanceof ArrayBuffer)) return;
    const P = link.h.id ? people[link.h.id] : null; if (!P) return;
    if (!allow(link, now, true)) return;
    touch(P, now); fastIn(P, link, buf, now);
  }
  function closed(link, now) {
    links.delete(link); const P = link.h && link.h.id ? people[link.h.id] : null; if (!P || P.link !== link) return;
    P.link = null; P.graceAt = now + C.netGrace * 1000; goAway(P.id); sync();
  }
  function tick(now) {
    let ch = false;
    for (const link of links) if (!link.h.id && now - link.h.at > 10000) { links.delete(link); try { link.close(); } catch (e) { } }
    for (const id in people) { const P = people[id];
      if (P.link) { const quiet = now - P.lastRx;
        if (quiet > C.netDropAfter * 1000) { const l = P.link; closed(l, now); try { l.close(); } catch (e) { } continue; }
        if (quiet > C.netAwayAfter * 1000 && seatOf(P.id) >= 0 && goAway(P.id)) { P.auto = true; ch = true; }
      } else if (P.graceAt && now > P.graceAt) {
        if (R.away.some(a => a.person.id === P.id)) { if (R.phase === 'round') continue; R.away = R.away.filter(a => a.person.id !== P.id); delete people[id]; }
        else if (!personState(R, P.id)) delete people[id];
        else if (R.phase === 'results' && personState(R, P.id) === 'playing') { P.graceAt = 0; P.gone = true; delete R.choices[P.id]; }
        else { leaveRoom(R, P.id); delete people[id]; ch = true; }
      }
    }
    if (ch) sync();
  }
  /* controls for every seat a remote person holds; one-off presses are handed over once */
  function inputs(hi, now) {
    const s = R.session; if (!s) return;
    for (let k = 0; k < s.seatIds.length; k++) {
      if (s.brains[k] || s.seatIds[k] === opt.selfId) continue;
      const P = people[s.seatIds[k]]; if (!P) continue; const I = P.inp;
      if (I.live && now - I.at > 400) { I.live = false; I.nz = null; I.suck = false; I.shield = false; I.pull = 0; I.abort = true; }   // went quiet: let go of everything, fire nothing
      hi[k] = { nz: I.nz, suck: I.suck, shield: I.shield, shieldAim: I.shieldAim, pull: I.pull, aim: I.aim, card: I.card, draw: I.draw, unload: I.unload, abort: I.abort };
      I.card = -1; I.draw = false; I.unload = false; I.abort = false;
    }
  }
  /* after stepping: events go out reliably and in order, each device seeing only what viewFor() would show it */
  function events(S) {
    if (!S.events.length) return;
    for (const id in people) { const P = people[id]; if (!P.link) continue; const v = seatOf(P.id);
      for (const e of S.events) P.evq.push(e.type === 'draw' && e.player !== v && !e.bad ? { type: 'draw', player: e.player, card: null, bad: false } : e); }
  }
  function snaps(S, now) {
    for (const id in people) { const P = people[id]; if (P.link && P.evq.length) { tx(P.link, { t: 'ev', i: P.evk, e: P.evq }); P.evk += P.evq.length; P.evq = []; H.stats.evMsgs++; } }
    if (now - H.lastSnap < 1000 / C.netRate - 3) return; H.lastSnap = now; H.seq = (H.seq + 1) & 0xffff;
    let spec = null;
    for (const id in people) { const P = people[id]; if (!P.link) continue; const v = seatOf(P.id); let buf;
      if (v < 0) { if (!spec) spec = encodeSnap(viewFor(S, -1, true), { seq: H.seq, ms: now, ack: 0, evk: 0 }); buf = patchSnap(spec.slice(0), P.inp.seq, P.evk); }
      else buf = encodeSnap(viewFor(S, v, true), { seq: H.seq, ms: now, ack: P.inp.seq, evk: P.evk });
      H.stats.snaps++; H.stats.snapBytes += buf.byteLength; if (buf.byteLength > H.stats.maxSnap) H.stats.maxSnap = buf.byteLength;
      try { P.link.fast(buf); } catch (e) { } }
  }
  function roundStart() { H.res = null; for (const id in people) { const P = people[id]; P.inp = newInp(); P.evq = []; P.auto = false; } sync(); }
  function results(res) { H.res = Object.assign({ t: 'results' }, res); for (const id in people) if (people[id].link) tx(people[id].link, H.res); sync(); }
  /* the round is over or was stopped: nobody is "away" any more; whoever is still connected gets a place again */
  function roundEnd() {
    const list = R.away; R.away = [];
    for (const a of list) { const P = people[a.person.id]; if (P && P.link && P.auto) { P.limbo = a.person; continue; }   // connection still open but silent: not shown until it speaks again
      if (P && P.link) { const n = claimName(R, a.person.name, a.person.id); a.person.name = n === null ? claimName(R, '', a.person.id) : n; if (R.phase === 'results') R.watchers.push(a.person); else placePerson(R, a.person); P.auto = false; } else delete people[a.person.id]; }
  }
  function afterResolve() { for (const id in people) { const P = people[id]; if (P.gone) { leaveRoom(R, P.id); delete people[id]; } } }
  function hold(on, now) { for (const id in people) { const P = people[id]; if (!on) { P.lastRx = now; if (P.graceAt) P.graceAt = now + C.netGrace * 1000; } if (P.link) tx(P.link, { t: 'hold', on: !!on }); } }   // nobody is counted as silent for the time this device was asleep
  function end() { for (const id in people) if (people[id].link) tx(people[id].link, { t: 'end', why: 'host' }); }
  function count() { let n = 0; for (const id in people) if (people[id].link) n++; return n; }
  const here = id => !!(people[id] && people[id].link && !people[id].gone);
  return Object.assign(H, { accept, recv, recvFast, closed, tick, inputs, events, snaps, sync, roundStart, roundEnd, results, afterResolve, hold, end, count, here, seatOf, junk: link => { if (links.has(link)) bad(link); } });
}

/* ============================================================
   GUEST — keeps a mirror of the room, draws a moment behind the host and smooths between snapshots,
   and shows its own controls at once without waiting for the host.
   ============================================================ */
function b64enc(buf) { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
function b64dec(str) { try { const s = atob(str), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; } catch (e) { return null; } }

function netGuest(on) {   // on: { welcome, no, room, start, results, hold, end, named }
  const C = CONFIG;
  const G = { id: 0, room: makeRoom('guest', 1), me: -1, n: 0, round: 0, names: [], ctrl: [], snaps: [], offs: [], off: 0, jit: 0, gap: 0, lastAt: 0, lastMs: 0, delay: 80,
    evq: [], seq: 0, acts: [], actSeq: (Math.random() * 200) | 0, sent: new Float64Array(256), loop: 0, rtt: 0, res: null, held: false, lastRx: 0, pingN: 0, pings: {},
    pred: null, stats: { snaps: 0, bytes: 0, late: 0, starved: 0, frames: 0, badSnap: 0, badMsg: 0, evs: 0, maxSnap: 0 } };
  const person = s => (s && typeof s === 'object' && isInt(s.id, 1, 1e9) && (s.type === 'human' || s.type === 'bot') ? { id: s.id, name: netName(s.name) || '?', type: s.type, level: BOT_LEVELS[s.level] ? s.level : '', order: s.id } : null);
  const list = (a, max) => { const o = []; if (Array.isArray(a)) for (const s of a) { const p = person(s); if (p && o.length < max) o.push(p); } return o; };
  const ids = a => (Array.isArray(a) ? a.filter(v => isInt(v, 1, 1e9)).slice(0, 64) : []);
  function resetRound() { G.snaps = []; G.offs = []; G.evq = []; G.pred = null; G.acts = []; G.lastAt = 0; G.gap = 0; }
  /* a message from the host on the reliable channel: checked field by field */
  function recv(m, now) {
    if (!m || typeof m !== 'object' || typeof m.t !== 'string') { G.stats.badMsg++; return; }
    G.lastRx = now;
    switch (m.t) {
      case 'welcome': if (!isInt(m.id, 1, 1e9)) break; G.id = m.id; on.welcome && on.welcome(netName(m.name)); return;
      case 'no': on.no && on.no(m.why === 'version' || m.why === 'name' || m.why === 'full' ? m.why : 'bad'); return;
      case 'room': { const R = G.room, ph = m.phase === 'round' || m.phase === 'results' ? m.phase : 'lobby';
        R.phase = ph; R.round = isInt(m.round, 0, 1e9) ? m.round : 0; R.max = isInt(m.max, 2, C.maxPlayers) ? m.max : C.maxPlayers;
        R.seats = list(m.seats, R.max); R.queue = list(m.queue, 64).filter(p => p.type === 'human'); R.watchers = list(m.watchers, 64).filter(p => p.type === 'human');
        R.countdown = typeof m.cd === 'number' && m.cd >= 0 && m.cd <= 600 ? m.cd : 0; R.choices = {}; for (const id of ids(m.again)) R.choices[id] = 'again'; for (const id of ids(m.gave)) R.choices[id] = 'giveup';
        R.host = isInt(m.host, 1, 1e9) ? m.host : 0;
        const swaps = []; if (Array.isArray(m.swaps)) for (const s of m.swaps) if (s && isInt(s.seat, 0, R.max - 1) && swaps.length < R.max) swaps.push({ seat: s.seat, name: netName(s.name), bot: s.bot === true, line: s.line === true, id: isInt(s.id, 1, 1e9) ? s.id : 0 });
        if (ph !== 'round') { G.me = -1; }
        on.room && on.room(swaps); return; }
      case 'start': { if (!isInt(m.n, C.minPlayers, C.maxPlayers) || !isInt(m.me, -1, m.n - 1) || !Array.isArray(m.names) || !Array.isArray(m.ctrl)) break;
        const fresh = m.round !== G.round || m.n !== G.n; G.round = isInt(m.round, 0, 1e9) ? m.round : 0; G.n = m.n; if (m.me !== G.me) G.pred = null; G.me = m.me;
        G.names = []; G.ctrl = []; for (let i = 0; i < m.n; i++) { G.names.push(netName(m.names[i]) || '?'); G.ctrl.push(m.ctrl[i] === 'bot' ? 'bot' : 'human'); }
        G.feel = typeof m.feel === 'string' && Object.prototype.hasOwnProperty.call(FEELS, m.feel) ? m.feel : 'old';   // the host's rules: my own controls stay as I chose them
        if (fresh) { resetRound(); G.res = null; } on.start && on.start(fresh); return; }
      case 'ev': { if (!Array.isArray(m.e) || m.e.length > 400 || !isInt(m.i, 0, 1e9)) break; const nb = G.snaps.length ? G.snaps[G.snaps.length - 1].balls.length : 250;
        for (let j = 0; j < m.e.length; j++) { const e = cleanEvent(m.e[j], G.n, nb); if (e) { G.evq.push({ i: (m.i + j) & 0xffff, e, at: now }); G.stats.evs++; } else G.stats.badMsg++; } return; }
      case 'results': { if (!Array.isArray(m.players) || m.players.length < C.minPlayers || m.players.length > C.maxPlayers) break; const n = m.players.length;
        const res = { winner: isInt(m.winner, -1, n - 1) ? m.winner : -1, time: typeof m.time === 'number' && m.time >= 0 && m.time < 1e6 ? m.time : 0, players: [], stats: [], seatIds: [] };
        for (let i = 0; i < n; i++) { const p = m.players[i] || {}, st = (Array.isArray(m.stats) && m.stats[i]) || {}, t = [];
          for (let c = 0; c < C.colors; c++) t.push(Array.isArray(p.tubes) && isInt(p.tubes[c], 0, C.tubeCap) ? p.tubes[c] : 0);
          res.players.push({ name: netName(p.name) || '?', ctrl: p.ctrl === 'bot' ? 'bot' : 'human', tubes: t, stars: isInt(p.stars, 0, C.tubesToWin) ? p.stars : 0 });
          res.stats.push({ pops: isInt(st.pops, 0, 1e6) ? st.pops : 0, shots: isInt(st.shots, 0, 1e6) ? st.shots : 0, hits: isInt(st.hits, 0, 1e6) ? st.hits : 0, blocks: isInt(st.blocks, 0, 1e6) ? st.blocks : 0 });
          res.seatIds.push(Array.isArray(m.seatIds) && isInt(m.seatIds[i], 1, 1e9) ? m.seatIds[i] : 0); }
        G.res = res; on.results && on.results(res); return; }
      case 'hold': G.held = m.on === true; on.hold && on.hold(G.held); return;
      case 'end': on.end && on.end(m.why === 'moved' ? 'moved' : 'host'); return;
      case 'named': on.named && on.named(m.ok === true, m.why === 'round' ? 'round' : ''); return;
      case 'pong': if (isInt(m.n, 0, 1e9) && G.pings[m.n]) { G.rtt = now - G.pings[m.n]; delete G.pings[m.n]; } return;
      case 's': if (typeof m.d === 'string' && m.d.length <= 11000) { const b = b64dec(m.d); if (b) recvFast(b, now); } return;
    }
    G.stats.badMsg++;
  }
  function recvFast(buf, now) {
    if (!(buf instanceof ArrayBuffer) || buf.byteLength === 1) return;
    const V = decodeSnap(buf); if (!V) { G.stats.badSnap++; return; }
    G.lastRx = now; G.stats.snaps++; G.stats.bytes += buf.byteLength; if (buf.byteLength > G.stats.maxSnap) G.stats.maxSnap = buf.byteLength;
    const S = G.snaps, top = S.length ? S[S.length - 1] : null;
    if (top && !seqNewer(V.seq, top.seq)) { // out of order: slot it in if it is still useful, else drop
      if (S.some(s => s.seq === V.seq) || !seqNewer(V.seq, S[0].seq)) { G.stats.late++; return; }
      let i = S.length - 1; while (i > 0 && seqNewer(S[i - 1].seq, V.seq)) i--; S.splice(i, 0, V);
    } else S.push(V);
    if (S.length > 12) S.shift();
    // the host's clock, as seen from here: the least-delayed recent packet is the best guide
    const o = now - V.ms; G.offs.push(o); if (G.offs.length > 45) G.offs.shift(); let mn = 1e18; for (const v of G.offs) if (v < mn) mn = v; G.off = mn;
    if (top && G.lastAt && seqNewer(V.seq, top.seq)) { const sp = (V.ms - G.lastMs) | 0, j = Math.abs((now - G.lastAt) - sp); G.jit += (Math.min(j, 300) - G.jit) * 0.1; G.gap = Math.max(G.gap * 0.97, clamp(sp, 0, 200)); }   // gap: the longest recent wait between two snapshots (a lost one, a busy host)
    G.lastAt = now; G.lastMs = V.ms;
    if (V.ack !== 0xffff && V.ack !== G.lastAck && G.sent[V.ack & 255] > 0) { G.lastAck = V.ack; const l = now - G.sent[V.ack & 255]; if (l >= 0 && l < 3000) G.loop += (l - G.loop) * (G.loop ? 0.1 : 1); }   // how long my input took to come back inside a snapshot
  }
  function lerpSnap(A, B, a) {
    const V = { t: lerp(A.t, B.t, a), n: A.n, phase: A.phase, winner: A.winner, poolR: A.poolR, viewer: A.viewer, balls: [], shots: [], players: [], events: [] };
    const same = B !== A && a > 0 && B.n === A.n && B.balls.length === A.balls.length;
    for (let i = 0; i < A.balls.length; i++) { const b = A.balls[i], c = same ? B.balls[i] : b; let o = b;
      if (same && c.state === b.state) {
        if (b.state === POOL) { if (c.x !== b.x || c.y !== b.y || c.strain !== b.strain || c.shell !== b.shell || c.bump !== b.bump) { o = Object.assign({}, b); o.x = lerp(b.x, c.x, a); o.y = lerp(b.y, c.y, a); o.strain = lerp(b.strain, c.strain, a); if (c.kind === b.kind) o.shell = lerp(b.shell, c.shell, a); if (c.bump <= b.bump) o.bump = lerp(b.bump, c.bump, a); } }
        else if ((b.state === HOSE || b.state === RET) && c.t >= b.t) { o = Object.assign({}, b); o.t = lerp(b.t, c.t, a); if (c.kind === b.kind) o.shell = lerp(b.shell, c.shell, a); }
      }
      V.balls.push(o); }
    for (const s of A.shots) { let o = s; if (same) { const c = B.shots.find(q => q.id === s.id); if (c && c.t >= s.t) { o = Object.assign({}, s); o.t = lerp(s.t, c.t, a); } } V.shots.push(o); }
    for (let i = 0; i < A.n; i++) { const p = Object.assign({}, A.players[i]), q = same ? B.players[i] : null; p.name = G.names[i] || '?'; p.ctrl = G.ctrl[i] || 'human';
      if (q) { p.noz = Object.assign({}, p.noz); p.noz.x = lerp(p.noz.x, q.noz.x, a); p.noz.y = lerp(p.noz.y, q.noz.y, a); p.pull = lerp(p.pull, q.pull, a); p.shieldAim = lerp(p.shieldAim, q.shieldAim, a);
        p.puff = lerp(p.puff, q.puff, a); p.suckF = lerp(p.suckF, q.suckF, a); if (q.meter >= p.meter) p.meter = lerp(p.meter, q.meter, a); if (q.mirror <= p.mirror) p.mirror = lerp(p.mirror, q.mirror, a); if (q.superT <= p.superT) p.superT = lerp(p.superT, q.superT, a); }
      V.players.push(p); }
    return V;
  }
  /* The picture to draw right now. u = my live controls (null when only watching), nzw = where my nozzle is being dragged (world), aborted = the pull was cancelled. */
  function view(now, u, nzw, aborted, dt) {
    const S = G.snaps; if (!S.length) return null;
    G.delay += (clamp(Math.max(C.netInterp * 1000, G.gap + 12) + 2.5 * G.jit, 35, 300) - G.delay) * 0.05;   // far enough behind that there is nearly always a newer snapshot to move towards
    const rt = now - G.off - G.delay; let A = S[0], B = S[0], a = 0;
    const ahead = (x, y) => ((x - y) | 0);   // host ms are 32-bit
    if (ahead(rt, S[S.length - 1].ms) >= 0) { A = B = S[S.length - 1]; if (ahead(rt, A.ms) > 1000 / C.netRate + 12) G.stats.starved++; }
    else for (let i = S.length - 2; i >= 0; i--) if (ahead(rt, S[i].ms) >= 0) { A = S[i]; B = S[i + 1]; a = clamp(ahead(rt, A.ms) / Math.max(1, ahead(B.ms, A.ms)), 0, 1); break; }
    G.stats.frames++;
    const V = lerpSnap(A, B, a), me = G.me >= 0 && G.me < V.n && V.viewer === G.me ? G.me : -1;
    // events wait until the picture has caught up with them (or half a second at most)
    const evk = B.evk; let k = 0;
    while (k < G.evq.length && (((evk - G.evq[k].i) & 0xffff) < 0x8000 && evk !== G.evq[k].i || now - G.evq[k].at > 500)) k++;
    const pr = G.pred || (G.pred = { init: false, x: 0, y: 0, docked: true, pull: 0, fires: 0, shot: null, hide: null, wantAt: 0, was: false });
    for (const q of G.evq.splice(0, k)) { const e = q.e;
      if (me >= 0 && e.type === 'retract' && e.player === me) continue;                                   // already heard: my own nozzle is drawn locally
      if (me >= 0 && e.type === 'fire' && e.from === me && pr.fires > 0 && now - pr.fireAt < 1500) { pr.fires--; continue; }
      V.events.push(e); }
    if (me >= 0 && u && V.phase === 'play') predict(V, V.players[me], u, nzw, aborted, dt, now, pr); else if (G.pred) G.pred.init = false;
    return V;
  }
  /* My own nozzle, plunger, shield and cards follow my fingers at once; the host's answer arrives a moment later and agrees. */
  function predict(V, p, u, nzw, aborted, dt, now, pr) {
    const me = p.id, d = dockPos(V, me);
    if (!pr.init) { pr.init = true; pr.x = p.noz.x; pr.y = p.noz.y; pr.docked = p.noz.docked; pr.pull = 0; }
    const pull = u.shield ? 0 : (u.pulling ? clamp(u.pull, 0, 1) : 0), onNz = !!nzw && !u.shield && pull === 0;
    if (onNz) { let tx = nzw.x, ty = nzw.y; const m = Math.hypot(tx, ty), lim = V.poolR + C.nozzleReach; if (m > lim) { tx *= lim / m; ty *= lim / m; } moveToward(pr, tx, ty, C.nozzleSpeed * dt); pr.docked = false; }
    else if (!pr.docked && moveToward(pr, d.x, d.y, C.retractSpeed * dt)) { pr.docked = true; V.events.push({ type: 'retract', player: me }); }
    p.noz = { x: pr.x, y: pr.y, on: onNz, docked: pr.docked, spd: 0 };
    p.shield = !!u.shield; if (u.shield && u.shieldAim === u.shieldAim) p.shieldAim = clamp(u.shieldAim, 0, Math.PI);
    if (u.aim >= 0 && u.aim < V.n && u.aim !== me) p.aim = u.aim;
    // a card just played leaves my hand (and loads the cannon) straight away
    if (pr.hide) { if (now > pr.hide.until || pr.hide.key !== p.cards.join()) pr.hide = null; else { p.cards = p.cards.slice(); const c = p.cards.splice(pr.hide.idx, 1)[0]; p.cardCount = p.cards.length; if (c && CARDS[c].tossed && !p.loaded) p.loaded = c; } }
    // letting the plunger go: the thump and recoil happen now, the host confirms the shot
    if (pull === 0 && pr.pull >= C.minPull && !aborted && !u.shield) { const Ld = loadedShot(V, p);
      if (Ld && p.cool <= 0 && p.aim >= 0 && p.aim !== me) { V.events.push({ type: 'fire', from: me, to: p.aim, kind: Ld.kind, card: Ld.card, color: Ld.color, toColor: Ld.to, shot: 0 }); pr.fires++; pr.fireAt = now; pr.shot = { key: Ld.card ? 'c' + Ld.card : 'b' + Ld.ball, until: now + 450 }; } }
    pr.pull = pull; p.pull = pull;
    if (pr.shot) { const Ld = loadedShot(V, p), key = Ld ? (Ld.card ? 'c' + Ld.card : 'b' + Ld.ball) : ''; if (now > pr.shot.until || key !== pr.shot.key) pr.shot = null; else if (p.loaded) p.loaded = null; else p.ammo = p.ammo.slice(1); }
    // sucking: the airflow starts at once; until the host names a ball, point the beam at the nearest one I could take
    const want = !!u.suck && onNz; if (want && !pr.was) pr.wantAt = now; pr.was = want;
    if (!want) { p.wantSuck = false; p.target = -1; p.locked = false; p.fullTarget = -1; }
    else { p.wantSuck = true;
      if (p.target < 0 && p.fullTarget < 0 && now - pr.wantAt < 350) { let best = -1, bs = C.suckRange; for (const b of V.balls) { if (b.state !== POOL || !canTake(p, b)) continue; const dd = Math.hypot(b.x - pr.x, b.y - pr.y); if (dd < bs) { bs = dd; best = b.id; } } p.target = best; } }
  }
  function cardPlayed(idx, hand, now) { if (G.pred) G.pred.hide = { idx, key: hand.join(), until: now + 600 }; }
  /* my controls as bytes. press = { card, draw, unload, abort } one-offs from this frame */
  function input(now, u, nzw, press) {
    if (press.card >= 0) G.acts.push({ s: G.actSeq = (G.actSeq + 1) & 255, a: 1, v: press.card, at: now });
    if (press.draw) G.acts.push({ s: G.actSeq = (G.actSeq + 1) & 255, a: 2, v: 0, at: now });
    if (press.unload) G.acts.push({ s: G.actSeq = (G.actSeq + 1) & 255, a: 3, v: 0, at: now });
    if (press.abort) G.acts.push({ s: G.actSeq = (G.actSeq + 1) & 255, a: 4, v: 0, at: now });
    while (G.acts.length && (now - G.acts[0].at > 500 || G.acts.length > 3)) G.acts.shift();
    G.seq = (G.seq + 1) & 0xffff; if (G.seq === 0xffff) G.seq = 0; G.sent[G.seq & 255] = now;
    return encodeInput(G.seq, { nz: nzw, suck: u.suck, shield: u.shield, shieldAim: u.shieldAim, pull: u.shield ? 0 : (u.pulling ? u.pull : 0), aim: u.aim }, G.acts);
  }
  function ping(now) { const n = ++G.pingN; G.pings[n] = now; for (const k in G.pings) if (now - G.pings[k] > 20000) delete G.pings[k]; return { t: 'ping', n }; }
  return Object.assign(G, { recv, recvFast, view, input, ping, cardPlayed, resetRound });
}
