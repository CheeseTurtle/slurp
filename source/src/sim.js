/* ============================================================
   1. CONFIG — every tunable number lives here
   ============================================================ */
const CONFIG = {
  // table
  maxPlayers: 8, minPlayers: 2,          // people and bots together
  nameMax: 12, defaultName: 'Captain', resultsCountdown: 15,
  colors: 3, tubeCap: 5, ammoCap: 3,
  minColorTotal: 6,              // repaint fizzles rather than let a colour drop below this many balls
  ballsPerColorPerPlayer: 2.5,   // 8 players -> 20 per colour
  minPerColor: 7,                // 2 players: 7 per colour, so both must fight over the same few
  ballR: 8, poolDensity: 0.40, minPoolR: 62,
  poolPull: 5, poolDamp: 6,
  dockDist: 38,
  // vacuum
  suckRange: 30,        // nozzle must be this close to grab (world units; a ball is 8)
  suckTime: 0.9,        // seconds for a point-blank, uncontested pull of an ammo ball
  tubeDrag: [1.2, 1.2, 1.25, 1.4, 1.65], // colour balls: pull-time multiplier by how many that tube already holds. Ammo is always x1, so it is the quick grab.
  closeMin: 0.35,       // pull strength at the edge of range (1 = point blank)
  contest: 0.8,         // how much rival pulls cancel yours
  surgeMax: 1.2, surgeRef: 110, // nozzle speed (units/s) that gives a full surge
  tugAccel: 420,
  lockTime: 0.5, lockBreak: 58, switchMargin: 5, fullPenalty: 9,
  progDecay: 2.2,
  puffTime: 0.55,
  hoseTime: 0.5,
  nozzleSpeed: 1500, retractSpeed: 2600, nozzleReach: 22,
  // cannon
  minPull: 0.1, fireCooldown: 0.45,
  shotTime: 1.25,       // flight time = reaction window
  cardShotTime: 1.4,    // tossed cards spin a touch slower so you can read them
  splitAt: 0.42, splitPieceTime: 1.0,
  returnTime: 0.34,
  // shield
  shieldArc: 0.30,      // fraction of the front semicircle
  meterPerShot: 0.1, mirrorTime: 2.0,
  // powers appearing in the pool
  armBasePerSec: 0.5, armPerPlayerPerSec: 0.1,   // powers forming per second = base + perPlayer * players
  armMinSit: 1.5, armOnReturn: 0.22,
  poolAmmoMaxFrac: 0.2,    // hard cap on random arming: armed share of the pool
  armLife: 9,            // an unclaimed power fades back to a plain ball after about this long
  armAnim: 0.55, startAmmoPerPlayer: 0.6,
  // cards
  startCards: 3, cardEarn: 4, maxHand: 5, maxDraws: 2,
  superTime: 15,        // seconds a Supercharge lasts
  // stalemate breaker
  stallTime: 12,
  // view feel
  tubeIntensity: [0.06, 0.20, 0.34, 0.50, 0.92, 1.0], // tube colour richness at 0..5 balls
  tubeEase: 7,
  tubeKick: 3.2, tubeKickFourth: 5.0, tubeKickTime: 0.2, tubeSquash: 0.045,
  zoomAim: 0.5, zoomPool: 0.3, lensMag: 0.12, zoomRate: 9,
  jolt: 7, joltHeavy: 12, joltTime: 0.28, hitTextTime: 1.9, cannonDescTime: 3,
  // played cards: how long the card takes to land and how long it stays; a global one lands, winds up, then bursts
  cardLand: 0.28, cardStay: 1.35, globalStay: 2.5, globalWindup: 0.3, globalShake: 8, globalShakeOthers: 5, globalShakeTime: 0.5, globalFlash: 0.6,
  // bots
  botSpeedMul: 1.0, botPauseMul: 1.0,
  botGuardCrowd: 3,      // guarding is at full strength up to this many opponents, then thins out
  botGuardTire: 80,      // seconds after which bots start to let the leader through (gone by twice this)
  // multiplayer (WebRTC through PeerJS; the host's device runs the game)
  netRate: 30,           // snapshots per second the host sends each guest
  netInterp: 0.06,       // seconds a guest draws behind the host, so motion between snapshots is smooth
  netAwayAfter: 3,       // seconds of silence mid-round before a bot takes the seat
  netDropAfter: 12,      // seconds of silence before a connection counts as gone
  netGrace: 10,          // seconds a dropped person keeps their place between rounds
  netRetry: 25,          // seconds a guest keeps trying to get back to the host (longer if the host said its screen is off)
  netMaxPeople: 24,      // players + line + watchers in one room
  idPrefix: 'slurp-game-1-',                    // put in front of the room code to make the PeerJS id
  codeLen: 5, codeChars: 'ACDEFGHJKMNPQRTUVWXY34679',   // no lookalikes (no 0/O, 1/I/L, 2/Z, 5/S, 8/B)
  broker: null,          // null = PeerJS's free cloud broker. Tests: { host, port, path, secure }
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],   // no TURN server: devices must be able to reach each other directly
  peerUrls: ['https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.5/peerjs.min.js'],
  peerSri: 'sha384-x0YgkOr/3UOZP2CRDxGW9e0Q+2Qjyr3uJrm4xU32Y7ZCNAo7Cc7bjhrZMi/dwczu',
  netSim: null,          // tests only: { delay: [minMs, maxMs], loss: 0..1 } applied to everything this device sends
  build: '',             // filled in at load; two devices must match to play together
  /* ---- feel switches. Each can be flipped on its own for comparison; FEELS below sets them as a group.
     Marked (device) = only changes how THIS device is played or drawn; the rest are rules the host's device runs. ---- */
  feel: 'old',
  oneFinger: false,      // (device) touching the pool sucks; no SUCK button, SHIELD takes its corner
  shieldAuto: false,     // (device) SHIELD turns to face the nearest incoming shot by itself
  dockGrab: false,       // (device) pressing on the parked nozzle takes the nozzle, not the plunger
  smartAim: false,       // (device) each plunger pull starts aimed at whoever holds most of the loaded colour
  nozzleGauge: false,    // (device) a small copy of my three tubes and ammo rides beside my nozzle
  bigOpp: false,         // (device) with one or two opponents, draw them larger
  quietText: false,      // (device) fewer and shorter labels: no second line under routine results, no power description on lock
  yank: false,           // a quick tug away from a half-pulled ball pops it at once
  yankAt: 0.45,          //   how far along the pull must be (0..1)
  yankSpeed: 80,         //   nozzle speed away from the ball (units/s)
  chain: false,          // pops in quick succession pull faster and ring higher
  chainWindow: 1.7, chainMax: 5, chainBoost: 0.14,
  cardsOn: true,         // false: no cards at all (none dealt, none earned, no fan on screen)
  onlyKnock: false,      // true: every power ball is a plain knock (no split, heavy or colour change)
  cardDelay: 0,          // seconds before the first card is dealt (0 = everyone starts with startCards)
  cardEvery: 12,         //   then one more every this many seconds, up to startCards
  tubesToWin: 1,         // fill this many tubes to win; each full one empties into the pool and scores a star
  lateFrom: 0, lateOver: 30,   // seconds into a round when the last ball's extra grip and fresh ammo start to fade, and how long the fade takes (0 = never)
  powersAfter: 0,        // seconds before split / heavy / colour-change can form; until then every power is a plain knock
};
/* The lobby's choices. 'old' is exactly the game as it was. 'new' is the new feel with the Simple game (the default);
   'newfull' is the new feel with Everything switched back on. All that they change is listed here and nowhere else. */
