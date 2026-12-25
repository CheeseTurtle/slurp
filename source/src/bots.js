/* ============================================================
   3. ROOMS — lobby seats, waiting line and round hand-over as pure functions.
   A room holds everything for one table (seats, queue, round, seed); several can coexist.
   Nothing here touches the DOM or the network.
   ============================================================ */
const BOT_NAMES = ['Pip', 'Mo', 'Juno', 'Bix', 'Olli', 'Kiki', 'Fenn', 'Zuzu', 'Rook', 'Dot', 'Wim', 'Tavi'];
function makeRoom(id, seed, max) {
  return { id, seed: (seed | 0) || 1, max: max || CONFIG.maxPlayers, seats: [], queue: [], watchers: [], seq: 0,
    phase: 'lobby', round: 0, session: null, choices: {}, countdown: 0 };
}
const normName = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, CONFIG.nameMax).trim();
const nameKey = s => normName(s).toLowerCase();
function nameHolder(R, name, exceptId) {
  const k = nameKey(name);
  for (const s of R.seats) if (s.id !== exceptId && nameKey(s.name) === k) return s;
  for (const s of R.queue) if (s.id !== exceptId && nameKey(s.name) === k) return s;
  for (const s of R.watchers) if (s.id !== exceptId && nameKey(s.name) === k) return s;
  return null;
}
function freeBotName(R, avoid) {
  const av = avoid ? nameKey(avoid) : null;
  for (const n of BOT_NAMES) if (nameKey(n) !== av && !nameHolder(R, n)) return n;
  let i = 2; while (nameHolder(R, 'Bot ' + i) || nameKey('Bot ' + i) === av) i++; return 'Bot ' + i;
}
/* Clean a person's name and reserve it. Returns null if another person has it. A bot holding it is quietly renamed. */
function claimName(R, name, exceptId) {
  let n = normName(name);
  if (!n) { n = CONFIG.defaultName; let i = 2, h; while ((h = nameHolder(R, n, exceptId)) && h.type === 'human') n = CONFIG.defaultName + ' ' + i++; }
  const h = nameHolder(R, n, exceptId);
  if (h) { if (h.type === 'human') return null; h.name = freeBotName(R, n); }
  return n;
}
function setName(R, id, name) {
  const s = R.seats.find(s => s.id === id) || R.queue.find(s => s.id === id) || R.watchers.find(s => s.id === id);
  if (!s || s.type !== 'human') return { ok: false, reason: 'seat' };
  const n = claimName(R, name, id);
  if (n === null) return { ok: false, reason: 'taken', name: s.name };
  s.name = n; return { ok: true, name: n };
}
/* Bots can only fill what is left of the table, and never wait in line. */
function addBot(R, level) {
  if (R.seats.length >= R.max) return null;
  const s = { id: ++R.seq, type: 'bot', name: freeBotName(R), level: BOT_LEVELS[level] ? level : 'normal', order: R.seq };
  R.seats.push(s); return s;
}
function newestBot(R) { let bot = null; for (const s of R.seats) if (s.type === 'bot' && (!bot || s.order > bot.order)) bot = s; return bot; }
function removeBot(R, id) { const i = R.seats.findIndex(s => s.id === id && s.type === 'bot'); if (i < 0 || R.phase === 'round') return false; R.seats.splice(i, 1); return true; }
function setBotLevel(R, id, level) { const s = R.seats.find(s => s.id === id); if (!s || s.type !== 'bot' || !BOT_LEVELS[level]) return false; s.level = level; return true; }
/* A person in a room is playing (R.seats), waiting in line (R.queue, and watching meanwhile) or only
   watching (R.watchers: never seated automatically). Names are unique across all three.
   joinHuman: a person arrives wanting to play. Between rounds they take a seat (the newest bot makes room
   if the table is full). During a round, or when every seat is a person, they join the waiting line. */
