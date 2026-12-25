// Several real browser contexts playing one hosted game over WebRTC, through a local PeerJS broker.
//   node netplay.js            all scenarios
//   node netplay.js basic      one scenario by name (basic, table, flow, rejoin, hostgone, rooms, hostile, lag, errors)
const { chromium } = require('playwright'); const E = require('./netenv');
const only = process.argv[2] || '', CONFIG_MAXHAND = 5; let fails = 0, checks = 0; const errs = [];
const ok = (c, m) => { checks++; console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) { fails++; process.exitCode = 1; } };
const sleep = E.sleep, small = { width: 320, height: 520 };
const until = async (d, fn, arg, ms) => { try { await d.page.waitForFunction(fn, arg, { timeout: ms || 15000, polling: 100 }); return true; } catch (e) { return false; } };
const mk = async (b, name, opts) => { const d = await E.device(b, name, Object.assign({ viewport: small }, opts || {})); errs.push(d.errs); return d; };
const st = E.state;
/* This sandbox has 2 CPU cores and no GPU: drawing ten pages in software starves everything else. For the load numbers the final
   GPU draw is switched off on every page (game, networking, interpolation and scene-building all still run); screenshots switch it back on. */
const draw = (d, on) => d.page.evaluate(on => { const r = VIEW.app.renderer; if (!r.__render) r.__render = r.render; r.render = on ? r.__render : () => { }; }, on);
const shot = async (d, name) => { await draw(d, true); await sleep(250); await d.page.screenshot({ path: E.SHOTS + '/' + name + '.png' }); };
const FEELQ = process.env.FEEL || 'new', BOTS0 = FEELQ === 'old' ? 3 : 2;   // the new feel opens on a smaller table (two bots), and its Simple game has no cards
/* a simple player for a guest (or the host): drags the nozzle to the nearest ball it may take, sucks, and fires now and then */
const autoplay = d => d.page.evaluate(() => { clearInterval(window.__auto); let k = 0; window.__auto = setInterval(() => {
  const V = GAME.lastV, me = GAME.me, ui = GAME.ui; if (!V || me < 0 || V.phase !== 'play' || !VIEW.L || VIEW.state.me !== me) { ui.nozzle = ui.suck = ui.pulling = false; return; }
  const p = V.players[me]; k++;
  if ((p.ammo.length || p.loaded) && k % 60 > 50) { ui.nozzle = false; ui.suck = false; ui.pulling = true; ui.pull = 0.9; ui.aim = (me + 1 + (k >> 6) % (V.n - 1)) % V.n; return; }
  ui.pulling = false;
  let best = null, bd = 1e9; for (const b of V.balls) { if (b.state !== 0 || !canTake(p, b)) continue; const dd = Math.hypot(b.x - p.noz.x, b.y - p.noz.y) + (b.id * 7 + me * 13) % 20; if (dd < bd) { bd = dd; best = b; } }
  if (!best) { ui.nozzle = false; ui.suck = false; return; }
  const q = VIEW.w2s(best.x, best.y); ui.nozzle = true; ui.nx = q.x; ui.ny = q.y; ui.suck = true; }, 50); });
const stopAuto = d => d.page.evaluate(() => { clearInterval(window.__auto); const ui = GAME.ui; ui.nozzle = ui.suck = ui.pulling = false; });
const hostInfo = d => d.page.evaluate(() => { const s = GAME.room.session; if (!s) return null; const S = s.state; return { t: S.t, phase: S.phase, n: S.n, players: S.players.map((p, i) => ({ name: p.name, ctrl: p.ctrl, tubes: p.tubes.map(t => t.length), ammo: p.ammo.length, cards: p.cards.slice(), held: p.tubes.reduce((a, t) => a + t.length, 0) })), audit: auditBalls(S) }; });
const endRound = d => d.page.evaluate(() => { const S = GAME.room.session.state; if (S.phase === 'play') { S.phase = 'over'; S.winner = 0; S.events.push({ type: 'win', player: 0 }); } });
const netStats = d => d.page.evaluate(() => ({ t: performance.now(), link: Object.assign({}, LINK.stats), host: GAME.host ? Object.assign({}, GAME.host.stats) : null, guest: GAME.guest ? Object.assign({ rtt: GAME.guest.rtt, loop: GAME.guest.loop, delay: GAME.guest.delay, jit: GAME.guest.jit }, GAME.guest.stats) : null, fps: VIEW.state.fps }));
const tap = d => d.page.evaluate(() => { // record everything this guest receives from the host
  const G = GAME.guest; if (!G || G.__tap) return; G.__tap = { msgs: [], snaps: [] }; const r = G.recv, f = G.recvFast;
  G.recv = (m, now) => { G.__tap.msgs.push(JSON.stringify(m)); return r(m, now); }; G.recvFast = (b, now) => { if (G.__tap.snaps.length < 4000) G.__tap.snaps.push(b.slice(0)); return f(b, now); }; });
const table = async (b, nGuests, opts) => { // a host and n guests seated in its lobby
  const H = await mk(b, 'host', opts && opts.host); const code = await E.host(H); const gs = [];
  for (let i = 0; i < nGuests; i++) { const g = await mk(b, 'g' + (i + 1), opts && opts.guest); await E.join(g, code, 'Guest ' + (i + 1)); gs.push(g); }
  for (const g of gs) await E.joined(g); await sleep(300);
  return { H, gs, code, all: [H].concat(gs), close: async () => { for (const d of [H].concat(gs)) await d.ctx.close().catch(() => { }); } };
};