const FEEL_NEW = {
  // controls (device)
  oneFinger: true, shieldAuto: true, dockGrab: true, smartAim: true, lockBreak: 40,
  // rhythm: a shorter pull, a shorter ride down the hose, a run of pops rings higher (no speed bonus)
  suckTime: 0.5, tubeDrag: [1, 1, 1.1, 1.3, 1.8], hoseTime: 0.3, chain: true, chainBoost: 0,
  // a still, quiet screen (device)
  zoomPool: 0, lensMag: 0.06, nozzleGauge: true, quietText: true, bigOpp: true,
};
const FEELS = {
  old: {},
  new: Object.assign({}, FEEL_NEW, {   // Simple: vacuum, colour tubes, plain knock ammo, cannon, one-button shield. Nothing else.
    cardsOn: false, onlyKnock: true, meterPerShot: 0,
    tubeCap: 4, suckTime: 0.55, botPauseMul: 0.6,
    minPerColor: 11, ballsPerColorPerPlayer: 3,   // enough balls that the pool never runs dry while everyone holds some
    tubesToWin: 3, tubeDrag: [1, 1.1, 1.3, 1.8], lateFrom: 60, lateOver: 30,   // each full tube is a star and empties; three stars win. The last ball only resists a little, and less as a round gets long
    armBasePerSec: 0.5, armPerPlayerPerSec: 0.1,
  }),
  newfull: Object.assign({}, FEEL_NEW, { botPauseMul: 0.75, armBasePerSec: 0.75, armPerPlayerPerSec: 0.15 }),   // Everything: cards, powers, mirror, five-ball tubes
};
FEELS.new1 = Object.assign({}, FEELS.new, { tubesToWin: 1, tubeDrag: [1, 1.2, 1.7, 2.8], lateFrom: 40, lateOver: 25 });   // Quick: the same simple game, first full tube wins
const FEEL_BASE = {};
const FEEL_DEVICE = ['oneFinger', 'shieldAuto', 'dockGrab', 'smartAim', 'nozzleGauge', 'quietText', 'bigOpp', 'zoomPool', 'lensMag'];   // how this device is played and drawn; the rest are rules
/* setFeel(mine) in a game of my own. As a guest: setFeel(mine, hostFeel): my own controls, the host's rules. */
function setFeel(name, rulesFrom) {
  if (!FEELS[name]) name = 'old'; if (!FEELS[rulesFrom]) rulesFrom = name;
  for (const f in FEELS) for (const k in FEELS[f]) if (!(k in FEEL_BASE)) FEEL_BASE[k] = CONFIG[k];   // remember the original value of every key any feel touches
  for (const k in FEEL_BASE) CONFIG[k] = FEEL_BASE[k];
  for (const k in FEELS[rulesFrom]) if (FEEL_DEVICE.indexOf(k) < 0) CONFIG[k] = FEELS[rulesFrom][k];
  for (const k in FEELS[name]) if (FEEL_DEVICE.indexOf(k) >= 0) CONFIG[k] = FEELS[name][k];
  CONFIG.feel = name; CONFIG.rules = rulesFrom; return name;
}
/* Ball powers: one row each — add, remove or retune freely.
   weight = relative odds when a pool ball powers up. effect = key into HIT_EFFECTS.
   shell = look (key into SHELLS / cannon skin). sound = AUDIO voice when it forms. impact = AUDIO voice when it lands.
   desc may use {c} (ball colour) and {to} (target colour). */
const POWERS = {
  knock:   { name: '{c} knock',  desc: 'knocks one {c} loose: you keep it',         weight: 70, effect: 'knock',   hits: 1, speed: 1,    shell: 'cage',   sound: 'clink',   impact: 'hitKnock', tint: 0xdfe6ee },
  recolor: { name: '{c} to {to}', desc: 'turns their {c} {to}',          weight: 10, effect: 'recolor', hits: 1, speed: 1,    shell: 'swap',   sound: 'bloop',   impact: 'hitSwap',  tint: 0xffffff, toColor: true },
  split:   { name: 'Split',      desc: 'three random players lose one',    weight: 10, effect: 'knock',   hits: 1, speed: 1,    shell: 'prongs', sound: 'scatter', impact: 'hitSplit', tint: 0xcfd6c4, split: 3 },
  heavy:   { name: 'Heavy',      desc: 'takes two {c}, flies slow',      weight: 10, effect: 'knock',   hits: 2, speed: 0.58, shell: 'bands',  sound: 'clank',   impact: 'hitHeavy', tint: 0x59606d },
};
/* Cards: one row each. tossed = loads into the cannon and flies at a target (never global).
   effect = key into HIT_EFFECTS (tossed) or PLAY_EFFECTS (instant). bad = applied the moment it is drawn.
   global = chance (0..1) that an instant card hits the whole table instead. skin = cannon skin when loaded. */
const CARDS = {
  backfire:    { name: 'Backfire',     desc: 'Their fullest tube becomes their ammo', tossed: true,  weight: 3, effect: 'backfire', global: 0,   icon: 'backfire', skin: 'soot', impact: 'hitBackfire', tint: 0xf08a3c },
  abduct:      { name: 'Abduct',       desc: 'Empties their fullest tube',           tossed: true,  weight: 1.5, effect: 'abduct',   global: 0,   icon: 'claw',     skin: 'claw', impact: 'hitAbduct',   tint: 0x9a7be0 },
  surge:       { name: 'Colour Surge', desc: 'One colour in the pool powers up',      tossed: false, weight: 3, effect: 'surge',    global: 0,   icon: 'rays',     sound: 'surge',   tint: 0x4fc9b0 },
  shuffle:     { name: 'Shuffle',      desc: 'Swap your balls for random pool ones',  tossed: false, weight: 2, effect: 'shuffle',  global: 0.1, icon: 'cross',    sound: 'shuffle', tint: 0xe6c34a, globalDesc: "Everyone's balls are redealt" },
  supercharge: { name: 'Supercharge',  desc: 'Ammo you suck up gains a power',        tossed: false, weight: 2, effect: 'supercharge', global: 0.2, icon: 'spark', sound: 'superOn', tint: 0xf7a8d0, globalDesc: "Everyone's ammo comes in powered" },
  wipeout:     { name: 'Wipeout',      desc: 'All your balls spill back',             tossed: false, weight: 1, effect: 'wipeout',  global: 0.1, icon: 'dust',     sound: 'wipeout', tint: 0x6b6478, bad: true, globalDesc: "Everyone's balls spill back" },
};