function joinHuman(R, name) {
  const n = claimName(R, name, -1);
  if (n === null) return { ok: false, reason: 'name' };
  return placePerson(R, { id: ++R.seq, type: 'human', name: n, level: null, order: R.seq });
}
function joinWatcher(R, name) { // arrives just to watch; takes no seat and no place in line
  const n = claimName(R, name, -1);
  if (n === null) return { ok: false, reason: 'name' };
  const s = { id: ++R.seq, type: 'human', name: n, level: null, order: R.seq };
  R.watchers.push(s); return { ok: true, seat: s };
}
function joinLine(R, id) { // a watcher decides to play: seat now if possible, else back of the line
  const i = R.watchers.findIndex(s => s.id === id); if (i < 0) return { ok: false, reason: 'seat' };
  return placePerson(R, R.watchers.splice(i, 1)[0]);
}
function leaveLine(R, id) { // stop waiting but keep watching
  const i = R.queue.findIndex(s => s.id === id); if (i < 0) return false;
  R.watchers.push(R.queue.splice(i, 1)[0]); return true;
}
function personState(R, id) {
  return R.seats.some(s => s.id === id && s.type === 'human') ? 'playing' : R.queue.some(s => s.id === id) ? 'waiting' : R.watchers.some(s => s.id === id) ? 'watching' : null;
}
function placePerson(R, s) {
  if (R.phase === 'lobby') {
    if (R.seats.length < R.max) { R.seats.push(s); return { ok: true, seat: s, queued: false, evicted: null }; }
    const bot = newestBot(R);
    if (bot) { R.seats.splice(R.seats.indexOf(bot), 1); R.seats.push(s); return { ok: true, seat: s, queued: false, evicted: bot }; }
  }
  R.queue.push(s); return { ok: true, seat: s, queued: true, evicted: null };
}
/* Seat people from the waiting line in order; whoever does not fit keeps their place. Not during a round. */
function seatQueued(R) {
  const seated = [];
  while (R.phase !== 'round' && R.queue.length) {
    if (R.seats.length >= R.max) { const bot = newestBot(R); if (!bot) break; R.seats.splice(R.seats.indexOf(bot), 1); }
    const s = R.queue.shift(); R.seats.push(s); seated.push(s);
  }
  return seated;
}
function botTakesSeat(R, i) { // a fresh bot sits in seat i (also takes over the controls mid-round)
  const old = R.seats[i], s = { id: ++R.seq, type: 'bot', name: freeBotName(R), level: 'normal', order: R.seq };
  R.seats[i] = s;
  if (R.phase === 'round' && R.session) { const k = R.session.seatIds.indexOf(old.id); if (k >= 0) { R.session.seatIds[k] = s.id; seatToBot(R.session, k, s.level, s.name); } }
  return s;
}
/* Step down but stay to watch (not in line). Mid-round a bot plays on in your seat. */
function giveUpSeat(R, id) {
  const i = R.seats.findIndex(s => s.id === id && s.type === 'human'); if (i < 0) return null;
  const me = R.seats[i]; delete R.choices[id];
  const bot = botTakesSeat(R, i); R.watchers.push(me); return bot;
}
/* Someone leaves. Mid-round a bot takes over their seat; otherwise the seat (or queue place) is freed. */
function leaveRoom(R, id) {
  const qi = R.queue.findIndex(s => s.id === id); if (qi >= 0) { R.queue.splice(qi, 1); return true; }
  const wi = R.watchers.findIndex(s => s.id === id); if (wi >= 0) { R.watchers.splice(wi, 1); return true; }
  const i = R.seats.findIndex(s => s.id === id); if (i < 0) return false;
  if (R.phase === 'round') { if (R.seats[i].type === 'human') botTakesSeat(R, i); else return false; }
  else { R.seats.splice(i, 1); delete R.choices[id]; }
  return true;
}
function humanCount(R) { let n = 0; for (const s of R.seats) if (s.type === 'human') n++; return n; }
function canStart(R) { return R.phase !== 'round' && R.seats.length >= CONFIG.minPlayers && R.seats.length <= R.max; }
function startRound(R) {
  if (!canStart(R)) return null;
  R.round++; R.choices = {}; R.session = makeSession(R.seats, R.seed + R.round * 7919); R.phase = 'round';
  return R.session;
}
/* After a round: everyone answers 'again' or 'giveup' before the countdown ends. */
function finishRound(R) { R.phase = 'results'; R.choices = {}; R.countdown = CONFIG.resultsCountdown; }
function choose(R, id, choice) {
  const s = R.seats.find(s => s.id === id);
  if (R.phase !== 'results' || !s || s.type !== 'human' || (choice !== 'again' && choice !== 'giveup')) return false;
  R.choices[id] = choice; return true;
}
function allAnswered(R) { for (const s of R.seats) if (s.type === 'human' && !R.choices[s.id]) return false; return true; }
/* Apply the answers: no answer counts as giving up, and giving up makes you a watcher (not in line).
   A given-up seat goes to the next person in line, or to a bot. Then the rest of the line is seated.
   Leaves the room in 'lobby' phase, ready for startRound. Returns swaps for the seat animation. */