const S = {};
/* host + 1: the whole path once, with measurements of how quick a guest's own controls feel */
S.basic = async b => {
  console.log('\n== basic: host + 1 guest');
  const T = await table(b, 1), [H, G] = T.all;
  ok((await st(H)).seats === (await st(G)).seats && /Guest 1:h/.test((await st(G)).seats), 'guest is seated; both lobbies show the same table: ' + (await st(G)).seats);
  ok(await G.page.evaluate(() => getComputedStyle(document.getElementById('addbot')).display === 'none' || document.getElementById('addbot').offsetParent === null), 'guest has no bot controls');
  await H.page.screenshot({ path: E.SHOTS + '/net_host_lobby.png' }); await G.page.screenshot({ path: E.SHOTS + '/net_guest_lobby.png' });
  await H.page.click('#play'); ok(await until(G, () => GAME.room.phase === 'round' && GAME.me >= 0 && GAME.lastV), 'round starts on the guest, with a seat');
  await tap(G); await sleep(800);
  // 1) my own nozzle: drawn locally the very next frame
  const local = await G.page.evaluate(() => new Promise(res => { const ui = GAME.ui, me = GAME.me, c = VIEW.L; ui.nozzle = true; ui.nx = c.cx; ui.ny = c.cy; const t0 = performance.now(); let n = 0;
    const f = () => { n++; if (!GAME.lastV.players[me].noz.docked) res({ ms: performance.now() - t0, frames: n }); else if (n < 200) requestAnimationFrame(f); else res(null); }; requestAnimationFrame(f); }));
  ok(local && local.frames <= 2, 'own nozzle moves on screen within ' + (local ? local.frames + ' frame(s), ' + local.ms.toFixed(0) + ' ms (this headless browser draws slowly; a frame is 16 ms on a phone)' : '?'));
  // 2) something only the host decides: press SUCK over a ball, wait for the host's confirmation to arrive and to be drawn
  await G.page.evaluate(() => { const V = GAME.lastV, me = GAME.me, p = V.players[me]; let best = null, bd = 1e9; for (const b of V.balls) { if (b.state !== 0 || !canTake(p, b)) continue; const dd = Math.hypot(b.x, b.y); if (dd < bd) { bd = dd; best = b; } } const q = VIEW.w2s(best.x, best.y); GAME.ui.nx = q.x; GAME.ui.ny = q.y; }); await sleep(500);
  const hostDec = await G.page.evaluate(() => new Promise(res => { const G = GAME.guest, me = GAME.me; GAME.ui.suck = true; const t0 = performance.now(); let arr = 0, n = 0;
    const f = () => { n++; const top = G.snaps[G.snaps.length - 1], now = performance.now(); if (!arr && top && top.players[me].wantSuck && top.players[me].target >= 0) arr = now - t0;
      const b = GAME.lastV.balls[GAME.lastV.players[me].target]; if (arr && b && b.prog && b.prog[me] > 0) res({ arrived: arr, drawn: now - t0, beamAt: window.__beam || 0 }); else if (n < 400) requestAnimationFrame(f); else res({ arrived: arr, drawn: -1 }); };
    const g = () => { if (GAME.lastV.players[me].target >= 0) window.__beam = performance.now() - t0; else requestAnimationFrame(g); }; requestAnimationFrame(g); requestAnimationFrame(f); }));
  const ns = await netStats(G);
  ok(hostDec.drawn > 0, 'suck: beam drawn locally after ' + (hostDec.beamAt || 0).toFixed(0) + ' ms; host\'s answer arrived after ' + hostDec.arrived.toFixed(0) + ' ms and was drawn (ball starts to give) after ' + hostDec.drawn.toFixed(0) + ' ms | ping ' + ns.guest.rtt.toFixed(0) + ' ms, input->echo ' + ns.guest.loop.toFixed(0) + ' ms, drawn ' + ns.guest.delay.toFixed(0) + ' ms behind, ' + ns.fps.toFixed(0) + ' fps here');
  // 3) play for real through the UI state, both sides
  await autoplay(G); await autoplay(H); await sleep(9000);
  const hi = await hostInfo(H), gk = hi.players.findIndex(p => p.name === 'Guest 1');
  ok(hi.players[gk].ctrl === 'human' && hi.players[gk].held + hi.players[gk].ammo > 0 && !hi.audit, 'guest\'s inputs play its own seat on the host: tubes ' + hi.players[gk].tubes + ' ammo ' + hi.players[gk].ammo + ' (audit ' + (hi.audit || 'ok') + ')');
  await stopAuto(G); await stopAuto(H); await sleep(700);
  const cmp = await Promise.all([hostInfo(H), G.page.evaluate(() => GAME.lastV.players.map(p => ({ tubes: p.tubes.map(t => t.length), ammo: p.ammo.length, cards: p.cards.slice(), cardCount: p.cardCount, name: p.name })))]);
  ok(cmp[1][gk].cards.join() === cmp[0].players[gk].cards.join() && cmp[1].every((p, i) => i === gk || p.cards.length === 0) && cmp[1].every((p, i) => p.cardCount === cmp[0].players[i].cards.length && p.name === cmp[0].players[i].name), 'guest sees its own hand (' + cmp[1][gk].cards.join() + ') and only counts for the others');
  await G.page.screenshot({ path: E.SHOTS + '/net_guest_play.png' }); await H.page.screenshot({ path: E.SHOTS + '/net_host_play.png' });
  // 4) what crossed the wire to this guest
  const leak = await H.page.evaluate(() => ({ seed: GAME.room.session.state.seed, rseed: GAME.room.seed, tok: Object.values(GAME.host.people).map(p => p.token) }));
  const got = await G.page.evaluate(L => { const T = GAME.guest.__tap, all = T.msgs.join('\n'); let hands = 0, others = 0, draws = 0, hidden = 0; const me = GAME.me;
    for (const b of T.snaps) { const V = decodeSnap(b); if (!V) continue; V.players.forEach((p, i) => { if (p.cards.length) { if (i === V.viewer) hands++; else others++; } }); }
    for (const s of T.msgs) { const m = JSON.parse(s); if (m.t === 'ev') for (const e of m.e) if (e.type === 'draw' && e.player !== me) { draws++; if (e.card === null || e.bad) hidden++; } }
    return { msgs: T.msgs.length, snaps: T.snaps.length, kinds: [...new Set(T.msgs.map(s => JSON.parse(s).t))].join(), hands, others, draws, hidden, hasSeed: /seed/i.test(all) || all.includes(String(L.seed)) || all.includes(String(L.rseed)), hasTok: L.tok.some(t => all.includes(t)), keys: [...new Set(all.match(/"[a-zA-Z]+":/g))].join('') }; }, leak);
  ok(got.others === 0 && (got.hands > 0 || FEELQ === 'new') && got.draws === got.hidden && !got.hasSeed && !got.hasTok, 'received data: ' + got.snaps + ' snapshots, ' + got.msgs + ' messages (' + got.kinds + '); other hands in them: ' + got.others + '; others\' draws ' + got.draws + ' all hidden; seed: ' + got.hasSeed + '; tokens: ' + got.hasTok);
  await T.close();
};

