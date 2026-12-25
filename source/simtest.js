// headless bot-only rounds: node simtest.js [rounds]
const fs = require('fs'), path = require('path');
const src = ['sim.js', 'bots.js'].map(f => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8')).join('\n');
const api = new Function(src + '\nreturn {CONFIG,POWERS,CARDS,BOT_LEVELS,frontAngle,createGame,step,auditBalls,makeRoom,addBot,removeBot,joinHuman,leaveRoom,canStart,makeSession,sessionInputs,seatToBot,setBotLevel,setName,seatQueued,startRound,finishRound,choose,allAnswered,resolveResults,humanCount,joinWatcher,joinLine,leaveLine,personState,giveUpSeat,viewFor,POOL,setFeel,FEELS};')();
const { CONFIG, makeRoom, addBot, makeSession, sessionInputs, step, auditBalls } = api;
const rounds = +process.argv[2] || 40;
if (process.env.FEEL) { api.setFeel(process.env.FEEL); console.log('feel:', CONFIG.feel); }   // FEEL=new node simtest.js runs every round under the new-feel rules
function run(n, level, seed, opts = {}) {
  const L = makeRoom('t', seed); for (let i = 0; i < n; i++) addBot(L, Array.isArray(level) ? level[i % level.length] : level);
  if (opts.human) { L.seats[0].type = 'human'; }
  const sess = makeSession(L.seats, seed), S = sess.state, dt = 1 / 60, st = {};
  let steps = 0, err = null, held60 = null; const shares = [];
  while (S.phase === 'play' && S.t < 900) {
    if (opts.human && S.t > opts.takeover && !sess.brains[0]) api.seatToBot(sess, 0, 'normal');
    step(S, sessionInputs(sess, null, dt), dt);
    if (steps % 60 === 0) { let pool = 0, am = 0, held = 0; for (const b of S.balls) { if (b.state === api.POOL) { pool++; if (b.kind !== 'plain') am++; } else if (b.state === 2) held++; } if (pool) { shares.push(am / pool); } if (Math.abs(S.t - 60) < 0.6) held60 = held / S.n; }
    for (const e of S.events) { let k = e.type; if (k === 'card' || k === 'load' || k === 'draw') k += ':' + e.card; if (k === 'hit') k += e.dud ? ':dud' : ''; if (e.global) st['g:' + e.card] = (st['g:' + e.card] || 0) + 1; if (e.type === 'arm' && e.player >= 0) st.superArm = (st.superArm || 0) + 1; if (k === 'fire') k += ':' + (e.card || e.kind); st[k] = (st[k] || 0) + 1; }
    S.events.length = 0;
    if (++steps % 30 === 0) { err = auditBalls(S); if (err) break; }
  }
  err = err || auditBalls(S);
  return { shares, held60, t: S.t, winner: S.winner, done: S.phase === 'over', err, st, winLevel: S.winner >= 0 ? L.seats[S.winner].level : null };
}
function batch(label, n, level, opts) {
  const ts = [], agg = {}, allShares = [], held = []; let quakeRounds = 0; let fails = 0, errs = 0; const wins = {};
  for (let r = 0; r < rounds; r++) {
    const o = run(n, level, 1000 + r * 7919 + n, opts);
    if (!o.done) fails++; if (o.err) { errs++; console.log('  AUDIT', o.err); }
    for (const v of o.shares) allShares.push(v); if (o.held60 !== null) held.push(o.held60); if (o.st.quake) quakeRounds++;
    ts.push(o.t); for (const k in o.st) agg[k] = (agg[k] || 0) + o.st[k];
    wins[o.winLevel] = (wins[o.winLevel] || 0) + 1;
  }
  ts.sort((a, b) => a - b);
  const f = k => ((agg[k] || 0) / rounds).toFixed(1);
  const sum = pre => (Object.keys(agg).filter(k => k.startsWith(pre)).reduce((s, k) => s + agg[k], 0) / rounds).toFixed(1);
  console.log(`${label.padEnd(22)} med ${ts[ts.length >> 1].toFixed(0)}s  min ${ts[0].toFixed(0)}  p90 ${ts[Math.floor(ts.length * .9)].toFixed(0)}  max ${ts[ts.length - 1].toFixed(0)} | unfinished ${fails} auditErr ${errs}`);
  allShares.sort((a, b) => a - b); const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
  console.log(`   armed share of pool: mean ${(avg(allShares) * 100).toFixed(0)}%  median ${(allShares[allShares.length >> 1] * 100).toFixed(0)}%  p90 ${(allShares[Math.floor(allShares.length * .9)] * 100).toFixed(0)}%  max ${(allShares[allShares.length - 1] * 100).toFixed(0)}% | tube balls per player at 60s: ${avg(held).toFixed(1)} | rounds with a tremor: ${quakeRounds}/${rounds}, all ${rounds - fails} finished by a filled tube`);
  console.log(`   per round: pops ${f('pop')} shots ${sum('fire')} (split ${f('fire:split')} heavy ${f('fire:heavy')} repaint ${f('fire:recolor')} cards ${(+f('fire:backfire') + +f('fire:abduct')).toFixed(1)}) hit ${f('hit')} dud ${f('hit:dud')} block ${f('block')} mirror ${f('mirror')} quake ${f('quake')}`);
  console.log(`   cards: backfire ${f('load:backfire')} abduct ${f('load:abduct')} surge ${f('card:surge')} shuffle ${f('card:shuffle')} supercharge ${f('card:supercharge')} draws ${sum('draw:')} wipeout ${f('draw:wipeout')} | global: shuffle ${f('g:shuffle')} supercharge ${f('g:supercharge')} wipeout ${f('g:wipeout')} | superpowered ammo ${f('superArm')}` + (Array.isArray(level) ? '  wins ' + JSON.stringify(wins) : ''));
}
console.log('rounds per row:', rounds);
for (const kv of (process.env.CFG || '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); CONFIG[k] = +v; }
if (process.argv[3] === 'q2') { batch('3 normal', 3, 'normal'); batch('5 normal', 5, 'normal'); batch('8 normal', 8, 'normal'); process.exit(0); }
if (process.argv[3] === 'quick') { batch('3 normal', 3, 'normal'); batch('4 normal', 4, 'normal'); batch('8 normal', 8, 'normal'); batch('4 hard', 4, 'hard'); batch('4 easy', 4, 'easy'); batch('2 normal', 2, 'normal'); batch('8 hard', 8, 'hard'); process.exit(0); }
if (process.argv[3] === 'sweep') {
  for (const v of [0.085, 0.14, 0.2, 0.28]) { CONFIG.armPerPlayerPerSec = v; console.log('--- armPerPlayerPerSec', v); for (const n of [3, 4, 8]) batch(n + ' normal', n, 'normal'); }
  process.exit(0);
}
for (const n of [2, 3, 5, 8]) batch(n + ' normal', n, 'normal');
batch('4 easy', 4, 'easy'); batch('4 hard', 4, 'hard'); batch('8 hard', 8, 'hard');
batch('6 mixed', 6, ['easy', 'normal', 'hard']);
// standing check: bots that never touch ammo or fire, seated among normal ones. Fair share is 50% of wins.
api.BOT_LEVELS['vacuum-only'] = Object.assign({}, api.BOT_LEVELS.normal, { fireDelay: 1e9, noAmmo: 1 });
batch('4: 2 normal + 2 vacuum-only', 4, ['normal', 'vacuum-only']); batch('8: 4 normal + 4 vacuum-only', 8, ['normal', 'vacuum-only']);
batch('4 idle human', 4, 'normal', { human: true, takeover: 1e9 });
batch('4 human->bot @20s', 4, 'normal', { human: true, takeover: 20 });

// ---- room / seat logic
let fails = 0;
const assert = (c, m) => { if (!c) { console.log('ROOM FAIL', m); fails++; process.exitCode = 1; } };
{
  const R = api.makeRoom('a', 5, 4);
  const h = api.joinHuman(R, '  Sam  '); assert(h.ok && !h.queued && h.seat.name === 'Sam' && R.seats.length === 1, 'host joins, trimmed');
  assert(!api.canStart(R), 'cannot start alone');
  const b1 = api.addBot(R, 'easy'), b2 = api.addBot(R), b3 = api.addBot(R, 'hard');
  assert(api.canStart(R) && R.seats.length === 4, 'full table');
  assert(api.addBot(R) === null && R.seats.length === 4, 'addBot refused when full (max - humans)');
  assert(new Set(R.seats.map(s => s.name.toLowerCase())).size === 4, 'bot names distinct');
  // names
  assert(api.setName(R, h.seat.id, 'A very long name indeed').name.length <= CONFIG.nameMax, 'name length capped');
  const bn = b1.name; const r1 = api.setName(R, h.seat.id, bn.toUpperCase() + ' ');
  assert(r1.ok && b1.name.toLowerCase() !== bn.toLowerCase() && new Set(R.seats.map(s => s.name.toLowerCase())).size === 4, 'human takes bot name, bot renamed');
  assert(api.setName(R, h.seat.id, '').name === CONFIG.defaultName, 'empty -> default');
  api.setName(R, h.seat.id, 'Sam');
  const j = api.joinHuman(R, 'Ann'); assert(j.ok && !j.queued && j.evicted && j.evicted.id === b3.id && R.seats.length === 4, 'join evicts newest bot');
  assert(api.joinHuman(R, ' sAM').ok === false && api.joinHuman(R, 's  am').ok, 'taken name refused (case/space), different ok');
  const rt = api.setName(R, j.seat.id, 'sam'); assert(!rt.ok && rt.reason === 'taken' && j.seat.name === 'Ann', 'rename to taken keeps old');
  assert(api.setName(R, j.seat.id, 'a   b').name === 'a b', 'repeated spaces collapse');
  api.setName(R, j.seat.id, 'Ann');
  assert(api.setBotLevel(R, b1.id, 'hard') && !api.setBotLevel(R, h.seat.id, 'hard'), 'levels only on bots');
  assert(!api.removeBot(R, h.seat.id), 'removeBot refuses humans');
  const j3 = api.joinHuman(R, 'Cy'); assert(j3.ok && !j3.queued && R.seats.every(s => s.type === 'human'), 'bots all evicted');
  const j4 = api.joinHuman(R, 'Di'); assert(j4.ok && j4.queued && R.queue.length === 1 && R.seats.length === 4, 'all human -> waiting line');
  assert(!api.joinHuman(R, 'di').ok, 'queue names are reserved too');
  assert(api.addBot(R) === null && R.queue.every(s => s.type === 'human'), 'bots never queue');
  const j5 = api.joinHuman(R, 'Ed');
  // round: joins queue; leaving mid-round hands the seat to a bot
  const sess = api.startRound(R); assert(sess && R.phase === 'round', 'round starts');
  const j6 = api.joinHuman(R, 'Flo'); assert(j6.queued && R.queue.length === 3, 'joining mid-round queues');
  const k3 = sess.seatIds.indexOf(j3.seat.id);
  assert(api.leaveRoom(R, j3.seat.id) && R.seats[k3].type === 'bot' && sess.brains[k3] && sess.state.players[k3].ctrl === 'bot' && sess.state.players[k3].name === R.seats[k3].name && !R.seats.some(s => s.id === j3.seat.id), 'dropout -> bot takes seat');
  for (let i = 0; i < 600; i++) { step(sess.state, sessionInputs(sess, null, 1 / 60), 1 / 60); sess.state.events.length = 0; }
  assert(!auditBalls(sess.state), 'audit after takeover');
  // results
  api.finishRound(R); assert(R.phase === 'results' && R.countdown === CONFIG.resultsCountdown, 'results phase + countdown');
  assert(api.choose(R, h.seat.id, 'again') && !api.allAnswered(R), 'not all answered');
  assert(api.choose(R, j.seat.id, 'giveup'), 'give up'); // 'st an' never answers
  const rr = api.resolveResults(R);
  const names = R.seats.map(s => s.name);
  assert(names.includes('Sam') && names.includes('Di') && names.includes('Ed') && names.includes('Flo') && !names.includes('Ann') && !names.includes('st an'), 'given-up + unanswered seats go to the line in order, bot evicted: ' + names);
  assert(R.queue.length === 0 && rr.humans === 4 && R.phase === 'lobby', 'line emptied');
  api.startRound(R); api.finishRound(R); R.seats.forEach(s => api.choose(R, s.id, s.name === 'Sam' ? 'again' : 'giveup'));
  assert(api.allAnswered(R), 'all answered'); const r2 = api.resolveResults(R);
  assert(r2.humans === 1 && R.seats.length === 4 && R.seats.filter(s => s.type === 'bot').length === 3, 'no line -> bots take given-up seats');
  api.startRound(R); api.finishRound(R); const r3 = api.resolveResults(R); assert(r3.humans === 0, 'countdown with no answer -> no humans left');
  assert(!api.joinHuman(R, 'Sam').ok, 'watcher keeps their name'); const back = api.joinLine(R, h.seat.id); assert(back.ok && !back.queued && R.seats.length === 4 && api.humanCount(R) === 1, 'take my spot back evicts a bot');
  // partial line
  const R2 = api.makeRoom('b', 9, 3); const a1 = api.joinHuman(R2, 'A'); api.joinHuman(R2, 'B'); api.joinHuman(R2, 'C');
  api.joinHuman(R2, 'D'); api.joinHuman(R2, 'E'); api.startRound(R2); api.finishRound(R2);
  R2.seats.forEach(s => api.choose(R2, s.id, s.id === a1.seat.id ? 'giveup' : 'again')); api.resolveResults(R2);
  assert(R2.seats.map(s => s.name).join() === 'D,B,C' && R2.queue.map(s => s.name).join() === 'E', 'one spot -> first in line, rest keep place');
  assert(api.leaveRoom(R2, R2.queue[0].id) && R2.queue.length === 0, 'leave the line');
}
{ // two rooms interleaved must match the same rooms run alone
  const mk = (id, seed) => { const R = api.makeRoom(id, seed); for (let i = 0; i < 4; i++) api.addBot(R, 'normal'); api.startRound(R); return R; };
  const sig = R => { const S = R.session.state; return S.t.toFixed(3) + '|' + S.seed + '|' + S.players.map(p => p.tubes.map(t => t.length).join('')).join(',') + '|' + S.balls.slice(0, 6).map(b => b.x.toFixed(4)).join(','); };
  const adv = (R, n) => { for (let i = 0; i < n; i++) { const s = R.session; step(s.state, sessionInputs(s, null, 1 / 60), 1 / 60); s.state.events.length = 0; } };
  const A = mk('A', 11), B = mk('B', 22), A2 = mk('A', 11), B2 = mk('B', 22);
  for (let k = 0; k < 300; k++) { adv(A, 3); adv(B, 5); }
  adv(A2, 900); adv(B2, 1500);
  assert(sig(A) === sig(A2) && sig(B) === sig(B2) && sig(A) !== sig(B), 'interleaved rooms are independent and deterministic');
  assert(!auditBalls(A.session.state) && !auditBalls(B.session.state), 'audit rooms');
}
{ // playing / waiting / watching
  const R = api.makeRoom('c', 3, 3); const me = api.joinHuman(R, 'Sam').seat; api.addBot(R); api.addBot(R);
  assert(api.personState(R, me.id) === 'playing', 'playing');
  const w = api.joinWatcher(R, 'Wendy'); assert(w.ok && api.personState(R, w.seat.id) === 'watching' && R.seats.length === 3, 'watcher takes no seat');
  assert(!api.joinWatcher(R, 'sam').ok && !api.joinHuman(R, 'WENDY').ok, 'names unique across watchers');
  api.startRound(R);
  assert(api.joinLine(R, w.seat.id).queued && api.personState(R, w.seat.id) === 'waiting', 'watcher joins the line mid-round');
  assert(api.leaveLine(R, w.seat.id) && api.personState(R, w.seat.id) === 'watching' && R.queue.length === 0, 'leave line, keep watching');
  api.joinLine(R, w.seat.id);
  const bot = api.giveUpSeat(R, me.id);
  assert(bot && api.personState(R, me.id) === 'watching' && R.session.brains[0] && R.session.state.players[0].name === bot.name, 'give up mid-round -> watching only, bot plays on');
  api.finishRound(R); const rr = api.resolveResults(R);
  assert(api.personState(R, w.seat.id) === 'playing' && api.personState(R, me.id) === 'watching' && rr.humans === 1, 'line is seated, watcher is not');
  const back = api.joinLine(R, me.id); assert(back.ok && !back.queued && api.personState(R, me.id) === 'playing' && R.seats.length === 3, 'take my spot back between rounds');
  api.startRound(R); api.finishRound(R); api.choose(R, me.id, 'again'); const r2 = api.resolveResults(R);
  assert(api.personState(R, w.seat.id) === 'watching' && api.personState(R, me.id) === 'playing' && r2.swaps.length === 1, 'countdown expiry -> watching only');
}
if (CONFIG.feel === 'new') { // Simple: nothing but vacuum, four-ball tubes and plain knock ammo ever appears
  const R = api.makeRoom('s', 5); for (let i = 0; i < 4; i++) api.addBot(R, 'normal'); const S = api.startRound(R).state, sess = R.session; let bad = '', n = 0;
  while (S.phase === 'play' && S.t < 600) { step(S, sessionInputs(sess, null, 1 / 60), 1 / 60);
    for (const e of S.events) { n++; if (['card', 'draw', 'deal', 'load', 'drawReady', 'mirror', 'mirrorReady', 'split', 'recolor', 'supercharge', 'shuffle', 'wipeout', 'backfire', 'abduct', 'surge'].indexOf(e.type) >= 0) bad = e.type; if (e.type === 'arm' && e.kind !== 'knock') bad = 'arm ' + e.kind; }
    S.events.length = 0; for (const p of S.players) if (p.cards.length || p.draws || p.mirror > 0 || p.meter > 0) bad = 'hand/mirror'; }
  assert(!bad && n > 20, 'Simple: no cards, powers or mirror (' + bad + ')'); assert(S.phase === 'over' && S.players[S.winner].tubes.some(t => t.length === 4), 'Simple: a tube of four wins');
  api.setFeel('newfull'); console.log('Simple checks done; the rule unit tests below exercise cards, powers and five-ball tubes, so they run under newfull');
}
{ // viewFor hides other hands and the seed
  const R = api.makeRoom('v', 77); api.joinHuman(R, 'Sam'); api.addBot(R); api.addBot(R); const S = api.startRound(R).state;
  while (S.players[0].cards.length < CONFIG.startCards && S.t < 200) step(S, [], 1 / 60);   // new feel deals the cards a little into the round: wait for the full hand
  S.events.length = 0;
  S.events.push({ type: 'draw', player: 1, card: 'surge', bad: false }, { type: 'draw', player: 1, card: 'wipeout', bad: true }, { type: 'draw', player: 0, card: 'abduct', bad: false });
  S.players[2].loaded = 'backfire';
  const v0 = api.viewFor(S, 0), vs = api.viewFor(S, -1), js0 = JSON.stringify(v0), jss = JSON.stringify(vs);
  assert(v0.players[0].cards.length === 3 && v0.players[0].cards.join() === S.players[0].cards.join(), 'own hand visible');
  assert(v0.players[1].cards.length === 0 && v0.players[1].cardCount === 3 && v0.players[2].loaded === 'backfire', 'others: count only, loaded card public');
  assert(vs.players.every(p => p.cards.length === 0 && p.cardCount === 3), 'spectator sees counts only');
  assert(!('seed' in v0) && !('seed' in vs) && !/"seed"/.test(js0), 'seed withheld');
  assert(v0.events[0].card === null && v0.events[1].card === 'wipeout' && v0.events[2].card === 'abduct' && vs.events[2].card === null, 'draw events: hidden unless own or wipeout');
  assert(!/backfire|abduct|surge|shuffle|wipeout/.test(JSON.stringify(v0.players[1].cards) + JSON.stringify(vs.players.map(p => [p.cards, p.loaded]).slice(0, 2))) && S.players[1].cards.length === 3, 'no leak of other hands in serialised view');
  v0.players[0].cards.pop(); assert(S.players[0].cards.length === 3, 'view is a copy');
}
{ // repaint (colour change) unit tests, set up directly
  const mk = () => { const R = api.makeRoom('r', 41); api.addBot(R); api.addBot(R); const S = api.startRound(R).state; return S; };
  const give = (S, p, c, n) => { let k = 0; for (const b of S.balls) if (k < n && b.state === api.POOL && b.color === c && b.kind === 'plain') { b.state = 2; b.owner = p; S.players[p].tubes[c].push(b.id); k++; } };
  const shoot = (S, from, to) => { const b = S.balls.find(b => b.state === api.POOL && b.color === from && b.kind === 'plain'); b.kind = 'recolor'; b.to = to; b.shell = 1; b.state = 3; S.players[0].ammo.push(b.id);
    const inp = [{ nz: null, suck: false, shield: false, pull: 0.5, aim: 1, card: -1 }]; step(S, inp, 1 / 60); inp[0] = { pull: 0, aim: 1, card: -1 }; for (let i = 0; i < 200; i++) step(S, inp, 1 / 60); return b; };
  const cnt = (S, c) => S.balls.filter(b => b.color === c).length;
  let S = mk(); give(S, 1, 0, 2); give(S, 1, 2, 1); let n0 = cnt(S, 0), n2 = cnt(S, 2); let b = shoot(S, 0, 2);
  assert(S.players[1].tubes[0].length === 1 && S.players[1].tubes[2].length === 2 && cnt(S, 0) === n0 - 1 && cnt(S, 2) === n2 + 1 && !auditBalls(S), 'repaint moves a FROM ball to the TO tube');
  assert(b.kind === 'plain' && b.color === 0 && b.to === -1 && b.state === api.POOL, 'fired repaint ball returns plain in its own colour');
  S = mk(); give(S, 1, 2, 2); shoot(S, 0, 2); assert(S.players[1].tubes[2].length === 2 && S.events.some(e => e.type === 'hit' && e.dud), 'no FROM ball -> dud');
  S = mk(); give(S, 1, 0, 1); give(S, 1, 2, 4); shoot(S, 0, 2); assert(S.phase === 'over' && S.winner === 1, 'repaint can complete a tube and win');
  S = mk(); give(S, 1, 0, 2); give(S, 1, 2, 5); n2 = cnt(S, 2); const pool2 = S.balls.filter(b => b.state === api.POOL && b.color === 2).length; shoot(S, 0, 2);
  assert(S.players[1].tubes[0].length === 1 && S.players[1].tubes[2].length === 5 && cnt(S, 2) === n2 + 1 && S.balls.filter(b => b.state === api.POOL && b.color === 2 && b.kind === 'plain').length >= pool2 + 1 - 3 && !S.events.some(e => e.type === 'hit' && e.dud) && S.events.some(e => e.type === 'recolor' && e.count === -1) && !auditBalls(S), 'full TO tube -> repainted ball pops back to the pool');
}
{ // a lost touch or a pause lets the plunger down without firing; a real release still fires
  const mkS = () => api.createGame({ seed: 5, players: [{ name: 'a', ctrl: 'human' }, { name: 'b' }, { name: 'c' }] });
  const E = o => Object.assign({ nz: null, suck: false, shield: false, shieldAim: 1.5, pull: 0, aim: 1, card: -1, draw: false, unload: false, abort: false }, o);
  const arm1 = S => { const b = S.balls.find(b => b.state === api.POOL); b.kind = 'knock'; b.shell = 1; b.state = 3; S.players[0].ammo.push(b.id); };
  let S = mkS(); arm1(S); api.step(S, [E({ pull: 0.8 })], 1 / 60); api.step(S, [E({ pull: 0, abort: true })], 1 / 60);
  assert(S.shots.length === 0 && S.players[0].ammo.length === 1 && !auditBalls(S), 'aborted pull does not fire');
  S = mkS(); arm1(S); api.step(S, [E({ pull: 0.8 })], 1 / 60); api.step(S, [E({ pull: 0 })], 1 / 60);
  assert(S.shots.length === 1 && S.players[0].ammo.length === 0 && !auditBalls(S), 'released pull fires');
  // the last ball into a tube hesitates longer than the first (CONFIG.tubeDrag), ammo never does
  const pullTime = have => { const S = mkS(), p = S.players[0], b = S.balls.find(b => b.state === api.POOL && b.kind === 'plain'); for (const o of S.balls) if (o !== b && o.state === api.POOL && o.color === b.color && p.tubes[b.color].length < have) { o.state = 2; p.tubes[b.color].push(o.id); }
    let t = 0; while (b.state === api.POOL && t < 20) { api.step(S, [E({ nz: { x: b.x, y: b.y }, suck: true })], 1 / 60); t += 1 / 60; } return t; };
  const t0 = pullTime(0), t4 = pullTime(4); const dr = CONFIG.tubeDrag[4] / CONFIG.tubeDrag[0]; assert(t4 > t0 * dr * 0.8 && t4 < t0 * dr * 1.3, 'tubeDrag: winning ball takes ' + t4.toFixed(2) + 's vs ' + t0.toFixed(2) + 's');
}
{ // a ball you knock loose is yours; Abduct empties the fullest tube into the pool
  const mk = () => api.createGame({ seed: 9, players: [{ name: 'a' }, { name: 'b' }, { name: 'c' }] });
  const give = (S, p, c, n) => { let k = 0; for (const b of S.balls) if (k < n && b.state === api.POOL && b.color === c && b.kind === 'plain') { b.state = 2; S.players[p].tubes[c].push(b.id); k++; } };
  const shot = (S, from, to, kind, card, o) => { let b = null; if (!card) { b = S.balls.find(b => b.state === api.POOL && b.color === 0 && b.kind === 'plain'); b.kind = kind; b.shell = 1; b.state = 4; }
    S.shots.push(Object.assign({ id: S.shotSeq++, from, to, ball: b ? b.id : -1, kind: card ? 'card' : kind, card: card || null, color: b ? 0 : -1, toColor: -1, t: 0.99, dur: 1, refl: false, piece: false, split: 0, o1: -1, o2: -1, oU: 0 }, o || {})); return b; };
  const run = (S, n, inp) => { const evs = []; for (let i = 0; i < n; i++) { api.step(S, inp || [], 1 / 60); evs.push(...S.events); S.events.length = 0; } return evs; };
  const len = (S, p, c) => S.players[p].tubes[c].length;
  let S = mk(); give(S, 1, 0, 3); let b = shot(S, 0, 1, 'knock'); let e = run(S, 90);
  assert(len(S, 1, 0) === 2 && len(S, 0, 0) === 1 && b.state === api.POOL && b.kind === 'plain' && e.some(x => x.type === 'hit' && x.gain === 1) && !auditBalls(S), 'knock: the shooter gets the ball, spent ammo returns plain');
  S = mk(); give(S, 1, 0, 3); shot(S, 0, 1, 'heavy'); run(S, 90); assert(len(S, 1, 0) === 1 && len(S, 0, 0) === 2 && !auditBalls(S), 'heavy gives both balls');
  S = mk(); give(S, 1, 0, 3); give(S, 0, 0, 4); shot(S, 0, 1, 'knock'); run(S, 90); assert(S.phase === 'over' && S.winner === 0 && !auditBalls(S), 'a gained ball can complete a tube and win');
  S = mk(); give(S, 1, 0, 2); give(S, 0, 0, 4); shot(S, 0, 1, 'heavy'); run(S, 90); assert(len(S, 0, 0) === 5 && len(S, 1, 0) === 0 && !auditBalls(S), 'no room for the second ball: it goes to the pool');
  S = mk(); give(S, 0, 0, 2); shot(S, 0, 1, 'knock', null, { t: 0.9 }); e = run(S, 30, [null, { nz: null, suck: false, shield: true, shieldAim: api.frontAngle(3, 1, 0), pull: 0, aim: -1, card: -1 }]); assert(e.some(x => x.type === 'block') && len(S, 0, 0) === 2 && !auditBalls(S), 'blocked: nothing changes hands');
  S = mk(); give(S, 0, 0, 2); S.players[1].mirror = 2; shot(S, 0, 1, 'knock', null, { t: 0.9 }); e = run(S, 200, [null, { nz: null, suck: false, shield: true, shieldAim: 1.5, pull: 0, aim: -1, card: -1 }]);
  assert(e.some(x => x.type === 'mirror') && len(S, 0, 0) === 1 && len(S, 1, 0) === 1 && !auditBalls(S), 'mirrored knock pays whoever mirrored it');
  S = mk(); give(S, 1, 0, 2); give(S, 2, 0, 1); shot(S, 0, 1, 'knock', null, { piece: true }); S.shots[0].ball = -1; S.balls.find(x => x.state === 4).state = api.POOL; run(S, 90); assert(len(S, 0, 0) === 1 && len(S, 1, 0) === 1, 'a split piece pays the original shooter');
  S = mk(); give(S, 1, 0, 4); give(S, 1, 1, 2); const pool0 = S.balls.filter(x => x.state === api.POOL).length; shot(S, 0, 1, null, 'abduct'); e = run(S, 90);
  assert(len(S, 1, 0) === 0 && len(S, 1, 1) === 2 && S.players[0].tubes.every(t => !t.length) && S.balls.filter(x => x.state === api.POOL).length === pool0 + 4 && e.some(x => x.type === 'abduct' && x.n === 4) && !auditBalls(S), 'abduct empties the fullest tube into the pool, thrower gains nothing');
  S = mk(); shot(S, 0, 1, null, 'abduct'); e = run(S, 30); assert(e.some(x => x.type === 'hit' && x.dud), 'abduct on an empty player is a dud');
  S = mk(); give(S, 1, 0, 3); give(S, 0, 0, 4); shot(S, 0, 1, 'knock'); run(S, 2); const fl = S.balls.filter(x => x.state === 1).length; run(S, 200); assert(fl === 1 && !auditBalls(S) && S.phase === 'over', 'ball in flight when the round ends is still accounted for');
}
console.log('room/seat tests', fails ? 'FAILED: ' + fails : 'ok');