function resolveResults(R) {
  const gaveUp = [], swaps = [];
  R.phase = 'lobby';
  for (let i = 0; i < R.seats.length; i++) {
    const s = R.seats[i];
    if (s.type !== 'human' || R.choices[s.id] === 'again') continue;
    gaveUp.push(s.id); R.watchers.push(s);
    if (R.queue.length) R.seats[i] = R.queue.shift(); else botTakesSeat(R, i);
    swaps.push({ seat: i, out: s.id, in: R.seats[i].id });
  }
  const seated = seatQueued(R);
  R.choices = {};
  return { gaveUp, seated, swaps, humans: humanCount(R) };
}

/* A running round: sim state + who controls each seat. A seat can switch between human and bot mid-round. */
function makeSession(seats, seed) {
  const state = createGame({ seed, players: seats.map(s => ({ name: s.name, ctrl: s.type })) });
  const brains = seats.map((s, i) => s.type === 'bot' ? makeBot(s.level, (seed | 0) * 31 + i * 977 + 5) : null);
  return { state, brains, seatIds: seats.map(s => s.id) };
}
function seatToBot(sess, pid, level, name) {
  const p = sess.state.players[pid]; p.ctrl = 'bot'; if (name) p.name = name;
  sess.brains[pid] = makeBot(level || 'normal', sess.state.seed + pid * 131);
}
function seatToHuman(sess, pid, name) { const p = sess.state.players[pid]; p.ctrl = 'human'; if (name) p.name = name; sess.brains[pid] = null; }
function sessionInputs(sess, humanInputs, dt) {
  const out = [];
  for (let i = 0; i < sess.state.n; i++) out.push(sess.brains[i] ? botInput(viewFor(sess.state, i, true), i, sess.brains[i], dt) : (humanInputs && humanInputs[i]) || EMPTY_INPUT);
  return out;
}

/* ============================================================
   4. BOTS — produce exactly the same input messages a person would
   ============================================================ */