/* host + 3, then + 7: bandwidth, snapshot size, host cost; full table; line; watcher; name clash; mid-round join */
S.table = async b => {
  for (const n of [3, 7]) {
    console.log('\n== table: host + ' + n + ' guests');
    const T = await table(b, n), H = T.H; let s = await st(H);
    ok((s.seats.match(/:/g) || []).length === (n === 7 ? 8 : n + 1 + BOTS0) && (s.seats.match(/:h/g) || []).length === n + 1, 'lobby: ' + s.seats);
    if (n === 7) {
      ok(!/:b/.test(s.seats) && await H.page.evaluate(() => document.getElementById('addbot').disabled), 'full table of people: every bot has left and no bot can be added');
      const dupe = await mk(b, 'dupe'); await E.join(dupe, T.code, 'guest 3'); ok(await until(dupe, () => /taken/.test(document.getElementById('jmsg').textContent)), 'name clash (ignoring case) asks for another: "' + await dupe.page.evaluate(() => document.getElementById('jmsg').textContent) + '"');
      await dupe.page.fill('#jname', 'Nina'); await dupe.page.click('#jgo'); await E.joined(dupe); await sleep(300); s = await st(dupe);
      ok(s.line === 'Nina' && s.vis === 'lobby', 'ninth person waits in line: line[' + s.line + ']'); T.gs.push(dupe); T.all.push(dupe);
      const w = await mk(b, 'watcher'); await E.join(w, T.code, 'Wim', 'watch'); await E.joined(w); await sleep(300); ok((await st(H)).watch === 'Wim', 'someone who chose just to watch: watch[' + (await st(H)).watch + ']'); T.gs.push(w); T.all.push(w);
      await H.page.screenshot({ path: E.SHOTS + '/net_host_lobby_full.png' }); await dupe.page.screenshot({ path: E.SHOTS + '/net_guest_inline.png' });
    }
    await H.page.click('#play'); for (const g of T.gs) await until(g, () => GAME.room.phase === 'round' && GAME.lastV);
    const mes = await Promise.all(T.all.map(d => d.page.evaluate(() => GAME.me)));
    ok(new Set(mes.filter(v => v >= 0)).size === n + 1 && mes.filter(v => v < 0).length === T.all.length - n - 1, 'each device plays a different seat: ' + mes.join());
    if (n === 3) { // someone arrives mid-round
      const late = await mk(b, 'late'); await E.join(late, T.code, 'Late'); await E.joined(late); await until(late, () => GAME.room.phase === 'round' && GAME.lastV); s = await st(late);
      ok(s.line === 'Late' && s.me === -1 && s.vis === '' && await late.page.evaluate(() => document.getElementById('hudnote').textContent.includes('line')), 'joining mid-round: in line, watching the round (' + await late.page.evaluate(() => document.getElementById('hudnote').textContent) + ')');
      await late.page.screenshot({ path: E.SHOTS + '/net_late_watching.png' }); T.gs.push(late); T.all.push(late);
    }
    for (const d of T.all) { await autoplay(d); await draw(d, false); }
    // host cost: time inside the networking calls, and inside the whole frame
    await H.page.evaluate(() => { const h = GAME.host, m = window.__cost = { net: 0, calls: 0, t0: performance.now(), frames: 0 }; for (const k of ['inputs', 'events', 'snaps', 'tick', 'recv', 'recvFast']) { const f = h[k]; h[k] = function () { const t = performance.now(); try { return f.apply(h, arguments); } finally { m.net += performance.now() - t; m.calls++; } }; }
      const raf = () => { m.frames++; requestAnimationFrame(raf); }; requestAnimationFrame(raf); });
    await sleep(1500); const a0 = await Promise.all(T.all.map(netStats)); await sleep(10000); const a1 = await Promise.all(T.all.map(netStats));
    const dt = (a1[0].t - a0[0].t) / 1000, hs0 = a0[0].host, hs1 = a1[0].host, peers = T.all.length - 1;
    const cost = await H.page.evaluate(() => { const m = window.__cost, s = (performance.now() - m.t0) / 1000; const S = GAME.room.session.state, sess = GAME.room.session, V0 = performance.now(); let nn = 0; for (let i = 0; i < 300; i++) { const b = encodeSnap(viewFor(S, i % S.n, true), { seq: i, ms: i, ack: 0, evk: 0 }); nn += b.byteLength; } const enc = (performance.now() - V0) / 300;
      return { netMsPerSec: m.net / s, fps: m.frames / s, encMs: enc }; });
    const down = T.gs.map((g, i) => (a1[i + 1].link.fastInBytes - a0[i + 1].link.fastInBytes) / dt), up = T.gs.map((g, i) => (a1[i + 1].link.fastOutBytes - a0[i + 1].link.fastOutBytes) / dt);
    const snapsPerPeer = (hs1.snaps - hs0.snaps) / dt / peers, meanSnap = (hs1.snapBytes - hs0.snapBytes) / (hs1.snaps - hs0.snaps);
    console.log('  numbers (' + peers + ' connected devices, ' + (await hostInfo(H)).n + ' seats): snapshots ' + snapsPerPeer.toFixed(1) + '/s each, mean ' + meanSnap.toFixed(0) + ' B, largest ' + hs1.maxSnap + ' B');
    console.log('  per guest: down ' + (Math.min(...down) / 1024).toFixed(1) + '-' + (Math.max(...down) / 1024).toFixed(1) + ' kB/s, up ' + (Math.min(...up.filter((v, i) => mes[i + 1] >= 0)) / 1024).toFixed(2) + '-' + (Math.max(...up) / 1024).toFixed(2) + ' kB/s (players), host sends ' + ((a1[0].link.fastOutBytes - a0[0].link.fastOutBytes) / dt / 1024).toFixed(1) + ' kB/s in all; reliable messages host->all ' + ((a1[0].link.relOut - a0[0].link.relOut) / dt).toFixed(1) + '/s');
    console.log('  host: networking code ' + cost.netMsPerSec.toFixed(1) + ' ms per second of play (' + (cost.netMsPerSec / 10).toFixed(2) + '% of one core), one snapshot costs ' + (cost.encMs * 1000).toFixed(0) + ' µs to build; host page ' + cost.fps.toFixed(0) + ' frames/s here');
    console.log('  guests: ping ' + a1.slice(1).map(x => x.guest.rtt.toFixed(0)).join('/') + ' ms, drawn behind ' + a1.slice(1).map(x => x.guest.delay.toFixed(0)).join('/') + ' ms, fps ' + a1.slice(1).map(x => x.fps.toFixed(0)).join('/') + ', frames with nothing new ' + a1.slice(1).map(x => ((x.guest.starved - 0) / Math.max(1, x.guest.frames) * 100).toFixed(0) + '%').join('/'));
    ok(a1.every(x => x.link.slowFast < 30) && a1.slice(1).every(x => x.guest.badSnap === 0 && x.guest.badMsg === 0), 'snapshots and inputs travel on the unreliable channel (fallback sends: ' + a1.map(x => x.link.slowFast).join() + '), nothing malformed');
    const hi = await hostInfo(H); ok(!hi.audit && hi.players.filter(p => p.ctrl === 'human').length === n + 1 && hi.players.filter(p => p.ctrl === 'human' && p.held + p.ammo > 0).length >= n, 'everyone is really playing: ' + hi.players.map(p => p.name + (p.ctrl === 'bot' ? '(bot)' : '') + ' ' + p.tubes.join('')).join(', '));
    if (n === 7) { for (const d of T.all) await stopAuto(d); await shot(T.gs[0], 'net_guest_8p'); await shot(H, 'net_host_8p'); }
    await T.close();
  }
};

