const { chromium } = require('playwright'); const path = require('path');
(async () => { const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1280, height: 800 } }); const errs = [];
  page.on('console', m => { if ((m.type() === 'error' || m.type() === 'warning') && !/ReadPixels/.test(m.text())) errs.push(m.text()); }); page.on('pageerror', e => errs.push('PAGEERROR ' + e.message + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
  await page.route('**/pixi.min.js', r => r.fulfill({ path: require('./qaenv').PIXI_JS, contentType: 'application/javascript' }));
  await page.goto(require('./qaenv').PAGE); await page.waitForTimeout(400);
  const FEELQ = process.env.FEEL || 'new', FEEL = FEELQ === 'old' ? 'old' : 'new'; await page.click(FEEL === 'old' ? '#feelold' : '#feelnew'); if (FEEL === 'new') await page.click(FEELQ === 'newfull' ? '#gfull' : '#gsimple'); console.log('feel:', await page.evaluate(() => CONFIG.feel));   // FEEL=old | new (Simple, the default) | newfull (new feel, Everything)
  await page.evaluate(() => { while (GAME.room.seats.length < 8) addBot(GAME.room, 'normal'); });
  await page.click('#play'); await page.waitForTimeout(1500);
  const I = await page.evaluate(() => { const L = VIEW.L, me = VIEW.state.me; return { dock: VIEW.dockAt(me), cannon: VIEW.cannonAt(me), cx: L.cx, cy: L.cy, R: L.R, P: L.P[me] }; });
  const st = () => page.evaluate(() => { const p = GAME.room.session.state.players[GAME.me]; return JSON.stringify({ tubes: p.tubes.map(t => t.length), ammo: p.ammo.length, cards: p.cards, loaded: p.loaded, shield: p.shield, aim: +p.shieldAim.toFixed(2), tgt: p.target, pick: GAME.ui.pick }); });
  // mouse drag nozzle from dock + Space, sweeping across the pile until 3 balls are in
  await page.mouse.move(I.dock.x, I.dock.y); await page.mouse.down(); await page.mouse.move(I.cx, I.cy, { steps: 8 }); if (FEEL === 'old') await page.keyboard.down('Space');   // new feel: the held mouse button is enough
  let got = 0; for (let k = 0; k < 40 && got < 3; k++) { await page.mouse.move(I.cx + Math.cos(k * 0.9) * I.R * 0.35, I.cy + Math.sin(k * 0.9) * I.R * 0.35, { steps: 4 }); await page.waitForTimeout(500); got = await page.evaluate(() => { const p = GAME.room.session.state.players[GAME.me]; return p.tubes.reduce((a, t) => a + t.length, 0) + p.ammo.length; }); }
  await page.screenshot({ path: require('./qaenv').SHOTS + '/desk_suck.png' });
  await page.keyboard.up('Space'); await page.mouse.up(); await page.waitForTimeout(300); console.log(FEEL === 'old' ? 'after mouse+space:' : 'after mouse alone:', await st(), got >= 3 ? 'ok' : 'BAD: fewer than 3 balls');
  // number key: hold = select, release = play; Esc cancels; Esc unloads
  await page.keyboard.down('1'); await page.waitForTimeout(150); console.log('holding 1:', await st()); await page.keyboard.press('Escape'); await page.keyboard.up('1'); await page.waitForTimeout(100); console.log('esc cancel:', await st());
  const idx = await page.evaluate(() => GAME.room.session.state.players[GAME.me].cards.findIndex(c => CARDS[c].tossed));
  if (idx >= 0) { await page.keyboard.press(String(idx + 1)); await page.waitForTimeout(250); console.log('tossed card loaded:', await st()); await page.screenshot({ path: require('./qaenv').SHOTS + '/desk_loaded.png' });
    // fire it: drag plunger
    await page.mouse.move(I.cannon.x, I.P.y + 16); await page.mouse.down(); await page.mouse.move(I.cannon.x + 30, I.P.y + 70, { steps: 6 }); await page.waitForTimeout(200); await page.screenshot({ path: require('./qaenv').SHOTS + '/desk_aim.png' }); await page.mouse.up(); await page.waitForTimeout(300);
    console.log('fired card:', await st(), await page.evaluate(() => JSON.stringify(GAME.room.session.state.shots.map(s => s.card || s.kind)))); }
  await page.mouse.move(I.cx - 200, I.cy - 100); const want = await page.evaluate(() => { const S = GAME.room.session.state, me = GAME.me, from = (me + 3) % S.n; S.shots.push({ id: S.shotSeq++, from, to: me, ball: -1, kind: 'knock', card: null, color: 0, toColor: -1, t: 0.7, dur: 2, refl: false, piece: true, split: 0, o1: from, o2: me, oU: 0 }); return +frontAngle(S.n, me, from).toFixed(2); });
  await page.keyboard.down('Shift'); await page.waitForTimeout(200); console.log('shift shield:', await st(), FEEL === 'new' ? 'auto-aim should be ' + want : 'aim follows the mouse'); await page.screenshot({ path: require('./qaenv').SHOTS + '/desk_shield.png' }); await page.keyboard.up('Shift');
  await page.keyboard.press('`'); await page.waitForTimeout(300); await page.screenshot({ path: require('./qaenv').SHOTS + '/desk_tune.png' });
  // rough frame cost in this headless (software GL) browser
  const fps = await page.evaluate(() => new Promise(res => { let n = 0, t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 > 3000) res((n / 3).toFixed(0)); else requestAnimationFrame(f); }; requestAnimationFrame(f); }));
  const cost = await page.evaluate(() => { const s = GAME.room.session, V = viewFor(s.state, GAME.me); const t0 = performance.now(); for (let i = 0; i < 200; i++) { V.events = []; VIEW.render(V, GAME.ui, 1 / 60); } const r = (performance.now() - t0) / 200; const t1 = performance.now(); for (let i = 0; i < 600; i++) { step(s.state, sessionInputs(s, [], 1 / 60), 1 / 60); s.state.events.length = 0; } return 'view build ' + r.toFixed(2) + ' ms/frame (JS only), sim+8 bots ' + ((performance.now() - t1) / 600).toFixed(3) + ' ms/step'; });
  console.log('headless fps', fps, '|', cost);
  console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no console errors'); await b.close(); })();