/* ============================================================
   2. SIM — pure game state + step(state, inputs, dt). No DOM, no rendering.
   inputs[playerId] = { nz:{x,y}|null, suck, shield, shieldAim, pull, aim, card, draw, unload, abort }
   ============================================================ */
const TAU = Math.PI * 2;
const POOL = 0, HOSE = 1, TUBE = 2, AMMO = 3, SHOT = 4, RET = 5;
const EMPTY_INPUT = { nz: null, suck: false, shield: false, shieldAim: Math.PI / 2, pull: 0, aim: -1, card: -1, draw: false, unload: false, abort: false };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;

function rnd(S) { // mulberry32, state kept in S.seed so the whole game is serialisable
  let t = (S.seed = (S.seed + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function pickWeighted(S, table, filter) {
  let tot = 0; for (const k in table) if (!filter || filter(table[k], k)) tot += table[k].weight;
  let r = rnd(S) * tot;
  for (const k in table) if (!filter || filter(table[k], k)) { r -= table[k].weight; if (r <= 0) return k; }
  return Object.keys(table)[0];
}
const seatAngle = (S, i) => TAU * i / S.n;
function dockPos(S, i) { const a = seatAngle(S, i), r = S.poolR + CONFIG.dockDist; return { x: Math.cos(a) * r, y: Math.sin(a) * r }; }
/* Angle (0..PI, PI = far left, 0 = far right) at which player q appears on player p's front arc. */
function frontAngle(n, p, q) { const k = ((q - p) % n + n) % n; return Math.PI * (1 - k / n); }
const isAmmo = b => b.kind !== 'plain';
function canTake(p, b) {
  return isAmmo(b) ? p.ammo.length + p.inAmmo < CONFIG.ammoCap : p.tubes[b.color].length + p.inc[b.color] < CONFIG.tubeCap;
}
function ev(S, type, o) { o = o || {}; o.type = type; S.events.push(o); }

function createGame(opts) {
  const C = CONFIG, n = opts.players.length;
  const S = { t: 0, seed: (opts.seed | 0) || 1, n, phase: 'play', winner: -1, balls: [], players: [], shots: [], events: [],
    shotSeq: 1, armAcc: 0, lastAct: 0, poolR: 0 };
  const per = Math.max(C.minPerColor, Math.round(n * C.ballsPerColorPerPlayer));
  const nb = per * C.colors;
  S.poolR = Math.max(C.minPoolR, Math.sqrt(nb * C.ballR * C.ballR / C.poolDensity));
  const cols = []; for (let i = 0; i < nb; i++) cols.push(i % C.colors);
  for (let i = nb - 1; i > 0; i--) { const j = (rnd(S) * (i + 1)) | 0; const t = cols[i]; cols[i] = cols[j]; cols[j] = t; }
  for (let i = 0; i < nb; i++) {
    const r = S.poolR * 0.72 * Math.sqrt((i + 0.5) / nb), a = i * 2.39996;
    S.balls.push({ id: i, color: cols[i], kind: 'plain', state: POOL, x: Math.cos(a) * r, y: Math.sin(a) * r, vx: 0, vy: 0,
      fx: 0, fy: 0, prog: null, mask: 0, nPull: 0, strain: 0, puller: -1, sit: 0, shell: 0, bump: 0, armIn: 0, armKind: null,
      owner: -1, to: -1, life: 0, t: 0, px: 0, py: 0, lx: 0, ly: 0, src: -1, src2: -1, srcU: 0, air: false });
  }
  for (let i = 0; i < n; i++) {
    const o = opts.players[i], d = dockPos(S, i);
    const p = { id: i, name: o.name || ('P' + (i + 1)), ctrl: o.ctrl || 'bot', tubes: [], ammo: [], inc: [], inAmmo: 0,
      noz: { x: d.x, y: d.y, on: false, docked: true, spd: 0, vx: 0, vy: 0 }, chain: 0, chainT: 0, dealt: 0, surge: 0, wantSuck: false, target: -1, lockT: 0, locked: false,
      fullTarget: -1, puff: 0, popCool: 0, suckF: 0, pull: 0, aim: -1, cool: 0, shield: false, shieldAim: Math.PI / 2,
      meter: 0, mirror: 0, cards: [], loaded: null, credit: 0, draws: 0, superT: 0, superKind: null, stars: 0 };
    for (let c = 0; c < C.colors; c++) { p.tubes.push([]); p.inc.push(0); }
    if (C.cardsOn && !(C.cardDelay > 0)) for (let k = 0; k < C.startCards; k++) p.cards.push(pickWeighted(S, CARDS, c => !c.bad));
    S.players.push(p);
  }
  for (let k = 0; k < 120; k++) poolPhysics(S, 1 / 60);
  for (const b of S.balls) { b.vx = b.vy = 0; }
  const startAmmo = Math.ceil(n * C.startAmmoPerPlayer);
  for (let k = 0; k < startAmmo; k++) { const b = S.balls[(rnd(S) * nb) | 0]; if (b.armIn <= 0) b.armIn = 1.2 + rnd(S) * 2.5; }
  return S;
}

/* ---- main step ---- */
function step(S, inputs, dt) {
  S.t += dt;
  if (S.phase !== 'play') { poolPhysics(S, dt); moveBalls(S, dt); return S; }
  for (const p of S.players) applyInput(S, p, inputs[p.id] || EMPTY_INPUT, dt);
  suction(S, dt);
  poolPhysics(S, dt);
  moveBalls(S, dt);
  stepShots(S, dt);
  arming(S, dt);
  if (S.phase === 'play' && S.t - S.lastAct > CONFIG.stallTime) { S.lastAct = S.t; quake(S); }
  return S;
}

function applyInput(S, p, inp, dt) {
  const C = CONFIG;
  p.shield = !!inp.shield;
  if (p.shield) {
    if (typeof inp.shieldAim === 'number' && inp.shieldAim === inp.shieldAim) p.shieldAim = clamp(inp.shieldAim, 0, Math.PI);
    if (p.mirror > 0) { p.mirror -= dt; if (p.mirror <= 0) { p.mirror = 0; ev(S, 'mirrorEnd', { player: p.id }); } }
  }
  // cards
  if (inp.unload && p.loaded) { p.cards.push(p.loaded); p.loaded = null; ev(S, 'unload', { player: p.id }); }
  if (inp.draw) drawCard(S, p);
  if (inp.card >= 0) playCard(S, p, inp.card | 0);
  // plunger
  const pull = p.shield ? 0 : clamp(+inp.pull || 0, 0, 1);
  if (inp.aim >= 0 && inp.aim < S.n && inp.aim !== p.id) p.aim = inp.aim | 0;
  p.cool = Math.max(0, p.cool - dt);
  if (p.chainT > 0) { p.chainT -= dt; if (p.chainT <= 0) { p.chainT = 0; p.chain = 0; } }
  if (C.cardsOn && C.cardDelay > 0 && p.dealt < C.startCards && S.t >= C.cardDelay + p.dealt * C.cardEvery) { p.dealt++; if (p.cards.length < C.maxHand) { const name = pickWeighted(S, CARDS, c => !c.bad); p.cards.push(name); ev(S, 'deal', { player: p.id, n: p.dealt }); } }
  if (p.superT > 0) { p.superT -= dt; if (p.superT <= 0) { p.superT = 0; p.superKind = null; ev(S, 'superEnd', { player: p.id }); } }
  if (inp.abort) p.pull = 0;                     // a lost touch or a pause lets the plunger down gently: no shot
  if (pull === 0 && p.pull >= C.minPull && !p.shield) fire(S, p);
  p.pull = pull;
  // nozzle: shield > plunger > nozzle (one main thumb)
  const nz = p.noz, on = !!inp.nz && !p.shield && pull === 0;
  const ox = nz.x, oy = nz.y;
  if (on) {
    let tx = +inp.nz.x || 0, ty = +inp.nz.y || 0; const m = Math.hypot(tx, ty), lim = S.poolR + C.nozzleReach;
    if (m > lim) { tx *= lim / m; ty *= lim / m; }
    moveToward(nz, tx, ty, C.nozzleSpeed * dt);
    nz.on = true; nz.docked = false;
  } else {
    nz.on = false;
    if (!nz.docked) {
      const d = dockPos(S, p.id);
      if (moveToward(nz, d.x, d.y, C.retractSpeed * dt)) { nz.docked = true; ev(S, 'retract', { player: p.id }); }
    }
  }
  const sp = Math.hypot(nz.x - ox, nz.y - oy) / dt;
  nz.spd += (sp - nz.spd) * Math.min(1, dt * 12);
  const kv = Math.min(1, dt * 30); nz.vx += ((nz.x - ox) / dt - nz.vx) * kv; nz.vy += ((nz.y - oy) / dt - nz.vy) * kv;   // quick-following velocity, for the yank
  const sg = on ? clamp(nz.spd / C.surgeRef, 0, 1) * C.surgeMax : 0;
  p.surge += (sg - p.surge) * Math.min(1, dt * (sg > p.surge ? 14 : 4));
  p.wantSuck = !!inp.suck && on;
}
function moveToward(o, tx, ty, maxd) {
  const dx = tx - o.x, dy = ty - o.y, d = Math.hypot(dx, dy);
  if (d <= maxd) { o.x = tx; o.y = ty; return true; }
  o.x += dx / d * maxd; o.y += dy / d * maxd; return false;
}

/* ---- vacuum tug of war ---- */
function late(S) { const C = CONFIG; return C.lateFrom ? clamp(1 - (S.t - C.lateFrom) / C.lateOver, 0, 1) : 1; }   // 1 early in a round, easing to 0
function suction(S, dt) {
  const C = CONFIG, pulls = [];
  for (const b of S.balls) if (b.state === POOL) { b.nPull = 0; b.mask = 0; b.fx = 0; b.fy = 0; b._m1 = 0; b._m2 = 0; }
  for (const p of S.players) {
    p.puff = Math.max(0, p.puff - dt); p.popCool = Math.max(0, p.popCool - dt); p.suckF = 0;
    if (!p.wantSuck) { p.target = -1; p.lockT = 0; p.locked = false; p.fullTarget = -1; continue; }
    if (p.popCool > 0) { p.target = -1; continue; }
    let cur = p.target >= 0 ? S.balls[p.target] : null;
    if (cur && cur.state !== POOL) { cur = null; p.lockT = 0; p.locked = false; }
    if (cur && p.locked) {
      if (Math.hypot(cur.x - p.noz.x, cur.y - p.noz.y) > C.lockBreak) { cur = null; p.lockT = 0; p.locked = false; }
    }
    if (!(cur && p.locked)) {
      let best = null, bs = 1e9;
      for (const b of S.balls) {
        if (b.state !== POOL) continue;
        const d = Math.hypot(b.x - p.noz.x, b.y - p.noz.y); if (d > C.suckRange) continue;
        let s = d + (canTake(p, b) ? 0 : C.fullPenalty); if (b === cur) s -= C.switchMargin;
        if (s < bs) { bs = s; best = b; }
      }
      if (best !== cur) { cur = best; p.lockT = 0; p.locked = false; }
    }
    if (!cur) { p.target = -1; p.fullTarget = -1; continue; }
    if (!canTake(p, cur)) { // needed tube is full: weak puff, attracts nothing
      p.target = -1; p.lockT = 0;
      if (p.fullTarget !== cur.id) { p.fullTarget = cur.id; p.puff = C.puffTime; ev(S, 'full', { player: p.id, color: cur.color, ammo: isAmmo(cur) }); }
      continue;
    }
    p.fullTarget = -1; p.target = cur.id;
    p.lockT += dt; if (!p.locked && p.lockT >= C.lockTime) { p.locked = true; ev(S, 'lock', { player: p.id, ball: cur.id }); }
    const d = Math.hypot(cur.x - p.noz.x, cur.y - p.noz.y);
    const F = lerp(C.closeMin, 1, clamp(1 - d / C.suckRange, 0, 1)) * (1 + p.surge);
    p.suckF = F; cur.nPull++; cur.mask |= 1 << p.id; if (F > cur._m1) { cur._m2 = cur._m1; cur._m1 = F; } else if (F > cur._m2) cur._m2 = F;
    pulls.push(p, cur, F, d);
  }
  let popB = null;
  for (let i = 0; i < pulls.length; i += 4) {
    const p = pulls[i], b = pulls[i + 1], F = pulls[i + 2], d = pulls[i + 3];
    if (!b.prog) b.prog = {};
    let drag = isAmmo(b) ? 1 : C.tubeDrag[Math.min(C.tubeDrag.length - 1, p.tubes[b.color].length + p.inc[b.color])] || 1;
    if (C.lateFrom && drag > 1) drag = 1 + (drag - 1) * late(S);   // a long round loosens its grip on the last ball, so it can't become a siege
    const boost = C.chain && p.chain > 1 ? 1 + C.chainBoost * (Math.min(p.chain, C.chainMax) - 1) : 1;
    const rate = (F - C.contest * (F >= b._m1 ? b._m2 : b._m1)) * boost / (C.suckTime * drag);   // only your strongest rival holds you back, so a crowd can never deadlock
    const pr = b.prog[p.id] = clamp((b.prog[p.id] || 0) + rate * dt, 0, 1);
    if (d > 0.01) { const a = C.tugAccel * F * pr * pr / d; b.fx += (p.noz.x - b.x) * a; b.fy += (p.noz.y - b.y) * a; }
    if (pr >= 1) (popB || (popB = [])).push(b);
    else if (C.yank && pr >= C.yankAt && d > 0.01 && !b._yank) { // a sharp tug away from a ball that is already giving way snaps it off
      const away = -((b.x - p.noz.x) * p.noz.vx + (b.y - p.noz.y) * p.noz.vy) / d;
      if (away >= C.yankSpeed) { let top = true; for (const k in b.prog) if (+k !== p.id && b.prog[k] > pr) top = false; if (top) { b._yank = p.id + 1; (popB || (popB = [])).push(b); } }
    }
  }
  for (const b of S.balls) {
    if (b.state !== POOL) continue;
    b.strain = 0; b.puller = -1;
    if (!b.prog) continue;
    let any = false;
    for (const k in b.prog) {
      if (!(b.mask & (1 << k))) { b.prog[k] -= C.progDecay * dt; if (b.prog[k] <= 0) { delete b.prog[k]; continue; } }
      any = true; if (b.prog[k] > b.strain) { b.strain = b.prog[k]; b.puller = +k; }
    }
    if (!any) b.prog = null;
  }
  if (popB) for (const b of popB) { if (b.state === POOL) pop(S, S.players[b._yank ? b._yank - 1 : b.puller], b, !!b._yank); b._yank = 0; }
}
function pop(S, p, b, snap) {
  const contested = b.nPull > 1;
  p.chain = p.chainT > 0 ? p.chain + 1 : 1; p.chainT = CONFIG.chainWindow;
  b.state = HOSE; b.owner = p.id; b.t = 0; b.px = b.x; b.py = b.y; b.prog = null; b.air = false; b.src = -1; b.strain = 0; b.nPull = 0;
  if (isAmmo(b)) p.inAmmo++; else p.inc[b.color]++;
  if (b.kind === 'knock' && p.superT > 0 && p.superKind) arm(S, b, p.superKind, p.id);   // Supercharge: the shell forms on its way down the hose
  for (const q of S.players) if (q.target === b.id) {
    q.target = -1; q.lockT = 0; q.locked = false; q.popCool = q === p ? 0.14 : 0.3;
    if (q !== p) ev(S, 'lost', { player: q.id, ball: b.id });
  }
  ev(S, 'pop', { player: p.id, ball: b.id, color: b.color, kind: b.kind, contested, snap: !!snap, chain: CONFIG.chain ? Math.min(p.chain, 9) : 0 });
}

function poolPhysics(S, dt) {
  const C = CONFIG, R = C.ballR, bs = S.balls, damp = Math.exp(-C.poolDamp * dt);
  const live = [];
  for (const b of bs) {
    if (b.state !== POOL) continue;
    b.vx += (-b.x * C.poolPull + b.fx) * dt; b.vy += (-b.y * C.poolPull + b.fy) * dt;
    b.vx *= damp; b.vy *= damp; b.x += b.vx * dt; b.y += b.vy * dt; live.push(b);
  }
  const D = R * 2, D2 = D * D;
  for (let it = 0; it < 2; it++) {
    for (let i = 0; i < live.length; i++) {
      const a = live[i];
      for (let j = i + 1; j < live.length; j++) {
        const b = live[j]; let dx = b.x - a.x, dy = b.y - a.y; const d2 = dx * dx + dy * dy;
        if (d2 >= D2) continue;
        let d = Math.sqrt(d2); if (d < 1e-4) { dx = 0.01; dy = 0; d = 0.01; }
        const nx = dx / d, ny = dy / d, o = (D - d) * 0.5;
        a.x -= nx * o; a.y -= ny * o; b.x += nx * o; b.y += ny * o;
        const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rv < 0) { const k = rv * 0.5; a.vx += nx * k; a.vy += ny * k; b.vx -= nx * k; b.vy -= ny * k; }
      }
      const m = Math.hypot(a.x, a.y), lim = S.poolR - R;
      if (m > lim) { const nx = a.x / m, ny = a.y / m; a.x = nx * lim; a.y = ny * lim; const vn = a.vx * nx + a.vy * ny; if (vn > 0) { a.vx -= vn * nx; a.vy -= vn * ny; } }
    }
  }
}

/* ---- balls in transit ---- */
function moveBalls(S, dt) {
  const C = CONFIG;
  for (const b of S.balls) {
    if (b.shell < 1 && isAmmo(b)) b.shell = Math.min(1, b.shell + dt / C.armAnim);
    if (b.bump > 0) b.bump = Math.max(0, b.bump - dt * 3.5);
    if (b.state === HOSE) {
      b.t += dt / C.hoseTime;
      if (b.t >= 1) deposit(S, S.players[b.owner], b);
    } else if (b.state === RET) {
      b.t += dt / C.returnTime;
      if (b.t >= 1) {
        b.state = POOL; b.x = b.lx; b.y = b.ly; const m = Math.hypot(b.x, b.y) || 1;
        b.vx = -b.x / m * 45; b.vy = -b.y / m * 45; b.sit = 0; b.owner = -1;
        ev(S, 'land', { ball: b.id, color: b.color });
        if (b.kind === 'plain' && rnd(S) < C.armOnReturn && poolAmmoRoom(S)) b.armIn = 0.3 + rnd(S) * 0.6;
      }
    }
  }
}
function deposit(S, p, b) {
  b.t = 1; let count;
  if (isAmmo(b)) { p.inAmmo--; p.ammo.push(b.id); b.state = AMMO; count = p.ammo.length; }
  else { p.inc[b.color]--; p.tubes[b.color].push(b.id); b.state = TUBE; count = p.tubes[b.color].length; }
  S.lastAct = S.t;
  ev(S, 'deposit', { player: p.id, color: b.color, ammo: isAmmo(b), kind: b.kind, count });
  if (!isAmmo(b) && count >= CONFIG.tubeCap) win(S, p);
}
/* a tube is full. With tubesToWin > 1 it is a point: the tube empties back into the pool and play goes on */
function win(S, p) {
  if (S.phase !== 'play') return;
  if (++p.stars < CONFIG.tubesToWin) {
    for (let c = 0; c < CONFIG.colors; c++) if (p.tubes[c].length >= CONFIG.tubeCap) { ev(S, 'cash', { player: p.id, color: c, count: p.stars }); while (p.tubes[c].length) spill(S, p, c); }
    S.lastAct = S.t; return;
  }
  S.phase = 'over'; S.winner = p.id; ev(S, 'win', { player: p.id }); }
/* send a ball flying back to the pool. start point = between players src and src2 (srcU 0..1) */
function toPool(S, b, src, src2, srcU) {
  b.state = RET; b.t = 0; b.owner = -1; b.src = src; b.src2 = src2 === undefined ? src : src2; b.srcU = srcU || 0; b.prog = null;
  const a = seatAngle(S, src) + (rnd(S) - 0.5) * 2.2, r = S.poolR * (0.15 + 0.5 * rnd(S));
  b.lx = Math.cos(a) * r; b.ly = Math.sin(a) * r;
}
function spill(S, p, c) { // top ball of tube c flies back to the pool; returns ball or null
  if (!p.tubes[c].length) return null;
  const b = S.balls[p.tubes[c].pop()]; b.kind = 'plain'; b.shell = 0; toPool(S, b, p.id); return b;
}
function fullestTube(S, p) {
  let best = -1, n = 0;
  for (let c = 0; c < CONFIG.colors; c++) { const l = p.tubes[c].length; if (l > n || (l === n && l > 0 && rnd(S) < 0.5)) { n = l; best = c; } }
  return best;
}

/* ---- cannon ---- */
function loadedShot(S, p) { // what the cannon would fire next (also used by the view for skins)
  if (p.loaded) return { card: p.loaded, kind: 'card', color: -1, to: -1, ball: -1 };
  if (p.ammo.length) { const b = S.balls[p.ammo[0]]; return { card: null, kind: b.kind, color: b.color, to: b.to, ball: b.id }; }
  return null;
}
function fire(S, p) {
  const C = CONFIG, L = loadedShot(S, p);
  if (!L || p.cool > 0 || p.aim < 0 || p.aim === p.id || p.aim >= S.n) { ev(S, 'dry', { player: p.id, why: !L ? 'empty' : p.cool > 0 ? 'cool' : 'aim' }); return; }
  const pw = L.card ? null : POWERS[L.kind];
  const sh = { id: S.shotSeq++, from: p.id, to: p.aim, ball: L.ball, kind: L.kind, card: L.card, color: L.color, toColor: L.to, t: 0,
    dur: L.card ? C.cardShotTime : C.shotTime / (pw ? pw.speed : 1), refl: false, piece: false, split: pw && pw.split ? pw.split : 0, o1: -1, o2: -1, oU: 0 };
  if (L.card) p.loaded = null; else { p.ammo.shift(); S.balls[L.ball].state = SHOT; }
  p.cool = C.fireCooldown; S.lastAct = S.t; credit(S, p);
  S.shots.push(sh);
  if (!sh.split) threaten(S, S.players[sh.to]);
  ev(S, 'fire', { from: p.id, to: sh.to, kind: sh.kind, card: sh.card, color: sh.color, toColor: sh.toColor, shot: sh.id });
}
function threaten(S, T) { // being shot at fills the mirror meter
  if (T.mirror > 0) return;
  T.meter += CONFIG.meterPerShot;
  if (T.meter >= 1) { T.meter = 0; T.mirror = CONFIG.mirrorTime; ev(S, 'mirrorReady', { player: T.id }); }
}
function credit(S, p) {
  if (!CONFIG.cardsOn) return;
  if (++p.credit >= CONFIG.cardEarn) { p.credit = 0; if (p.draws < CONFIG.maxDraws) { p.draws++; ev(S, 'drawReady', { player: p.id }); } }
}
function stepShots(S, dt) {
  for (let i = S.shots.length - 1; i >= 0; i--) {
    const sh = S.shots[i]; sh.t += dt / sh.dur;
    if (sh.split && sh.t >= CONFIG.splitAt) { S.shots.splice(i, 1); splitShot(S, sh); continue; }
    if (sh.t >= 1) { S.shots.splice(i, 1); resolveShot(S, sh); }
  }
}
function splitShot(S, sh) { // breaks in mid-air: pieces are temporary, the one real ball goes home plain
  const others = []; for (const q of S.players) if (q.id !== sh.from) others.push(q.id);
  for (let i = others.length - 1; i > 0; i--) { const j = (rnd(S) * (i + 1)) | 0; const t = others[i]; others[i] = others[j]; others[j] = t; }
  const k = Math.min(sh.split, others.length), targets = others.slice(0, k);
  for (const to of targets) {
    S.shots.push({ id: S.shotSeq++, from: sh.from, to, ball: -1, kind: 'knock', card: null, color: sh.color, toColor: -1, t: 0,
      dur: CONFIG.splitPieceTime, refl: false, piece: true, split: 0, o1: sh.from, o2: sh.to, oU: sh.t });
    threaten(S, S.players[to]);
  }
  ev(S, 'split', { from: sh.from, to: sh.to, u: sh.t, color: sh.color, targets });
  const b = S.balls[sh.ball]; b.kind = 'plain'; b.shell = 0; b.to = -1; toPool(S, b, sh.from, sh.to, sh.t);
}
function resolveShot(S, sh) {
  const T = S.players[sh.to], C = CONFIG;
  if (T.shield) {
    const phi = frontAngle(S.n, T.id, sh.from);
    if (T.mirror > 0 && !sh.refl) {
      credit(S, T);
      S.shots.push({ id: S.shotSeq++, from: T.id, to: sh.from, ball: sh.ball, kind: sh.kind, card: sh.card, color: sh.color, toColor: sh.toColor, t: 0,
        dur: sh.dur * 0.75, refl: true, piece: sh.piece, split: 0, o1: -1, o2: -1, oU: 0 });
      ev(S, 'mirror', { player: T.id, from: sh.from, shot: sh.id }); return;
    }
    if (T.mirror > 0 || Math.abs(phi - T.shieldAim) <= C.shieldArc * Math.PI / 2) {
      credit(S, T); ev(S, 'block', { player: T.id, from: sh.from, card: sh.card, kind: sh.kind, color: sh.color, piece: sh.piece });
      spend(S, sh, T.id); return;
    }
  }
  const eff = sh.card ? CARDS[sh.card].effect : POWERS[sh.kind].effect;
  S._hitN = 0; S._gainN = 0;
  const dud = !HIT_EFFECTS[eff](S, sh, T, S.players[sh.from]);
  ev(S, 'hit', { target: T.id, from: sh.from, kind: sh.kind, card: sh.card, color: sh.color, toColor: sh.toColor, dud, piece: sh.piece, refl: sh.refl, n: S._hitN || 0, gain: S._gainN || 0 });
  spend(S, sh, T.id);
}
function spend(S, sh, at) { if (sh.ball >= 0) { const b = S.balls[sh.ball]; b.kind = 'plain'; b.shell = 0; b.to = -1; toPool(S, b, at); } }

/* effects of something hitting player T. return false for a dud. */
const HIT_EFFECTS = {
  /* A ball you knock loose is yours: it flies to your tube of that colour (and can win you the round).
     Only if that tube has no room does it drop back to the pool. sh.from is whoever sent the shot on its way,
     so a mirrored shot pays the player who mirrored it, and each split piece pays the original shooter. */
  knock(S, sh, T, shooter) {
    const hits = sh.piece ? 1 : POWERS[sh.kind].hits; let n = 0, g = 0;
    for (let i = 0; i < hits && T.tubes[sh.color].length; i++) {
      const b = S.balls[T.tubes[sh.color].pop()]; b.kind = 'plain'; b.shell = 0; n++;
      if (shooter && shooter !== T && canTake(shooter, b)) { flyTo(S, b, shooter, T.id); g++; } else toPool(S, b, T.id);
    }
    S._hitN = n; S._gainN = g;
    return n > 0;
  },
  recolor(S, sh, T) { // one of the target's FROM balls (the shot's own colour) becomes the TO colour
    const from = sh.color, to = sh.toColor;
    if (to < 0 || to === from || !T.tubes[from].length) return false;
    let total = 0; for (const b of S.balls) if (b.color === from) total++;
    if (total <= CONFIG.minColorTotal) return false;       // never repaint a colour out of winnable supply
    const b = S.balls[T.tubes[from].pop()];
    b.color = to;
    if (T.tubes[to].length + T.inc[to] >= CONFIG.tubeCap) { // no room: it pops back to the middle as a plain TO ball
      toPool(S, b, T.id); ev(S, 'recolor', { target: T.id, from, color: to, count: -1 }); return true;
    }
    T.tubes[to].push(b.id);
    ev(S, 'recolor', { target: T.id, from, color: to, count: T.tubes[to].length });
    if (T.tubes[to].length >= CONFIG.tubeCap) win(S, T);
    return true;
  },
  backfire(S, sh, T) {
    const c = fullestTube(S, T); if (c < 0) return false;
    const ids = T.tubes[c].splice(0);
    for (const id of ids) {
      const b = S.balls[id];
      if (T.ammo.length + T.inAmmo < CONFIG.ammoCap) { b.kind = 'knock'; b.shell = 0; b.state = AMMO; T.ammo.push(id); }
      else { b.kind = 'plain'; toPool(S, b, T.id); }
    }
    S._hitN = ids.length; ev(S, 'backfire', { target: T.id, color: c, n: ids.length });
    return true;
  },
  /* Abduct: the claw empties the target's fullest tube back into the pool (plain). The thrower gains nothing.
     Different from Backfire, which turns that tube into the target's own ammo. */
  abduct(S, sh, T, shooter) {
    const c = fullestTube(S, T); if (c < 0) return false;
    let n = 0; while (spill(S, T, c)) n++;
    S._hitN = n; ev(S, 'abduct', { target: T.id, to: shooter.id, color: c, n });
    return true;
  },
  /* The earlier Abduct (steal one ball from the fullest tube). To go back: set CARDS.abduct.effect to 'abductSteal'. */
  abductSteal(S, sh, T, shooter) {
    const c = fullestTube(S, T); if (c < 0) return false;
    const b = S.balls[T.tubes[c].pop()];
    if (canTake(shooter, b)) flyTo(S, b, shooter, T.id); else toPool(S, b, T.id);
    S._hitN = 1; ev(S, 'abduct', { target: T.id, to: shooter.id, color: c, n: 1, steal: true });
    return true;
  },
};

/* ---- cards ---- */
function rollGlobal(S, card) { return card.global > 0 && rnd(S) < card.global; }
function drawCard(S, p) {
  if (p.draws <= 0 || p.cards.length >= CONFIG.maxHand) return;
  p.draws--;
  const name = pickWeighted(S, CARDS), card = CARDS[name];
  if (card.bad) { const global = rollGlobal(S, card); ev(S, 'draw', { player: p.id, card: name, bad: true, global }); PLAY_EFFECTS[card.effect](S, p, global); }
  else { p.cards.push(name); ev(S, 'draw', { player: p.id, card: name, bad: false, global: false }); }
}
function playCard(S, p, idx) {
  if (idx < 0 || idx >= p.cards.length) return;
  const name = p.cards[idx], card = CARDS[name];
  if (card.tossed) {
    if (p.loaded) return;                       // only one card in the cannon at a time
    p.cards.splice(idx, 1); p.loaded = name; ev(S, 'load', { player: p.id, card: name });
  } else {
    p.cards.splice(idx, 1); S.lastAct = S.t;
    const global = rollGlobal(S, card);         // nobody knows beforehand
    ev(S, 'card', { player: p.id, card: name, global });
    PLAY_EFFECTS[card.effect](S, p, global);
  }
}
/* fly a ball to a player's tube through the air (abduct, shuffle). from = player id or -1 for "from the pool" */
function flyTo(S, b, p, from) {
  if (b.state === POOL) { b.px = b.x; b.py = b.y; }
  b.state = HOSE; b.owner = p.id; b.src = from; b.air = true; b.t = 0; b.prog = null; p.inc[b.color]++;
}
const PLAY_EFFECTS = {
  surge(S, p) { // every plain pool ball of the most common colour powers up
    const cnt = []; for (let c = 0; c < CONFIG.colors; c++) cnt.push(0);
    for (const b of S.balls) if (b.state === POOL && b.kind === 'plain') cnt[b.color] += 1 + rnd(S) * 0.01;
    let c = 0; for (let k = 1; k < cnt.length; k++) if (cnt[k] > cnt[c]) c = k;
    for (const b of S.balls) if (b.state === POOL && b.kind === 'plain' && b.color === c) { b.armIn = 0.05 + rnd(S) * 0.7; b.armKind = pickWeighted(S, POWERS); }
    ev(S, 'surge', { player: p.id, color: c });
  },
  /* normal: your balls are traded for the same number of random plain pool balls.
     global: everyone's balls are pooled and redealt, each keeping their count.
     A deal that fills a tube wins; if several fill at once a seeded coin toss picks the winner and
     the others' filling ball drops back to the pool. */
  shuffle(S, p, global) {
    if (!global) {
      const avail = []; for (const b of S.balls) if (b.state === POOL && b.kind === 'plain' && !b.prog) avail.push(b);
      for (let i = avail.length - 1; i > 0; i--) { const j = (rnd(S) * (i + 1)) | 0; const t = avail[i]; avail[i] = avail[j]; avail[j] = t; }
      let mine = 0; for (const t of p.tubes) mine += t.length;
      const n = Math.min(mine, avail.length); let out = 0;
      for (let c = 0; c < CONFIG.colors && out < n; c++) while (out < n && spill(S, p, c)) out++;
      let got = 0;
      for (const b of avail) { if (got >= out) break; if (p.tubes[b.color].length + p.inc[b.color] < CONFIG.tubeCap) { flyTo(S, b, p, -1); got++; } }
      ev(S, 'shuffle', { player: p.id, global: false, n: got });
      return;
    }
    const all = [], counts = [];
    for (const q of S.players) { let n = 0; for (const t of q.tubes) { n += t.length; while (t.length) all.push(t.pop()); } counts.push(n); }
    for (let i = all.length - 1; i > 0; i--) { const j = (rnd(S) * (i + 1)) | 0; const t = all[i]; all[i] = all[j]; all[j] = t; }
    const filled = [];
    for (const q of S.players) for (let k = 0; k < counts[q.id]; k++) {
      const b = S.balls[all.pop()];
      if (q.tubes[b.color].length + q.inc[b.color] < CONFIG.tubeCap) { q.tubes[b.color].push(b.id); b.owner = q.id; b.state = TUBE; if (q.tubes[b.color].length >= CONFIG.tubeCap) filled.push([q, b.color]); }
      else toPool(S, b, q.id);
    }
    ev(S, 'shuffle', { player: p.id, global: true });
    if (filled.length) {
      const w = filled[(rnd(S) * filled.length) | 0];
      for (const f of filled) if (f[0] !== w[0]) spill(S, f[0], f[1]);
      win(S, w[0]);
    }
  },
  supercharge(S, p, global) { // for a while, every normal ammo ball sucked up gains one rolled power
    const kind = pickWeighted(S, POWERS, (pw, k) => k !== 'knock');
    for (const q of S.players) if (global || q === p) { q.superT = CONFIG.superTime; q.superKind = kind; }
    ev(S, 'supercharge', { player: p.id, global: !!global, kind });
  },
  wipeout(S, p, global) {
    for (const q of S.players) if (global || q === p) {
      for (let c = 0; c < CONFIG.colors; c++) while (spill(S, q, c));
      while (q.ammo.length) { const b = S.balls[q.ammo.pop()]; b.kind = 'plain'; b.shell = 0; b.to = -1; toPool(S, b, q.id); }
    }
    ev(S, 'wipeout', { player: p.id, global: !!global });
  },
};

/* ---- pool balls gaining powers ---- */
function poolAmmoRoom(S) {
  let pool = 0, am = 0;
  for (const b of S.balls) if (b.state === POOL) { pool++; if (isAmmo(b) || b.armIn > 0) am++; }
  return am < CONFIG.poolAmmoMaxFrac * pool + 1;
}
function arm(S, b, kind, byPlayer) {
  b.kind = kind; b.shell = 0; b.bump = byPlayer === undefined ? 1 : 0; b.armIn = 0; b.armKind = null; b.life = CONFIG.armLife * (0.7 + 0.6 * rnd(S));
  b.to = POWERS[kind].toColor ? (b.color + 1 + ((rnd(S) * (CONFIG.colors - 1)) | 0)) % CONFIG.colors : -1;
  ev(S, 'arm', { ball: b.id, kind, color: b.color, to: b.to, player: byPlayer === undefined ? -1 : byPlayer });
}
function arming(S, dt) {
  const C = CONFIG;
  for (const b of S.balls) {
    if (b.state !== POOL) continue;
    b.sit += dt;
    if (b.kind !== 'plain' && !b.prog && (b.life -= dt) <= 0) { b.kind = 'plain'; b.shell = 0; b.to = -1; b.sit = 0; ev(S, 'disarm', { ball: b.id }); }
    if (b.armIn > 0) { b.armIn -= dt; if (b.armIn <= 0) { if (b.kind === 'plain') arm(S, b, b.armKind || armPick(S)); b.armIn = 0; } }
  }
  S.armAcc += dt * (C.armBasePerSec + C.armPerPlayerPerSec * S.n);
  while (S.armAcc >= 1) {
    S.armAcc -= 1;
    if (!poolAmmoRoom(S)) continue;
    const c = []; for (const b of S.balls) if (b.state === POOL && b.kind === 'plain' && b.armIn <= 0 && b.sit > C.armMinSit && !b.prog) c.push(b);
    if (c.length) arm(S, c[(rnd(S) * c.length) | 0], armPick(S));
  }
}
function armPick(S) { return CONFIG.onlyKnock || CONFIG.powersAfter > 0 && S.t < CONFIG.powersAfter ? 'knock' : pickWeighted(S, POWERS); }   // a calm opening: only plain knocks at first
function quake(S) { // nothing has happened for a while: everyone drops a ball and it comes back charged
  let any = false;
  for (const p of S.players) { const c = fullestTube(S, p); if (c >= 0) { const b = spill(S, p, c); b.armIn = 0.6 + rnd(S); any = true; } }
  if (!any) for (const b of S.balls) if (b.state === POOL && b.kind === 'plain' && rnd(S) < 0.3) b.armIn = 0.2 + rnd(S);
  ev(S, 'quake', {});
}

/* conservation check used by tests and the debug panel */
function auditBalls(S) {
  const seen = new Set(); let err = null;
  const mark = (id, st) => { if (seen.has(id)) err = 'ball ' + id + ' twice'; seen.add(id); if (S.balls[id].state !== st) err = 'ball ' + id + ' state ' + S.balls[id].state + ' expected ' + st; };
  for (const p of S.players) {
    p.tubes.forEach((t, c) => { if (t.length > CONFIG.tubeCap) err = 'tube overfull'; for (const id of t) { mark(id, TUBE); if (S.balls[id].color !== c) err = 'wrong colour in tube'; if (S.balls[id].kind !== 'plain') err = 'ammo in colour tube'; } });
    if (p.ammo.length > CONFIG.ammoCap) err = 'ammo overfull';
    for (const id of p.ammo) mark(id, AMMO);
  }
  for (const sh of S.shots) if (sh.ball >= 0) mark(sh.ball, SHOT);
  for (const b of S.balls) if (b.state === POOL || b.state === HOSE || b.state === RET) { if (seen.has(b.id)) err = 'ball ' + b.id + ' also held'; seen.add(b.id); }
  if (seen.size !== S.balls.length) err = 'ball count ' + seen.size + ' of ' + S.balls.length;
  const per = []; for (const b of S.balls) per[b.color] = (per[b.color] || 0) + 1;
  for (let c = 0; c < CONFIG.colors; c++) if (!(per[c] >= CONFIG.minColorTotal)) err = 'colour ' + c + ' supply too low: ' + per[c];
  return err;
}

/* What one device is allowed to know. viewer = player index, or -1 for a spectator.
   Other players' hands become counts only (face-down), and the random seed is withheld.
   Loaded cards, played cards and wipeouts are public. The renderer and the bots read only this. */
function viewFor(S, viewer, noEvents) {
  const V = { t: S.t, n: S.n, phase: S.phase, winner: S.winner, poolR: S.poolR, balls: S.balls, shots: S.shots, viewer, players: [], events: null };
  for (const p of S.players) {
    const q = Object.assign({}, p);
    q.cardCount = p.cards.length;
    q.cards = p.id === viewer ? p.cards.slice() : [];
    V.players.push(q);
  }
  if (!noEvents) V.events = S.events.map(e => (e.type === 'draw' && e.player !== viewer && !e.bad) ? { type: 'draw', player: e.player, card: null, bad: false } : e);
  return V;
}