/* results, the line, give up and hand-over, watcher choices, back to lobby */
S.flow = async b => {
  console.log('\n== flow: results, line and hand-over (host + 3, table of 4)');
  const H = await mk(b, 'host'); await H.page.evaluate(() => { const R = GAME.room; R.max = 4; }); const code = await E.host(H);   // a small table so a line forms quickly
  const g = []; for (const nm of ['Ann', 'Bo', 'Cy']) { const d = await mk(b, nm); await E.join(d, code, nm); await E.joined(d); g.push(d); }
  await sleep(300); ok((await st(H)).seats.replace(/Captain/, 'Host') === 'Host:h Ann:h Bo:h Cy:h', 'three people replaced the three bots: ' + (await st(H)).seats);
  const q = []; for (const nm of ['Dee', 'Eli']) { const d = await mk(b, nm); await E.join(d, code, nm); await E.joined(d); q.push(d); }
  const w = await mk(b, 'Wes'); await E.join(w, code, 'Wes', 'watch'); await E.joined(w); await sleep(300);
  let s = await st(g[0]); ok(s.line === 'Dee,Eli' && s.watch === 'Wes', 'all seats are people: newcomers wait in line[' + s.line + '], watch[' + s.watch + ']');
  await q[1].page.click('#gseat'); await sleep(300); ok((await st(H)).line === 'Dee' && (await st(H)).watch === 'Wes,Eli', 'leaving the line -> only watching'); await q[1].page.click('#gseat'); await sleep(300); ok((await st(H)).line === 'Dee,Eli', 'and joining it again');
  await H.page.click('#play'); for (const d of g.concat(q, [w])) await until(d, () => GAME.room.phase === 'round' && GAME.lastV); await sleep(1500);
  await endRound(H); const all = [H].concat(g, q, [w]);
  for (const d of all) ok(await until(d, () => document.getElementById('results').classList.contains('on'), null, 9000), d.name + ' sees the results');
  await sleep(400); await g[0].page.screenshot({ path: E.SHOTS + '/net_results_player.png' }); await q[0].page.screenshot({ path: E.SHOTS + '/net_results_inline.png' });
  ok(await g[0].page.evaluate(() => /Choose within \d+ s/.test(document.getElementById('rcount').textContent) && document.querySelectorAll('#rqueue .wait').length === 2), 'results show the countdown and the line as a second row: "' + await g[0].page.evaluate(() => document.getElementById('rcount').textContent + '" / ' + document.getElementById('rqueue').textContent));
  await g[0].page.click('#again'); await g[1].page.click('#giveup'); await sleep(500);   // Ann again, Bo gives up, Cy says nothing, host again
  ok(await H.page.evaluate(() => [...document.querySelectorAll('#rseats .seat')].map(c => c.dataset.c).join()) === ',again,giveup,', 'answers show on every device: ' + await H.page.evaluate(() => [...document.querySelectorAll('#rseats .seat')].map(c => c.dataset.c || '-').join()));
  await H.page.click('#again'); await H.page.evaluate(() => { GAME.room.countdown = 1.2; });
  await sleep(1500); await g[0].page.screenshot({ path: E.SHOTS + '/net_results_swap.png' });
  for (const d of all) await until(d, () => GAME.room.phase === 'round' && GAME.room.round === 2 && GAME.lastV); await sleep(500);
  s = await st(H); ok(/Captain:h Ann:h Dee:h Eli:h/.test(s.seats) && s.line === '' && s.watch.split(',').sort().join() === 'Bo,Cy,Wes', 'next round: given-up and unanswered seats went to the line in order: ' + s.seats + ' | watch[' + s.watch + ']');
  ok((await st(q[0])).me >= 0 && (await st(g[1])).me === -1 && (await st(g[2])).me === -1, 'Dee now plays; Bo (gave up) and Cy (no answer) only watch');
  await g[1].page.click('#menu'); await sleep(200); await g[1].page.screenshot({ path: E.SHOTS + '/net_guest_menu.png' }); await g[1].page.click('#pseat'); await sleep(400); ok((await st(H)).line === 'Bo', 'a watcher can join the line from the menu mid-round: line[' + (await st(H)).line + ']');
  await endRound(H); for (const d of all) await until(d, () => document.getElementById('results').classList.contains('on'), null, 9000);
  for (const d of [g[0], q[0], q[1]]) await d.page.click('#giveup'); await H.page.click('#giveup'); await sleep(2500);   // everyone steps down: one seat to Bo (line), the rest to bots
  for (const d of all) await until(d, () => GAME.room.phase === 'round' && GAME.room.round === 3 && GAME.lastV); s = await st(H);
  ok((s.seats.match(/Bo:h/) || []).length === 1 && (s.seats.match(/:b/g) || []).length === 3, 'spots given up go to the line first, then to bots: ' + s.seats);
  await endRound(H); await until(H, () => document.getElementById('results').classList.contains('on'), null, 9000); await sleep(300); await H.page.evaluate(() => { GAME.room.countdown = 0.5; }); await sleep(2500);
  s = await st(H); ok(s.phase === 'lobby' && s.vis === 'lobby' && (await st(g[0])).vis === 'lobby', 'nobody answers: everyone is back in the lobby (' + s.phase + '), no endless bot rounds');
  for (const d of all) await d.ctx.close();
};