const BOT_LEVELS = {
  /* speed = nozzle units/s, pause = seconds of dawdling between balls, block = chance to even try a shield,
     aimErr = shield aim scatter (rad), fireDelay = seconds between shots, contest = taste for tug of war,
     smart = how well targets and balls are judged, cards = card tempo, focus = how stubbornly it sticks to one
     colour, guard = how reliably it turns on whoever is about to win (gd), ammoEarly = appetite for ammo before
     anyone is a threat (1 = grab it all), firePull = seconds spent on a plunger pull. */
  easy:   { speed: 45,  pause: 6.2, block: 0.08, aimErr: 0.55, wiggle: 0,   fireDelay: 3.2, contest: 0.1, smart: 0.3, cards: 0.4, focus: 0.9, guard: 0.7, ammoEarly: 0.8, firePull: 0.8 },
  normal: { speed: 68,  pause: 5.6, block: 0.30, aimErr: 0.36, wiggle: 0.5, fireDelay: 2.0, contest: 0.3, smart: 0.6, cards: 0.7, focus: 0.9, guard: 0.75, ammoEarly: 0.5, firePull: 0.55 },
  hard:   { speed: 95,  pause: 3.4, block: 0.45, aimErr: 0.20, wiggle: 1,   fireDelay: 1.2, contest: 0.5, smart: 0.9, cards: 1.0, focus: 1,   guard: 0.95, ammoEarly: 0.4, firePull: 0.4 },
};
function makeBot(level, seed) {
  return { level: BOT_LEVELS[level] ? level : 'normal', seed: seed | 0 || 7, tgt: -1, think: 0, wait: 0.6 + (Math.abs(seed) % 10) / 8,
    nx: 0, ny: 0, nzOn: false, fire: null, fireWait: 2, hold: 0, plans: {}, cardT: 3, wig: 0, alert: 0 };
}
function botInput(S, pid, B, dt) {
  const p = S.players[pid], L = BOT_LEVELS[B.level], C = CONFIG;
  const br = () => rnd(B);
  /* guard in effect: a crowd needs fewer guards each, and everyone tires as a round drags on so it always ends */
  const tire = clamp((S.t - C.botGuardTire) / C.botGuardTire, 0, 2);
  const gd = L.guard * Math.min(1, C.botGuardCrowd / (S.n - 1)) * clamp(1 - tire, 0.15, 1);
  const inp = { nz: null, suck: false, shield: false, shieldAim: p.shieldAim, pull: 0, aim: p.aim, card: -1, draw: false, unload: false };
  if (S.phase !== 'play') return inp;
  let myMax = 0; for (const t of p.tubes) myMax = Math.max(myMax, t.length);
  let lead = -1, leadMax = -1;
  for (const q of S.players) { if (q.id === pid) continue; for (const t of q.tubes) if (t.length > leadMax) { leadMax = t.length; lead = q.id; } }

  // --- somebody is one ball from winning: with luck this bot notices, drops what it was doing and turns on them
  if (leadMax >= C.tubeCap - 1) { if (!B.alert) { B.alert = br() < gd ? 2 : 1; if (B.alert === 2) { const r = 0.25 + br() * 0.5; B.wait = Math.min(B.wait, r); B.think = Math.min(B.think, r); B.fireWait = Math.min(B.fireWait, r + br() * 0.6); } } }
  else B.alert = 0;

  // --- shield: decide once per incoming shot, imperfectly
  let aimAt = null, any = false;
  for (const sh of S.shots) {
    if (sh.to !== pid) continue; any = true;
    let pl = B.plans[sh.id];
    if (pl === undefined) {
      let prob = Math.min(1, (p.mirror > 0 ? L.block + 0.12 : L.block) * (sh.dur > C.shotTime * 1.3 ? 1.3 : 1));
      if (!sh.card && sh.kind !== 'recolor' && sh.color >= 0 && p.tubes[sh.color].length && S.players[sh.from].tubes[sh.color].length >= C.tubeCap - 1) prob = Math.max(prob, 0.3 + 0.65 * gd);   // this knock would hand them the round: guard it
      pl = B.plans[sh.id] = br() < prob ? { aim: frontAngle(S.n, pid, sh.from) + (br() + br() + br() - 1.5) * L.aimErr * 1.4, lead: 0.28 + br() * 0.35 } : null;
    }
    if (pl && (1 - sh.t) * sh.dur < pl.lead) aimAt = pl.aim;
  }
  if (!any) B.plans = {};
  if (aimAt !== null) { inp.shield = true; inp.shieldAim = aimAt; B.fire = null; return inp; }

  // --- cards, at human-ish intervals
  B.cardT -= dt;
  if (B.cardT <= 0) {
    B.cardT = (2 + br() * 4) / L.cards;
    if (p.draws > 0 && p.cards.length < C.maxHand && br() < (myMax >= 4 ? 0.05 : myMax === 3 ? 0.3 : 0.8)) { inp.draw = true; }
    else for (let i = 0; i < p.cards.length; i++) {
      const c = p.cards[i]; let go = false;
      if (c === 'backfire') go = !p.loaded && leadMax >= 3;
      else if (c === 'abduct') go = !p.loaded && leadMax >= 3;
      else if (c === 'surge') go = (p.ammo.length === 0 && leadMax >= 3) || br() < 0.12;
      else if (c === 'shuffle') { let tot = 0; for (const t of p.tubes) tot += t.length; go = tot >= 2 && myMax <= 2 && (leadMax > myMax ? br() < 0.5 : tot >= 4 && br() < 0.25); } // a gamble worth taking when my balls are scattered and someone else is ahead
      else if (c === 'supercharge') { let am = 0; for (const b of S.balls) if (b.state === POOL && b.kind === 'knock') am++; go = p.superT <= 0 && am >= 2 && p.ammo.length < C.ammoCap; }
      if (go) { inp.card = i; break; }
    }
  }

  // --- cannon: pull, hesitate, release
  if (B.fire) {
    B.fire.t += dt; inp.aim = B.fire.target;
    if (B.fire.t < B.fire.dur) { inp.pull = Math.min(1, B.fire.t / (B.fire.dur * 0.7)) * B.fire.amt; return inp; }
    B.fire = null; B.fireWait = L.fireDelay * (0.5 + br()) * (leadMax >= 4 ? 1 - 0.6 * gd : 1) * (1 + tire); B.hold = 0; return inp;
  }
  B.fireWait -= dt;
  const Ld = loadedShot(S, p);
  if (Ld && B.fireWait <= 0 && p.cool <= 0) {
    const t = botTarget(S, p, Ld, L, B, br);
    if (t >= 0) B.fire = { t: 0, dur: L.firePull * (0.7 + br() * 0.6), target: t, amt: 0.45 + br() * 0.55 };
    else { B.hold += 0.7; B.fireWait = 0.7; }
  }

  // --- vacuum
  if (B.wait > 0) { B.wait -= dt; if (B.nzOn) inp.nz = { x: B.nx, y: B.ny }; return inp; }
  let tb = B.tgt >= 0 ? S.balls[B.tgt] : null;
  if (tb && (tb.state !== POOL || !canTake(p, tb))) {
    if (tb.state === HOSE && tb.owner === pid) { B.wait = L.pause * C.botPauseMul * (0.5 + br() * 1.1) * (B.alert === 2 ? 0.35 : 1); if (br() < 0.35) B.nzOn = false; }
    else B.wait = 0.15 + br() * 0.3;
    B.tgt = -1; if (B.nzOn) inp.nz = { x: B.nx, y: B.ny }; return inp;
  }
  B.think -= dt;
  if (!tb || B.think <= 0) {
    B.think = 0.5 + br() * 0.6;
    const ox = B.nzOn ? p.noz.x : dockPos(S, pid).x, oy = B.nzOn ? p.noz.y : dockPos(S, pid).y;
    let best = null, bv = -1e9;
    for (const b of S.balls) {
      if (b.state !== POOL || !canTake(p, b)) continue;
      if (L.noAmmo && isAmmo(b)) continue;   // test levels only: a bot that never touches ammo
      let op = 0, deny = 0; if (b.prog) for (const k in b.prog) if (+k !== pid) { op = Math.max(op, b.prog[k]); if (!isAmmo(b) && S.players[k].tubes[b.color].length >= C.tubeCap - 1) deny = 1; }
      if (op > (deny ? 0.9 : 0.55)) continue;
      let v;
      if (isAmmo(b)) { // ammo is worth most when its colour can actually hurt whoever is ahead
        v = (p.ammo.length + p.inAmmo === 0 ? 2.2 : p.ammo.length + p.inAmmo === 1 ? 1.5 : 1.0) + (p.superT > 0 && b.kind === 'knock' ? 2 : 0);
        let th = 0; for (const q of S.players) if (q.id !== pid) th = Math.max(th, q.tubes[b.color].length);
        if (th === 0) v *= L.ammoEarly * 0.5;                          // nobody holds this colour: nothing to knock
        else if (p.tubes[b.color].length + p.inc[b.color] < C.tubeCap) v += 0.4 + 0.9 * L.focus * p.tubes[b.color].length + (th < 3 ? L.ammoEarly - 1 : 0);   // a knock is also a ball for me
        else if (th < 3) v *= L.ammoEarly;
        v += th >= 4 ? 1.5 + 5 * gd : th === 3 ? 0.8 + 2.4 * gd : th === 2 ? 0.3 : -0.4;
      }
      else {
        v = 1 + 1.3 * L.focus * p.tubes[b.color].length;
        for (const q of S.players) if (q.id !== pid) { const ql = q.tubes[b.color].length; if (ql >= C.tubeCap - 1) v += 1 + 3 * gd; else if (ql === C.tubeCap - 2) v += gd; }   // deny the colour someone needs
      }
      if (deny) v += 5 * gd;          // that is their winning ball: fight for it
      else if (b.nPull > 0 && !(b.mask & (1 << pid))) v += br() < L.contest ? 0.8 : -1.5;
      if (b === tb) v += 0.8;
      v -= Math.hypot(b.x - ox, b.y - oy) * 0.02; v += br() * 1.6 * (1 - L.smart);
      if (v > bv) { bv = v; best = b; }
    }
    tb = best; B.tgt = tb ? tb.id : -1;
  }
  if (!tb) { B.nzOn = false; B.wait = 0.4; return inp; }
  if (!B.nzOn) { B.nzOn = true; B.nx = p.noz.x; B.ny = p.noz.y; }
  let gx = tb.x, gy = tb.y;
  if (tb.nPull > 1 && L.wiggle > 0) { B.wig += dt; const w = Math.sin(B.wig * 16) * 7 * L.wiggle; const a = seatAngle(S, pid); gx += Math.cos(a) * w; gy += Math.sin(a) * w; }
  const dd = Math.hypot(gx - B.nx, gy - B.ny), sp = L.speed * C.botSpeedMul * (dd > 45 ? 1.7 : 1) * dt;
  if (dd <= sp) { B.nx = gx; B.ny = gy; } else { B.nx += (gx - B.nx) / dd * sp; B.ny += (gy - B.ny) / dd * sp; }
  if (C.yank && L.wiggle > 0) { // the same tug a person makes: once the ball is giving way, jerk the nozzle back toward home
    const pr = tb.prog && tb.prog[pid] || 0;
    if (!(B.yk > 0) && p.target === tb.id && pr >= C.yankAt + 0.2 + (1 - L.smart) * 0.4 && pr < 0.97) B.yk = 0.2;
    if (B.yk > 0) { B.yk -= dt; const d0 = dockPos(S, pid), ax = d0.x - tb.x, ay = d0.y - tb.y, m = Math.hypot(ax, ay) || 1, v = C.yankSpeed * 1.6 * dt; B.nx += ax / m * v; B.ny += ay / m * v; inp.nz = { x: B.nx, y: B.ny }; inp.suck = true; return inp; }
  }
  inp.nz = { x: B.nx, y: B.ny };
  inp.suck = Math.hypot(tb.x - p.noz.x, tb.y - p.noz.y) < C.suckRange * 0.7;
  return inp;
}
/* Pick who to shoot, or -1 to keep holding. Worth = how much damage the shot does to someone who is ahead. */
function botTarget(S, p, Ld, L, B, br) {
  let best = -1, bv = -1e9, bw = 0; const c = Ld.color;
  let have = 0; if (c >= 0) for (const q of S.players) if (q.id !== p.id && q.tubes[c].length) have++;
  const mine = c >= 0 ? p.tubes[c].length + p.inc[c] : CONFIG.tubeCap;
  const needSplit = Math.min(S.n - 1, Math.max(2, Math.ceil((S.n - 1) * 0.5)));
  for (const q of S.players) {
    if (q.id === p.id) continue;
    let mx = 0, tot = 0; for (const t of q.tubes) { mx = Math.max(mx, t.length); tot += t.length; }
    let w; // 0 = would be a dud
    if (Ld.card === 'backfire') w = mx >= 2 ? mx + 1 : 0;
    else if (Ld.card === 'abduct') w = mx >= 2 ? mx + 1 : 0;
    else if (Ld.kind === 'recolor') { const f = q.tubes[c].length, t = q.tubes[Ld.to].length; w = f && t < 3 ? Math.max(0, f - t) + (f >= mx ? 1 : 0) : 0; } // takes a FROM ball, gives them a TO ball
    else if (Ld.kind === 'split') w = have >= needSplit && q.tubes[c].length ? 2 + q.tubes[c].length * 0.5 : 0;   // pieces fly at random: only worth it when most of the table holds this colour
    else if (Ld.kind === 'heavy') w = q.tubes[c].length >= 2 ? q.tubes[c].length + 1 : q.tubes[c].length;
    else w = q.tubes[c].length;
    if (w > 0 && !Ld.card && Ld.kind !== 'recolor' && q.tubes[c].length && mine < CONFIG.tubeCap) w += 0.8 + 0.6 * mine + (mine === CONFIG.tubeCap - 1 ? 4 : 0);   // a knocked ball is mine: best of all when it finishes my tube
    const v = w + br() * 3 * (1 - L.smart);
    if (w > 0 && v > bv) { bv = v; best = q.id; bw = w; }
  }
  const stock = p.ammo.length + (p.loaded ? 1 : 0);
  if (best >= 0 && (bw >= 3 || (bw >= 2 && (stock >= 2 || B.hold > 2)) || (stock >= CONFIG.ammoCap && B.hold > 2.5) || B.hold > 7)) return best;
  if (B.hold > (Ld.card ? 22 : 16)) { // nothing worth hitting for ages: throw it at the leader to free the cannon
    let lead = -1, lm = -1; for (const q of S.players) if (q.id !== p.id) for (const t of q.tubes) if (t.length > lm) { lm = t.length; lead = q.id; }
    return lead;
  }
  return -1;
}
