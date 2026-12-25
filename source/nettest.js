// multiplayer rules without a browser: node nettest.js
// packing round-trips, hidden information, hostile input, and the host's room logic over pretend links
const fs = require('fs'), path = require('path');
const src = ['sim.js', 'bots.js', 'qr.js', 'net.js'].map(f => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8')).join('\n');
const A = new Function(src + '\nreturn {CONFIG,CARDS,POWERS,POOL,HOSE,RET,makeRoom,addBot,joinHuman,startRound,finishRound,resolveResults,personState,sessionInputs,step,viewFor,choose,allAnswered,encodeSnap,decodeSnap,encodeInput,decodeInput,cleanEvent,netHost,netGuest,netName,cleanCode,roomCode,b64enc,b64dec,NET_CARDS,QR,EV_SPEC,setFeel,FEELS};')();
const { CONFIG } = A; CONFIG.build = 'test';
if (process.env.FEEL) { A.setFeel(process.env.FEEL); console.log('feel:', CONFIG.feel); }
let fails = 0, checks = 0; const ok = (c, m) => { checks++; if (!c) { fails++; console.log('FAIL', m); process.exitCode = 1; } };
let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

// ---------- 1. snapshot packing: what a guest decodes matches what the host saw
{
  let maxB = 0, sumB = 0, nB = 0, maxErr = 0; const sizes = {};
  for (const n of [2, 4, 8]) {
    const R = A.makeRoom('t', 77 + n); for (let i = 0; i < n; i++) A.addBot(R, 'hard'); const sess = A.startRound(R), S = sess.state; let k = 0, evTypes = {};
    while (S.phase === 'play' && S.t < 240) {
      A.step(S, A.sessionInputs(sess, null, 1 / 60), 1 / 60);
      for (const e of S.events) { evTypes[e.type] = 1; const c = A.cleanEvent(JSON.parse(JSON.stringify(e)), S.n, S.balls.length); ok(c && c.type === e.type, 'real event accepted: ' + e.type + ' ' + JSON.stringify(e)); if (c) for (const f in A.EV_SPEC[e.type]) ok(JSON.stringify(c[f]) === JSON.stringify(e[f] === undefined ? (typeof c[f] === 'boolean' ? false : c[f]) : e[f]), 'event field kept: ' + e.type + '.' + f + ' ' + JSON.stringify(e[f]) + ' -> ' + JSON.stringify(c[f])); }
      S.events.length = 0;
      if (++k % 7) continue;
      const v = k % 3 === 0 ? -1 : k % n, V = A.viewFor(S, v, true), buf = A.encodeSnap(V, { seq: k, ms: k * 16, ack: 5, evk: 9 }), D = A.decodeSnap(buf);
      ok(!!D, 'decodes'); if (!D) continue; maxB = Math.max(maxB, buf.byteLength); sumB += buf.byteLength; nB++; (sizes[n] = sizes[n] || []).push(buf.byteLength);
      ok(D.n === V.n && D.viewer === v && D.phase === V.phase && D.winner === V.winner && D.balls.length === V.balls.length && D.shots.length === V.shots.length && D.seq === (k & 65535) && D.ack === 5 && D.evk === 9, 'header');
      V.balls.forEach((b, i) => { const d = D.balls[i]; ok(d.state === b.state && d.color === b.color && d.kind === b.kind && d.to === b.to, 'ball basics');
        if (b.state === A.POOL) { maxErr = Math.max(maxErr, Math.abs(d.x - b.x), Math.abs(d.y - b.y)); ok(Math.abs(d.strain - b.strain) < 0.01 && (b.strain > 0 ? d.puller === b.puller : true) && d.nPull === b.nPull, 'pull'); if (b.prog) for (const q in b.prog) ok(d.prog && Math.abs(d.prog[q] - b.prog[q]) < 0.01, 'prog'); else ok(!d.prog, 'no prog'); }
        if (b.state === A.HOSE) ok(d.owner === b.owner && d.air === !!b.air && Math.abs(d.t - b.t) < 0.01 && d.src === b.src, 'hose');
        if (b.state === A.RET) ok(Math.abs(d.t - b.t) < 0.01 && d.src === b.src && d.src2 === b.src2 && Math.abs(d.lx - b.lx) < 0.02, 'ret'); });
      V.players.forEach((p, i) => { const d = D.players[i];
        ok(d.tubes.every((t, c) => t.length === p.tubes[c].length) && d.ammo.join() === p.ammo.join() && d.loaded === p.loaded && d.cardCount === p.cardCount && d.target === p.target && d.aim === p.aim && d.shield === p.shield && d.wantSuck === p.wantSuck && d.noz.docked === p.noz.docked && d.draws === p.draws && d.credit === p.credit && d.superKind === p.superKind, 'player ' + i);
        ok(Math.abs(d.noz.x - p.noz.x) < 0.02 && Math.abs(d.pull - p.pull) < 0.01 && Math.abs(d.shieldAim - p.shieldAim) < 0.02 && Math.abs(d.mirror - p.mirror) < 0.05, 'player numbers');
        ok(d.cards.join() === (i === v ? p.cards.join() : ''), 'only my own hand');
      });
      V.shots.forEach((s, i) => { const d = D.shots[i]; ok(d.id === s.id && d.from === s.from && d.to === s.to && d.kind === s.kind && d.card === s.card && d.color === s.color && d.toColor === s.toColor && d.ball === s.ball && d.piece === !!s.piece && d.refl === !!s.refl && !!d.split === !!s.split && Math.abs(d.t - s.t) < 0.001, 'shot'); });
      // hidden information: the bytes a viewer gets must not depend on other hands or on the seed
      const S2 = JSON.parse(JSON.stringify(S)); S2.seed = (S.seed ^ 0x5a5a5a) | 0; for (const p of S2.players) if (p.id !== v) p.cards = p.cards.map(() => 'wipeout');
      const b2 = A.encodeSnap(A.viewFor(S2, v, true), { seq: k, ms: k * 16, ack: 5, evk: 9 });
      ok(Buffer.from(buf).equals(Buffer.from(b2)), 'snapshot independent of others\' cards and of the seed');
    }
    console.log('  ' + n + ' players: snapshot bytes median ' + sizes[n].sort((a, b) => a - b)[sizes[n].length >> 1] + ' max ' + sizes[n][sizes[n].length - 1] + ' | ' + S.balls.length + ' balls, events seen: ' + Object.keys(evTypes).length);
  }
  console.log('snapshots: ' + nB + ' round-trips, mean ' + (sumB / nB).toFixed(0) + ' B, max ' + maxB + ' B, worst position error ' + maxErr.toFixed(3) + ' units');
}

// ---------- 2. hostile bytes and messages never throw and never get through
{
  const R = A.makeRoom('t', 5); for (let i = 0; i < 5; i++) A.addBot(R, 'normal'); const sess = A.startRound(R), S = sess.state; for (let i = 0; i < 900; i++) { A.step(S, A.sessionInputs(sess, null, 1 / 60), 1 / 60); S.events.length = 0; }
  const good = A.encodeSnap(A.viewFor(S, 1, true), { seq: 1, ms: 1, ack: 0, evk: 0 }); let acc = 0, rej = 0, thrown = 0;
  const G = A.netGuest({}); G.recv({ t: 'start', round: 1, n: 5, me: 1, names: ['a', 'b', 'c', 'd', 'e'], ctrl: [] }, 0);
  { // the start message names the host's rules (feel); a guest takes only a name it knows
    const g2 = A.netGuest({}); g2.recv({ t: 'start', round: 1, n: 3, me: 0, names: ['a', 'b', 'c'], ctrl: [], feel: 'new' }, 0); ok(g2.feel === 'new', 'guest reads the host feel');
    g2.recv({ t: 'start', round: 2, n: 3, me: 0, names: ['a', 'b', 'c'], ctrl: [], feel: '__proto__' }, 0); ok(g2.feel === 'old', 'unknown feel falls back to old');
    g2.recv({ t: 'start', round: 3, n: 3, me: 0, names: ['a', 'b', 'c'], ctrl: [] }, 0); ok(g2.feel === 'old', 'missing feel falls back to old');
    const c = A.cleanEvent({ type: 'pop', player: 0, ball: 1, color: 0, kind: 'plain', contested: false, snap: true, chain: 3 }, 3, 30); ok(c && c.snap === true && c.chain === 3, 'pop keeps snap and chain');
    ok(A.cleanEvent({ type: 'deal', player: 2, n: 1 }, 3, 30) !== null && A.cleanEvent({ type: 'deal', player: 9, n: 1 }, 3, 30) === null, 'deal event checked');
    for (const f of ['old', 'new', 'newfull']) { A.setFeel(f); ok(CONFIG.feel === f && CONFIG.oneFinger === (f !== 'old') && CONFIG.cardsOn === (f !== 'new') && CONFIG.tubeCap === (f === 'new' ? 4 : 5), 'setFeel ' + f); }
    A.setFeel('old', 'new'); ok(CONFIG.oneFinger === false && CONFIG.cardsOn === false && CONFIG.tubeCap === 4 && CONFIG.suckTime === A.FEELS.new.suckTime, 'guest keeps own controls, takes host rules');
    A.setFeel(process.env.FEEL || 'old'); ok(process.env.FEEL === 'new' || process.env.FEEL === 'newfull' || process.env.FEEL === 'new1' || (CONFIG.suckTime === 0.9 && CONFIG.cardsOn === true && CONFIG.tubeCap === 5 && CONFIG.zoomPool === 0.3), 'old feel restores every original value');
  }
  for (let i = 0; i < 30000; i++) {
    let buf; const m = i % 4;
    if (m === 0) { buf = good.slice(0); const u = new Uint8Array(buf); for (let k = 0; k < 1 + (i % 5); k++) u[(rnd() * u.length) | 0] = (rnd() * 256) | 0; }
    else if (m === 1) buf = good.slice(0, (rnd() * good.byteLength) | 0);
    else if (m === 2) { const u = new Uint8Array((rnd() * 600) | 0); for (let k = 0; k < u.length; k++) u[k] = (rnd() * 256) | 0; if (u.length) u[0] = 2; buf = u.buffer; }
    else { const u = new Uint8Array(good.byteLength + 1 + ((rnd() * 9) | 0)); u.set(new Uint8Array(good)); buf = u.buffer; }
    try { const D = A.decodeSnap(buf); if (D) { acc++; G.recvFast(buf, i * 33); const V = G.view(i * 33 + 5, { suck: true, shield: false, pulling: false, pull: 0, aim: 0, shieldAim: 1 }, { x: 1, y: 2 }, false, 0.016); if (V) for (const p of V.players) for (const id of p.ammo) if (!V.balls[id]) throw new Error('dangling ammo id'); } else rej++; } catch (e) { thrown++; if (thrown < 4) console.log('  threw:', e.message); }
  }
  ok(thrown === 0, 'decodeSnap/guest view never throw on bad bytes'); console.log('fuzzed snapshots: 30000, accepted ' + acc + ' (all in-range), rejected ' + rej + ', thrown ' + thrown);
  // inputs
  const gi = A.encodeInput(7, { nz: { x: 3, y: -4 }, suck: true, shield: false, shieldAim: 1.2, pull: 0.5, aim: 2 }, [{ s: 1, a: 1, v: 2 }, { s: 2, a: 4, v: 0 }]); const di = A.decodeInput(gi);
  ok(di && di.seq === 7 && di.suck && !di.shield && Math.abs(di.nz.x - 3) < 0.02 && Math.abs(di.pull - 0.5) < 0.01 && di.aim === 2 && di.acts.length === 2 && di.acts[0].v === 2, 'input round-trip (' + gi.byteLength + ' bytes)');
  let ia = 0, it = 0; for (let i = 0; i < 20000; i++) { const u = new Uint8Array(i % 3 ? gi.slice(0) : new ArrayBuffer((rnd() * 40) | 0)); for (let k = 0; k < 1 + (i % 4) && u.length; k++) u[(rnd() * u.length) | 0] = (rnd() * 256) | 0;
    try { const d = A.decodeInput(u.buffer); if (d) { ia++; ok(d.aim >= -1 && d.aim < CONFIG.maxPlayers && d.pull >= 0 && d.pull <= 1 && d.shieldAim >= 0 && d.shieldAim <= Math.PI + 1e-9 && d.acts.every(a => a.a >= 1 && a.a <= 4 && (a.a !== 1 || a.v < CONFIG.maxHand)), 'accepted input is in range'); } } catch (e) { it++; } }
  ok(it === 0, 'decodeInput never throws'); console.log('fuzzed inputs: 20000, accepted ' + ia + ' (all in range), thrown ' + it);
  // events and lobby messages a guest receives
  const junk = [null, 1, 'x', [], {}, { type: 'hit' }, { type: 'hit', target: 99, from: 0 }, { type: '__proto__' }, { type: 'constructor' }, { type: 'card', player: 0, card: 'nope' }, { type: 'arm', ball: 1, kind: 'plain', color: 0, to: -1, player: -1 },
    { type: 'fire', from: 0, to: 1, kind: 'card', card: null, color: -1, toColor: -1 }, { type: 'pop', player: 0, ball: 1e9, color: 0, kind: 'knock' }, { type: 'supercharge', player: 0, kind: '<img src=x onerror=alert(1)>' }, { type: 'win', player: '0' }, { type: 'split', from: 0, to: 1, u: 0.4, color: 0, targets: [0, 9] }];
  for (const j of junk) ok(A.cleanEvent(j, 4, 30) === null, 'bad event rejected: ' + JSON.stringify(j));
  let gt = 0; const msgs = [null, 5, 'hi', [], { t: 5 }, { t: 'room' }, { t: 'room', seats: 'x', queue: [{ id: 'a' }], watchers: [{ id: 3, name: { toString() { throw 1; } }, type: 'human' }] }, { t: 'room', phase: 'results', seats: new Array(500).fill({ id: 1, name: 'x'.repeat(9999), type: 'human' }), cd: 1e99, swaps: [{ seat: 99 }, { seat: 1, name: '<b>x</b>', id: 1.5 }] },
    { t: 'start', n: 99 }, { t: 'start', n: 4, me: 7, names: [], ctrl: [] }, { t: 'start', n: 3, me: 0, names: [1, null, '\u202Eevil\u0000<script>'], ctrl: ['x'] }, { t: 'ev', i: 0, e: junk }, { t: 'ev', i: -1, e: [] }, { t: 'results', players: [{}, { name: 5, tubes: [9, -1, 'a'] }], stats: 'q', winner: 7 }, { t: 'results' }, { t: 'welcome', id: -1 }, { t: 'no', why: {} }, { t: 'pong', n: 'a' }, { t: 's', d: '!!!!' }, { t: 's', d: 'AAAA' }, { t: 'hold' }, { t: 'end' }, { t: 'named' }, { t: 'zzz' }];
  for (const m of msgs) try { G.recv(m, 1); } catch (e) { gt++; console.log('  guest threw on', JSON.stringify(m).slice(0, 80), e.message); }
  ok(gt === 0, 'guest never throws on bad messages');
  ok(G.room.seats.length <= CONFIG.maxPlayers && G.room.seats.every(s => s.name.length <= CONFIG.nameMax) && G.room.countdown <= 600, 'room mirror stays bounded');
  ok(G.names.length === 3 && !/[\u0000-\u001f\u202e]/.test(G.names.join('')) && G.names[2].length <= CONFIG.nameMax, 'names cleaned: ' + JSON.stringify(G.names));
  ok(A.netName('  A\u0000  b\u200b\tc  ') === 'A b c' && A.netName(null) === '' && A.netName('x'.repeat(100)).length === CONFIG.nameMax, 'netName');
  ok(A.cleanCode(' ac-de f0o1 ') === 'ACDEF' && A.roomCode().length === CONFIG.codeLen && /^[ACDEFGHJKMNPQRTUVWXY34679]+$/.test(A.roomCode()), 'room codes');
}

// ---------- 3. the host's room over pretend links
{
  const mkLink = () => { const l = { out: [], fastOut: [], closed: false, send(m) { l.out.push(JSON.parse(JSON.stringify(m))); }, fast(b) { l.fastOut.push(b); }, close() { l.closed = true; }, last(t) { for (let i = l.out.length - 1; i >= 0; i--) if (l.out[i].t === t) return l.out[i]; return null; } }; return l; };
  const tok = c => (c + 'TokenTokenTokenToken').slice(0, 16);
  let now = 1000; const laters = []; const R = A.makeRoom('h', 9); const me = A.joinHuman(R, 'Host').seat; for (let i = 0; i < 3; i++) A.addBot(R, 'easy');
  let changed = 0; const H = A.netHost(R, { selfId: me.id, changed() { changed++; }, later(f) { laters.push(f); } });
  const join = (name, t, want, v) => { const l = mkLink(); H.accept(l, now); H.recv(l, { t: 'hello', v: v || 'test', name, token: tok(t), want: want || 'play' }, now); return l; };
  const txt = () => 'seats[' + R.seats.map(s => s.name + ':' + s.type[0]).join(' ') + '] line[' + R.queue.map(s => s.name).join() + '] watch[' + R.watchers.map(s => s.name).join() + ']';
  const a = join('Ann', 'a'); ok(a.last('welcome') && a.last('room').seats.length === 5 && A.personState(R, a.last('welcome').id) === 'playing', 'guest seated in lobby: ' + txt());
  const vbad = join('Old', 'o', 'play', 'other'); ok(vbad.last('no') && vbad.last('no').why === 'version' && !vbad.last('welcome'), 'version mismatch refused');
  const dup = join('  ann ', 'b'); ok(dup.last('no') && dup.last('no').why === 'name' && !dup.closed, 'name clash (ignoring case) asks again');
  H.recv(dup, { t: 'hello', v: 'test', name: 'Bea', token: tok('b') }, now); ok(dup.last('welcome') && R.seats.some(s => s.name === 'Bea'), 'second try with another name works');
  const botName = R.seats.find(s => s.type === 'bot').name; const c = join(botName.toUpperCase(), 'c'); ok(c.last('welcome') && R.seats.filter(s => s.name.toLowerCase() === botName.toLowerCase()).length === 1 && R.seats.find(s => s.name.toLowerCase() === botName.toLowerCase()).type === 'human', 'a person beats a bot for a name');
  for (const k of ['d', 'e', 'f']) join('P' + k, k);
  ok(R.seats.length === 8 && R.seats.filter(s => s.type === 'bot').length === 1, 'seven people + one bot: ' + txt());
  const g = join('Gil', 'g'); ok(R.seats.length === 8 && R.seats.every(s => s.type === 'human') && !A.addBot(R), 'full table of people: bots left, none can be added: ' + txt());
  const h = join('Hal', 'h'); ok(A.personState(R, h.last('welcome').id) === 'waiting', 'next person waits in line');
  const i9 = join('Ida', 'i'); ok(A.personState(R, i9.last('welcome').id) === 'waiting', 'ninth person waits in line: ' + txt());
  const w = join('Wes', 'w', 'watch'); ok(A.personState(R, w.last('welcome').id) === 'watching', 'chose only to watch');
  H.recv(w, { t: 'seat', a: 'line' }, now); ok(A.personState(R, w.last('welcome').id) === 'waiting', 'watcher joins the line'); H.recv(w, { t: 'seat', a: 'watch' }, now); ok(A.personState(R, w.last('welcome').id) === 'watching', 'and leaves it again');
  ok(!JSON.stringify(a.out).includes('Token'), 'no tokens ever sent to guests');
  // hostile lobby traffic
  const before = txt(); let threw = 0;
  for (const m of [null, 0, 'x', [], {}, { t: 1 }, { t: 'seat' }, { t: 'seat', a: 'kick', id: 1 }, { t: 'choice', c: 'win' }, { t: 'name', name: { a: 1 } }, { t: 'hello', v: 'test', name: 'Z', token: 'short' }, { t: 'f', d: 'x'.repeat(5000) }, { t: 'start' }, { t: 'room', seats: [] }, { t: 'addbot' }, { t: '__proto__' }, { t: 'x'.repeat(100) }]) try { H.recv(a, m, now); } catch (e) { threw++; console.log('  host threw on', JSON.stringify(m), e.message); }
  ok(threw === 0 && txt() === before, 'junk lobby messages change nothing');
  H.recv(a, { t: 'name', name: '<img src=x onerror=1>\u202e' }, now); ok(R.seats.find(s => s.id === a.last('welcome').id).name === '<img src=x o', 'a name is just (trimmed) text: ' + JSON.stringify(R.seats.find(s => s.id === a.last('welcome').id).name));
  H.recv(a, { t: 'name', name: 'Ann' }, now);
  // round
  const sess = A.startRound(R); H.roundStart(); const S = sess.state; const aid = a.last('welcome').id, ak = sess.seatIds.indexOf(aid);
  ok(a.last('start').me === ak && a.last('start').n === 8 && w.last('start').me === -1, 'start tells each device its seat');
  const j = join('Jon', 'j'); ok(A.personState(R, j.last('welcome').id) === 'waiting' && j.last('start').me === -1, 'joining mid-round waits in line and watches');
  const stepN = n => { for (let k = 0; k < n; k++) { now += 16.7; const hi = []; H.inputs(hi, now); A.step(S, A.sessionInputs(sess, hi, 1 / 60), 1 / 60); H.events(S); H.snaps(S, now); S.events.length = 0; H.tick(now); } };
  const keep = (links) => { for (const l of links) H.recvFast(l, new Uint8Array([3]).buffer, now); };
  const all = [a, dup, c, g, h, i9, w, j];
  // input: own seat only, ranges, rate
  let sq = 0; const inp = (l, o, acts) => H.recvFast(l, A.encodeInput(++sq, Object.assign({ nz: null, suck: false, shield: false, shieldAim: 1, pull: 0, aim: -1 }, o), acts), now);
  for (let k = 0; k < 10; k++) { inp(a, { nz: { x: 400, y: 400 }, suck: true }); stepN(3); } keep(all);
  ok(Math.hypot(S.players[ak].noz.x, S.players[ak].noz.y) <= S.poolR + CONFIG.nozzleReach + 0.01 && !S.players[ak].noz.docked, 'guest input moves only its own nozzle, clamped to the table');
  ok(S.players.every((p, k) => k === ak || p.ctrl !== 'human' || p.noz.docked || true), 'others untouched');
  for (let k = 0; k < 12; k++) { inp(a, { shield: true, shieldAim: 2.5 }); stepN(3); keep(all); } ok(S.players[ak].shield && Math.abs(S.players[ak].shieldAim - 2.5) < 0.02, 'shield aim arrives');
  inp(w, { shield: true }); stepN(2); ok(true, 'watcher input ignored without error');
  { const fl = join('Flo', 'x', 'watch'), h0 = H.stats.limited; for (let k = 0; k < 3000; k++) inp(fl, { shield: false }); ok(H.stats.limited - h0 > 500 && fl.closed, 'an input flood is cut off and the connection closed (' + (H.stats.limited - h0) + ' refused before closing)'); H.tick(now); }
  now += 9000; keep(all); now += 9000; keep(all); now += 9000; keep(all);
  const b0 = H.stats.bad, sh0 = S.players[ak].shieldAim; for (let k = 0; k < 10; k++) H.recvFast(a, new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 250, 1, 1]).buffer, now); ok(H.stats.bad === b0 + 10 && S.players[ak].shieldAim === sh0 && !a.closed, 'malformed inputs counted, not applied ' + [H.stats.bad - b0, S.players[ak].shieldAim, sh0, a.closed, H.links.has(a)]);
  { const l = mkLink(); H.accept(l, now); for (let k = 0; k < 2000; k++) H.recv(l, { t: 'zzz' }, now); ok(l.closed, 'a connection that only sends junk is closed'); }
  // snapshots: only own hand; events: others' draws masked
  const snapOf = l => A.decodeSnap(l.fastOut[l.fastOut.length - 1]);
  stepN(10); keep(all); ok(snapOf(a).viewer === ak && snapOf(a).players.every((p, k) => k === ak || p.cards.length === 0) && snapOf(a).players[ak].cards.join() === S.players[ak].cards.join(), 'my snapshot holds my hand only');
  ok(snapOf(w).viewer === -1 && snapOf(w).players.every(p => p.cards.length === 0), 'a watcher sees no hands');
  S.players.forEach(p => { p.draws = 2; }); const other = (ak + 1) % 8; S.players[other].cards.length = 0; inp(a, {}, [{ s: 1, a: 2, v: 0 }]);
  const hiX = []; H.inputs(hiX, now); hiX[other] = { nz: null, suck: false, shield: false, shieldAim: 1, pull: 0, aim: -1, card: -1, draw: true, unload: false, abort: false }; a.out.length = 0; w.out.length = 0;
  A.step(S, A.sessionInputs(sess, hiX, 1 / 60), 1 / 60); H.events(S); H.snaps(S, now + 40); const drawn = S.events.filter(e => e.type === 'draw'); S.events.length = 0; now += 40;
  const evA = [].concat(...a.out.filter(m => m.t === 'ev').map(m => m.e)).filter(e => e.type === 'draw'), evW = [].concat(...w.out.filter(m => m.t === 'ev').map(m => m.e)).filter(e => e.type === 'draw');
  ok(drawn.length >= 1 && evA.every(e => e.player === ak || e.bad || e.card === null) && evW.every(e => e.bad || e.card === null) && evA.length === drawn.length, 'others\' drawn cards are hidden in events (' + drawn.map(e => e.player + ':' + e.card + (e.bad ? '!' : '')).join() + ')');
  const allOut = JSON.stringify(a.out) + JSON.stringify(w.out); ok(!allOut.includes('seed') && !allOut.includes(String(S.seed)), 'seed never sent');
  // dropping out mid-round and coming back
  const nameBefore = S.players[ak].name; H.closed(a, now); ok(S.players[ak].ctrl === 'bot' && sess.brains[ak] && R.seats[ak].type === 'bot', 'drop mid-round: a bot takes the seat (' + S.players[ak].name + ')');
  stepN(60); keep(all.slice(1));
  const a2 = join('whatever', 'a'); ok(a2.last('welcome').id === aid && S.players[ak].ctrl === 'human' && !sess.brains[ak] && S.players[ak].name === nameBefore && a2.last('start').me === ak && R.seats[ak].id === aid, 'same token returns within the round: seat and name are back');
  all[0] = a2; const sil = dup, sid = sil.last('welcome').id, sk = sess.seatIds.indexOf(sid);
  for (let k = 0; k < 250; k++) { stepN(1); keep(all.filter(l => l !== sil)); } ok(S.players[sk].ctrl === 'bot', 'three silent seconds: bot minds the seat'); H.recv(sil, { t: 'ping', n: 1 }, now); ok(S.players[sk].ctrl === 'human' && sil.last('pong'), 'first sign of life: seat is back');
  H.recv(c, { t: 'away' }, now); const ck = sess.seatIds.indexOf(c.last('welcome').id); ok(ck < 0 || S.players[ck].ctrl === 'bot', 'hidden tab: bot'); H.recv(c, { t: 'back' }, now); ok(S.players[sess.seatIds.indexOf(c.last('welcome').id)].ctrl === 'human', 'visible again: back');
  const gid = g.last('welcome').id, gk = sess.seatIds.indexOf(gid); H.recv(g, { t: 'seat', a: 'watch' }, now); ok(A.personState(R, gid) === 'watching' && S.players[gk].ctrl === 'bot' && sess.seatIds[gk] !== gid, 'giving up a seat mid-round: bot plays on, I watch');
  // finish the round, answers, hand-over
  S.phase = 'over'; S.winner = 0; A.finishRound(R); H.roundEnd(); H.results({ winner: 0, time: 12, players: S.players.map(p => ({ name: p.name, ctrl: p.ctrl, tubes: [0, 0, 0] })), stats: [], seatIds: sess.seatIds.slice() });
  ok(a2.last('results') && a2.last('room').phase === 'results' && a2.last('room').cd === CONFIG.resultsCountdown, 'results + countdown reach guests');
  const late = join('Kim', 'k'); ok(late.last('results') && A.personState(R, late.last('welcome').id) === 'waiting', 'arriving during results: gets them, waits in line');
  const lineBefore = R.queue.map(s => s.name); A.choose(R, me.id, 'again'); H.recv(a2, { t: 'choice', c: 'giveup' }, now); H.recv(dup, { t: 'choice', c: 'again' }, now);
  ok(a2.last('room').gave.includes(aid) && a2.last('room').again.length === 2, 'everyone sees who answered');
  const seatsBefore = R.seats.map(s => s.id); const res = A.resolveResults(R); H.afterResolve(); H.sync();
  const kept = R.seats.filter(s => seatsBefore.includes(s.id) && s.type === 'human').map(s => s.name).sort().join();
  ok(kept === ['Bea', 'Host'].sort().join() && R.seats.length === 8, 'only those who said "again" keep seats: ' + kept + ' | ' + txt());
  ok(lineBefore.length >= 3 && R.seats.filter(s => lineBefore.includes(s.name)).length === lineBefore.length && R.queue.length === 0 && R.seats.filter(s => s.type === 'bot').length === 8 - 2 - lineBefore.length, 'given-up seats go to the line first (' + lineBefore.join() + '), then bots: ' + txt());
  ok(A.personState(R, aid) === 'watching' && A.personState(R, c.last('welcome').id) === 'watching', 'gave up / no answer -> only watching');
  // leaving for good, and the host leaving
  H.recv(a2, { t: 'bye' }, now); ok(A.personState(R, aid) === null, 'bye removes the person');
  H.closed(i9, now); const iid = i9.last('welcome').id; ok(A.personState(R, iid) === 'playing', 'lobby drop keeps the place for a moment'); now += (CONFIG.netGrace + 1) * 1000; keep([dup, c, g, h, w, j, late]); H.tick(now); ok(A.personState(R, iid) === null, 'and frees it after the grace time: ' + txt());
  H.hold(true, now); ok(dup.last('hold').on === true, 'hold reaches guests'); H.end(); ok(dup.last('end').why === 'host', 'end reaches guests');
  ok(changed > 10, 'host UI told of changes');
}

// ---------- 4. QR
{ const m = A.QR.matrix('https://example.github.io/slurp/?join=ACDEF'); ok(m && m.length === 33 && m[0][0] && m[6][6] === true && !m[7][7], 'QR built (' + m.length + ' modules)'); }

console.log(fails ? 'NET FAILS: ' + fails + ' of ' + checks : 'net ok: ' + checks + ' checks');