/* refresh and rejoin; a guest dropping; a hidden tab */
S.rejoin = async b => {
  console.log('\n== rejoin: refresh, drop, hidden tab (host + 2)');
  const T = await table(b, 2), [H, A, B] = T.all; await H.page.click('#play'); for (const d of T.gs) await until(d, () => GAME.room.phase === 'round' && GAME.me >= 0 && GAME.lastV);
  const seatA = (await st(A)).me; await autoplay(A); await sleep(2500); const before = (await hostInfo(H)).players[seatA];
  await A.page.reload(); await sleep(150); let hi = await hostInfo(H);
  ok(await until(H, k => GAME.room.session.state.players[k].ctrl === 'bot', seatA, 6000), 'guest refreshes mid-round: a bot takes the seat at once (' + (await hostInfo(H)).players[seatA].name + ')');
  ok(await until(A, () => GAME.mode === 'guest' && GAME.room.phase === 'round' && GAME.me >= 0 && GAME.lastV, null, 20000), 'the refreshed page walks back in by itself (invite link + remembered token)');
  hi = await hostInfo(H); ok((await st(A)).me === seatA && hi.players[seatA].ctrl === 'human' && hi.players[seatA].name === 'Guest 1' && hi.players[seatA].held >= before.held - 1, 'same seat, same name, tubes kept: ' + hi.players[seatA].tubes + ' (was ' + before.tubes + ')');
  // hidden tab
  await B.page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  const seatB = await B.page.evaluate(() => GAME.guest.me); ok(await until(H, k => GAME.room.session.state.players.some(p => p.ctrl === 'bot' && !['Pip', 'Mo', 'Juno'].includes(p.name)) || GAME.room.away.length > 0, null, 4000) && (await H.page.evaluate(() => GAME.room.away.length)) === 1, 'guest hides its tab: bot minds the seat');
  await B.page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  ok(await until(H, () => GAME.room.away.length === 0, null, 4000) && await until(B, () => GAME.me >= 0, null, 4000), 'tab visible again: seat is back');
  // host hides its tab: guests are told, the game waits, then carries on
  await H.page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  ok(await until(A, () => document.getElementById('note').classList.contains('on') && /host's screen is off/.test(document.getElementById('ntitle').textContent), null, 4000), 'host hides its tab: guests see "' + await A.page.evaluate(() => document.getElementById('ntitle').textContent) + '"');
  await A.page.screenshot({ path: E.SHOTS + '/net_guest_hold.png' });
  await H.page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  ok(await until(A, () => !document.getElementById('note').classList.contains('on'), null, 4000) && (await st(A)).me === seatA, 'host is back: the note clears and play continues');
  // a guest vanishes for good
  await B.ctx.close(); ok(await until(H, () => GAME.room.away.length === 1, null, 15000), 'guest device disappears: bot takes the seat (' + (await hostInfo(H)).players.map(p => p.name + ':' + p.ctrl[0]).join(' ') + ')');
  await endRound(H); await until(H, () => document.getElementById('results').classList.contains('on'), null, 9000); await sleep(300);
  let s = await st(H); ok(!/Guest 2/.test(s.seats + s.line + s.watch), 'after the round the vanished guest is gone from the room: ' + s.seats);
  // refresh in the lobby keeps the name and gets a seat again
  await H.page.click('#rlobby'); await until(A, () => GAME.room.phase === 'lobby' && document.getElementById('lobby').classList.contains('on')); await A.page.reload();
  ok(await until(A, () => GAME.mode === 'guest' && GAME.room.phase === 'lobby', null, 20000) && /Guest 1:h/.test((await st(H)).seats) && ((await st(H)).seats.match(/Guest 1/g) || []).length === 1, 'refresh in the lobby: back in, once: ' + (await st(H)).seats);
  await H.ctx.close(); await A.ctx.close();
};

/* the host stops, or just disappears */
S.hostgone = async b => {
  console.log('\n== hostgone: host stops / host vanishes (host + 2)');
  let T = await table(b, 2); await T.H.page.click('#play'); for (const d of T.gs) await until(d, () => GAME.room.phase === 'round' && GAME.lastV); await sleep(600);
  await T.H.page.click('#menu'); await T.H.page.click('#pstop');
  for (const d of T.gs) ok(await until(d, () => document.getElementById('note').classList.contains('on') && /host ended/.test(document.getElementById('ntitle').textContent), null, 6000), d.name + ': "' + await d.page.evaluate(() => document.getElementById('ntitle').textContent + '" / "' + document.getElementById('ntext').textContent + '" [' + document.getElementById('nbtn1').textContent + ']'));
  await T.gs[0].page.screenshot({ path: E.SHOTS + '/net_host_ended.png' }); await T.gs[0].page.click('#nbtn1'); let s = await st(T.gs[0]);
  ok(s.mode === 'solo' && s.vis === 'lobby' && /Play alone/.test(await T.gs[0].page.evaluate(() => document.getElementById('play').textContent)), 'one tap and the guest is at its own start screen, able to play alone');
  s = await st(T.H); ok(s.mode === 'solo' && s.vis === 'lobby' && !/Guest/.test(s.seats), 'the host is back at its own table: ' + s.seats);
  await T.close();
  T = await table(b, 2, { guest: { cfg: { netRetry: 6 } } }); await T.H.page.click('#play'); for (const d of T.gs) await until(d, () => GAME.room.phase === 'round' && GAME.lastV); await sleep(600);
  const t0 = Date.now(); await T.H.ctx.close();   // the tab is simply gone: no goodbye
  ok(await until(T.gs[0], () => document.getElementById('note').classList.contains('on') && /Lost the host/.test(document.getElementById('ntitle').textContent), null, 12000), 'host vanishes mid-round: guest says "' + await T.gs[0].page.evaluate(() => document.getElementById('ntitle').textContent + '" / "' + document.getElementById('ntext').textContent) + '" after ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  ok(await until(T.gs[0], () => /host left/.test(document.getElementById('ntitle').textContent), null, 30000), 'then gives up: "' + await T.gs[0].page.evaluate(() => document.getElementById('ntitle').textContent + '" [' + document.getElementById('nbtn1').textContent + ']') + ' after ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s (retry window shortened to 6 s for the test; 25 s normally)');
  await T.gs[0].page.screenshot({ path: E.SHOTS + '/net_host_left.png' }); await T.gs[0].page.click('#nbtn1'); ok((await st(T.gs[0])).vis === 'lobby' && (await st(T.gs[0])).mode === 'solo', 'and is back at the start, not frozen');
  for (const d of T.gs) await d.ctx.close();
  // a host's refresh reopens the same code and guests find it again
  T = await table(b, 1); await T.H.page.reload();
  ok(await until(T.H, () => GAME.mode === 'host', null, 20000) && await T.H.page.evaluate(() => GAME.code) === T.code, 'host refreshes: the same room code reopens (' + T.code + ')');
  ok(await until(T.gs[0], () => GAME.mode === 'guest' && GAME.netState === 'in' && GAME.room.seats.some(s => s.name === 'Guest 1'), null, 25000) && /Guest 1:h/.test((await st(T.H)).seats), 'and the guest rejoins the new lobby by itself: ' + (await st(T.H)).seats);
  await T.close();
};

/* two rooms on the same broker at the same time */
S.rooms = async b => {
  console.log('\n== rooms: two separate games at once');
  const T1 = await table(b, 2), T2 = await table(b, 2);
  ok(T1.code !== T2.code, 'two hosts, two codes: ' + T1.code + ' and ' + T2.code);
  await T2.gs[0].page.fill('#seats input.sname', 'Zed'); await T2.gs[0].page.keyboard.press('Enter'); await sleep(500);
  await T1.H.page.click('#play'); await sleep(1500); const a = await st(T1.gs[0]), c = await st(T2.gs[0]);
  ok(a.phase === 'round' && c.phase === 'lobby' && /Zed:h/.test((await st(T2.H)).seats) && !/Zed/.test(a.seats), 'room 1 plays while room 2 is still in its lobby; a rename in room 2 stays in room 2');
  await T2.H.page.click('#play'); await sleep(1500); for (const d of T1.all.concat(T2.all)) await autoplay(d); await sleep(4000);
  const h1 = await hostInfo(T1.H), h2 = await hostInfo(T2.H); ok(!h1.audit && !h2.audit && h1.players.length === 3 + BOTS0 && h2.players.length === 3 + BOTS0 && Math.abs(h1.t - h2.t) > 0.5, 'both rounds run independently (clocks ' + h1.t.toFixed(1) + ' s and ' + h2.t.toFixed(1) + ' s)');
  await T1.close(); await T2.close();
};

/* a guest that lies */
S.hostile = async b => {
  console.log('\n== hostile: a guest sending rubbish (host + 2)');
  const T = await table(b, 2), [H, A, B] = T.all; await H.page.click('#play'); for (const d of T.gs) await until(d, () => GAME.room.phase === 'round' && GAME.me >= 0 && GAME.lastV); await sleep(500);
  const before = await hostInfo(H), sB = (await st(B)).me, sA = (await st(A)).me;
  // 1) well-formed packets with lies in them: inputs can only ever move the sender's own seat
  await A.page.evaluate(() => { const l = GAME.link, G = GAME.guest, real = l.fast; let k = 0; window.__real = real;   // every packet this page sends is swapped for a forged one
    l.fast = () => real(encodeInput((G.seq = (G.seq + 1) & 0x7fff), { nz: { x: 500, y: -500 }, suck: true, shield: false, shieldAim: 9, pull: 0, aim: (k++) % 8 }, [{ s: (G.actSeq = (G.actSeq + 1) & 255), a: 1, v: 4 }])); });
  await sleep(1500); let hi = await hostInfo(H); const nz = await H.page.evaluate(() => { const S = GAME.room.session.state; return S.players.map(p => ({ r: Math.hypot(p.noz.x, p.noz.y), docked: p.noz.docked, lim: S.poolR + CONFIG.nozzleReach })); });
  await A.page.evaluate(() => { GAME.link.fast = window.__real; });
  ok(hi.players[sA].ctrl === 'human' && nz[sA].r <= nz[sA].lim + 0.01 && !nz[sA].docked && nz[sB].docked && nz[0].docked && !hi.audit, 'forged inputs (aimed at every seat, far off the table) move only the sender\'s own nozzle, kept on the table (r ' + nz[sA].r.toFixed(1) + ', edge ' + nz[sA].lim.toFixed(1) + '); other people\'s nozzles stay docked');
  await A.page.evaluate(() => GAME.link.send({ t: 'name', name: 'Renamed' })); await sleep(400); ok((await hostInfo(H)).players[sA].name === 'Guest 1', 'a rename mid-round is refused: still "' + (await hostInfo(H)).players[sA].name + '"');
  // 2) rubbish: wrong types, forged host messages, oversized and non-JSON text, random bytes
  const sent = await A.page.evaluate(() => { const l = GAME.link, ch = l.ch; let n = 0; const junk = [null, 1, 'str', [1, 2], {}, { t: 5 }, { t: 'start', n: 2, me: 0 }, { t: 'room', seats: [] }, { t: 'seat', a: 'kick', id: 2 }, { t: 'choice', c: 'win' }, { t: 'name', name: { toString: 1 } },
      { t: 'hello', v: CONFIG.build, name: 'Captain', token: 'A'.repeat(16) }, { t: 'ev', i: 0, e: [{ type: 'win', player: 0 }] }, { t: 'results', winner: 1 }, { t: 'end', why: 'host' }, { t: 'f', d: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAA' }, { t: 'f', d: '<script>alert(1)</script>' }, { t: 'x'.repeat(4000) }, { t: 'seat', a: 'line', extra: 'y'.repeat(12000) }];
    for (const j of junk) { try { l.main.send(JSON.stringify(j)); n++; } catch (e) { } }
    for (const raw of ['', 'not json', '{', '[1,2', 'null', '{"__proto__":{"t":"hello"}}', '{"t":"name","name":"' + 'x'.repeat(30000) + '"}']) { try { l.main.send(raw); n++; } catch (e) { } } try { l.main.send(new Uint8Array(100).buffer); n++; } catch (e) { }
    const B = (a) => new Uint8Array(a).buffer; const pk = [[], [1], [2, 0, 0], [1, 0, 1, 255, 0, 0, 0, 0, 0, 0, 0, 0], [1, 0, 2, 7, 127, 255, 127, 255, 255, 255, 9, 0], [1, 0, 3, 1, 0, 0, 0, 0, 0, 255, 255, 3, 1, 1, 200, 2, 9, 0, 3, 4, 0], new Array(5000).fill(7)];
    for (const p of pk) { try { ch.send(B(p)); n++; } catch (e) { } }
    for (let i = 0; i < 200; i++) { const u = new Uint8Array(12 + 3 * (i % 4)); for (let k = 0; k < u.length; k++) u[k] = (Math.random() * 256) | 0; u[0] = 1; try { ch.send(u.buffer); n++; } catch (e) { } }
    return n; });
  await sleep(1200); hi = await hostInfo(H); let hs = await H.page.evaluate(() => Object.assign({ links: GAME.host.links.size, away: GAME.room.away.length }, GAME.host.stats)), s = await st(H);
  ok(hi.phase === 'play' && hi.n === before.n && !hi.audit && /Captain:h/.test(s.seats) && hi.players[sB].ctrl === 'human' && hi.players[sB].name === 'Guest 2' && hi.players[0].name === 'Captain' && s.mode === 'host', sent + ' junk messages and packets: the round goes on untouched (' + hs.bad + ' counted as bad; host and the other guest keep their seats and names; audit ok)');
  ok(hs.links === 1 && hs.away === 1 && hi.players[sA].ctrl === 'bot', 'the host closed that connection after the burst; a bot minds the seat');
  ok(await until(A, k => GAME.mode === 'guest' && GAME.netState === 'in' && GAME.me === k, sA, 15000), '(an honest page that only lost its connection gets back in by itself, same seat)');
  // 3) a flood of well-formed traffic
  await A.page.evaluate(() => { window.__f = setInterval(() => { const l = GAME.link, G = GAME.guest; if (!l || !G) return; for (let i = 0; i < 300; i++) { try { l.ch.send(encodeInput((G.seq = (G.seq + 1) & 0x7fff), { nz: null, suck: false, shield: true, shieldAim: 1, pull: 0, aim: -1 }, [])); l.main.send('{"t":"ping","n":1}'); } catch (e) { } } }, 10); });
  ok(await until(H, () => GAME.host.stats.limited > 2000, null, 12000), 'a flood of valid-looking messages is refused by the rate limit');
  ok(await until(H, () => GAME.host.links.size === 1, null, 12000), 'and that connection is closed too');
  await A.page.evaluate(() => clearInterval(window.__f));
  hs = await H.page.evaluate(() => Object.assign({ links: GAME.host.links.size }, GAME.host.stats)); hi = await hostInfo(H);
  ok(hi.phase === 'play' && hi.players[sB].ctrl === 'human' && !hi.audit, 'everyone else plays on (' + hs.limited + ' messages refused)');
  // a hostile HOST: a guest must survive it too
  const r = await B.page.evaluate(() => { const G = GAME.guest; let threw = 0; const junk = [{ t: 'room', seats: [{ id: 1, name: '<img src=x onerror=window.__pwn=1>', type: 'human' }], phase: 'lobby' }, { t: 'start', n: 2, me: 1, names: ['<script>window.__pwn=1</script>', 'b'], ctrl: [] }, { t: 'ev', i: 0, e: [{ type: 'hit', target: 5, from: 9 }, { type: 'card', player: 0, card: 'toString' }] }, { t: 'results', players: [{ name: '<b onmouseover=window.__pwn=1>x</b>' }, {}], winner: 0, stats: [] }, { t: 's', d: 'AgAA' }];
    for (const j of junk) { try { G.recv(j, performance.now()); } catch (e) { threw++; } } const u = new Uint8Array(300); for (let i = 0; i < 300; i++) { for (let k = 0; k < 300; k++) u[k] = (Math.random() * 256) | 0; u[0] = 2; try { G.recvFast(u.buffer.slice(0), performance.now()); } catch (e) { threw++; } }
    return new Promise(res => setTimeout(() => res({ threw, pwn: !!window.__pwn, html: document.querySelector('#rseats .sname') ? document.querySelector('#rseats .sname').innerHTML : document.querySelector('#seats .sname') ? document.querySelector('#seats .sname').innerHTML : '', imgs: document.querySelectorAll('#seats img:not(.pball), #rseats b, #rseats script').length }), 600)); });
  ok(r.threw === 0 && !r.pwn && r.imgs === 0 && /&lt;/.test(r.html), 'a lying host cannot inject markup either: names arrive as text (' + r.html + '), nothing ran');
  await T.close();
};

/* added delay and loss on every device */
S.lag = async b => {
  for (const sim of [{ delay: [25, 75], loss: 0.05, label: '25-75 ms each way (50-150 ms round trip), 5% loss' }, { delay: [50, 150], loss: 0.05, label: '50-150 ms each way (100-300 ms round trip), 5% loss' }]) {
    console.log('\n== lag: ' + sim.label + ' (host + 3)');
    const cfg = { netSim: { delay: sim.delay, loss: sim.loss } }, T = await table(b, 3, { host: { cfg }, guest: { cfg } }), H = T.H;
    await H.page.click('#play'); for (const d of T.gs) ok(await until(d, () => GAME.room.phase === 'round' && GAME.me >= 0 && GAME.lastV), d.name + ' in the round'); for (const d of T.all) { await autoplay(d); await draw(d, false); }
    // smoothness as drawn: largest jump of any pool ball between two drawn frames, and how often nothing new was there to draw
    await T.gs[0].page.evaluate(() => { const m = window.__sm = { maxJump: 0, jumps: 0, frames: 0, prev: null, evOrder: true, lastEv: -1 }; const f = () => { const V = GAME.lastV; if (V) { m.frames++; if (m.prev && m.prev.length === V.balls.length) for (let i = 0; i < V.balls.length; i++) { const a = m.prev[i], c = V.balls[i]; if (a.state === 0 && c.state === 0) { const d = Math.hypot(a.x - c.x, a.y - c.y); if (d > m.maxJump) m.maxJump = d; if (d > 12) m.jumps++; } } m.prev = V.balls.map(q => ({ state: q.state, x: q.x, y: q.y })); } requestAnimationFrame(f); }; requestAnimationFrame(f);
      const G = GAME.guest, r = G.recv; m.evN = 0; m.gap = 0; G.recv = (x, now) => { if (x && x.t === 'ev') { if (m.lastEv >= 0 && x.i !== m.lastEv) m.gap++; m.lastEv = x.i + x.e.length; m.evN += x.e.length; } return r(x, now); }; });
    await sleep(1500); const a0 = await Promise.all(T.all.map(netStats)); await sleep(12000); const a1 = await Promise.all(T.all.map(netStats));
    const hi = await hostInfo(H), g = a1[1].guest, g0 = a0[1].guest, sm = await T.gs[0].page.evaluate(() => window.__sm), hostEv = await H.page.evaluate(() => { const q = GAME.room.seats.find(x => x.name === 'Guest 1'); return GAME.host.people[q.id].evk; });
    ok(!hi.audit && hi.players.filter(p => p.ctrl === 'human').length === 4 && hi.players.filter(p => p.ctrl === 'human' && p.held + p.ammo > 0).length >= 3, 'still a playable game: nobody dropped to a bot, guests collect balls: ' + hi.players.map(p => p.name + (p.ctrl === 'bot' ? '(bot)' : '') + ' ' + p.tubes.join('')).join(', '));
    ok(sm.gap === 0 && sm.evN > 50 && hostEv - sm.lastEv >= 0 && hostEv - sm.lastEv < 40, 'events arrive exactly once and in order despite the loss (gaps ' + sm.gap + ', ' + sm.evN + ' events watched, numbered without a gap or repeat up to ' + sm.lastEv + '; host is at ' + hostEv + ')');
    console.log('  guest 1: ping ' + g.rtt.toFixed(0) + ' ms, input->echo ' + g.loop.toFixed(0) + ' ms, draws ' + g.delay.toFixed(0) + ' ms behind (jitter ' + g.jit.toFixed(0) + ' ms), snapshots received ' + (g.snaps - g0.snaps) + ' of ' + (a1[0].host.snaps - a0[0].host.snaps) / 3 + ' sent (' + a1[0].link.simDropped + ' dropped on purpose by the host in all), frames with nothing new ' + ((g.starved - g0.starved) / (g.frames - g0.frames) * 100).toFixed(1) + '%, out-of-order dropped ' + g.late);
    ok(sm.jumps <= 3, 'pool balls move smoothly on the guest: largest step between two drawn frames ' + sm.maxJump.toFixed(1) + ' units (a ball is 16 wide), ' + sm.jumps + ' jumps over 12 units in ' + sm.frames + ' frames');
    await T.close();
  }
};

/* every way joining can fail, each with its own plain message */
S.errors = async b => {
  console.log('\n== errors: wrong code, version, broker, blocked connection');
  const msg = d => d.page.evaluate(() => document.getElementById('ntitle').textContent + ' — ' + document.getElementById('ntext').textContent + ' [' + [document.getElementById('nbtn1'), document.getElementById('nbtn2')].filter(e => e.style.display !== 'none').map(e => e.textContent).join(' | ') + ']');
  const noted = (d, re, ms) => until(d, r => document.getElementById('note').classList.contains('on') && new RegExp(r).test(document.getElementById('ntitle').textContent), re, ms || 25000);
  const H = await mk(b, 'host'), code = await E.host(H);
  let d = await mk(b, 'wrong'); await E.join(d, 'AAAAA' === code ? 'CCCCC' : 'AAAAA', 'X'); ok(await noted(d, 'No game with that code'), 'wrong code: ' + await msg(d)); await d.page.screenshot({ path: E.SHOTS + '/net_err_code.png' });
  await d.page.click('#nbtn2'); await d.page.fill('#jcode', 'ab'); await d.page.click('#jgo'); ok(/5-character code/.test(await d.page.evaluate(() => document.getElementById('jmsg').textContent)), 'short code: "' + await d.page.evaluate(() => document.getElementById('jmsg').textContent) + '"'); await d.ctx.close();
  d = await mk(b, 'oldver'); await d.page.evaluate(() => { CONFIG.build = 'older-build'; }); await E.join(d, code, 'Old'); ok(await noted(d, 'Refresh the page'), 'different build: ' + await msg(d)); await d.page.screenshot({ path: E.SHOTS + '/net_err_version.png' }); ok(!/Old/.test((await st(H)).seats), 'and was not let in'); await d.ctx.close();
  d = await mk(b, 'nobroker', { cfg: { broker: { host: '127.0.0.1', port: 9, path: '/slurp', secure: false } } }); await E.join(d, code, 'X'); ok(await noted(d, "Can't reach the matchmaking"), 'broker unreachable (join): ' + await msg(d));
  await d.page.click('#nbtn2'); await d.page.click('#jback'); await d.page.click('#hostbtn'); ok(await noted(d, "Can't reach the matchmaking"), 'broker unreachable (host): same message'); await d.page.click('#nbtn2'); await d.page.click('#play'); await sleep(600); ok((await st(d)).phase === 'round' && (await st(d)).mode === 'solo', 'and playing alone still works afterwards'); await d.ctx.close();
  d = await mk(b, 'nolib', { noPeerLib: true }); await d.page.click('#hostbtn'); ok(await noted(d, "Can't reach the matchmaking"), 'PeerJS cannot be downloaded: ' + (await msg(d)).slice(0, 60) + '…'); await d.page.click('#nbtn2'); await d.page.click('#play'); await sleep(600); ok((await st(d)).phase === 'round', 'solo play never needs PeerJS'); await d.ctx.close();
  d = await mk(b, 'blocked'); await d.page.evaluate(() => { const R = window.RTCPeerConnection; window.RTCPeerConnection = function (c) { return new R(Object.assign({}, c, { iceTransportPolicy: 'relay' })); }; window.RTCPeerConnection.prototype = R.prototype; });   // no usable route between the two devices, as on an isolating Wi-Fi
  await E.join(d, code, 'X'); ok(await noted(d, "Couldn't connect to the host", 30000), 'devices cannot reach each other: ' + await msg(d)); await d.page.screenshot({ path: E.SHOTS + '/net_err_blocked.png' }); await d.ctx.close();
  // room gone: joined, then the host closes
  d = await mk(b, 'late', { query: '?join=' + code }); ok(await until(d, c => document.getElementById('join').classList.contains('on') && document.getElementById('jcode').value === c, code), 'opening the invite link goes straight to the join sheet with the code filled in'); await d.page.screenshot({ path: E.SHOTS + '/net_join_sheet.png' });
  await H.ctx.close(); await sleep(500); await d.page.fill('#jname', 'Late'); await d.page.click('#jgo'); ok(await noted(d, 'No game with that code'), 'room gone before joining: ' + await msg(d)); await d.ctx.close();
  d = await mk(b, 'hash', { query: '#' + code }); ok(await until(d, c => document.getElementById('jcode').value === c, code), 'a #CODE link works too'); await d.ctx.close();
};

(async () => {
  const ps = E.broker(); const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); const t0 = Date.now();
  for (const k of Object.keys(S)) { if (only && only !== k) continue; try { await S[k](b); } catch (e) { fails++; process.exitCode = 1; console.log('  FAIL scenario ' + k + ' threw: ' + (e.stack || e).toString().split('\n').slice(0, 4).join(' | ')); } }
  const all = [].concat(...errs); console.log('\n' + (all.length ? 'CONSOLE ERRORS (' + all.length + '):\n' + [...new Set(all)].slice(0, 30).join('\n') : 'no console errors on any device'));
  console.log((fails ? 'NETPLAY FAILS: ' + fails + ' of ' : 'netplay ok: ') + checks + ' checks, ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
  await b.close(); process.exit(process.exitCode || 0);
})();
