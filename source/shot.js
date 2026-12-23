// node shot.js <name> <w> <h> <bots> [scenario]  -> shots/<name>.png ; prints console errors
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const [name, w, h, bots, scen = 'play', touch = '1'] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2, hasTouch: touch === '1', isMobile: touch === '1' });
  const page = await ctx.newPage(); const errs = [];
  page.on('console', m => { if ((m.type() === 'error' || m.type() === 'warning') && !/ReadPixels/.test(m.text())) errs.push(m.type() + ': ' + m.text()); }); page.on('pageerror', e => errs.push('PAGEERROR ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')));
  await page.route('**/pixi.min.js', r => r.fulfill({ path: require('./qaenv').PIXI_JS, contentType: 'application/javascript' }));
  await page.goto(require('./qaenv').PAGE); await page.waitForTimeout(700);
  
  const shot = n => page.screenshot({ path: `${require('./qaenv').SHOTS}/${name}${n ? '_' + n : ''}.png` });
  if (scen === 'lobby') { await shot(); }
  else {
    await page.evaluate(n => { const R = GAME.room; while (R.seats.filter(s => s.type === 'bot').length > n) removeBot(R, R.seats.filter(s => s.type === 'bot').pop().id); while (R.seats.filter(s => s.type === 'bot').length < n) addBot(R, 'normal'); }, +bots);
    if (scen === 'watch') await page.click('#watch'); else await page.click('#play');
    await page.waitForTimeout(scen === 'long' ? 12000 : 2500);
    const info = await page.evaluate(() => { const L = VIEW.L, me = VIEW.state.me; return me < 0 ? { me } : { me, dock: VIEW.dockAt(me), cannon: VIEW.cannonAt(me), suck: L.suck, shield: L.shield, cx: L.cx, cy: L.cy, R: L.R, fan: L.fan.map(f => ({ x: f.x, y: f.y, kind: f.kind })), P: L.P[me] }; });
    if (scen === 'play' || scen === 'long' || scen === 'watch') await shot();
    if (scen === 'states') {
      const cdp = await ctx.newCDPSession(page);
      const tp = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([id, x, y]) => ({ id, x, y, radiusX: 4, radiusY: 4, force: 1 })) });
      // nozzle out + suck (two fingers)
      await tp('touchStart', [[1, info.dock.x, info.dock.y]]); 
      for (let i = 1; i <= 10; i++) { await tp('touchMove', [[1, info.dock.x + (info.cx - info.dock.x) * i / 10, info.dock.y + (info.cy + 30 - info.dock.y) * i / 10]]); await page.waitForTimeout(30); }
      await tp('touchStart', [[1, info.cx, info.cy + 30], [2, info.suck.x, info.suck.y]]);
      await page.waitForTimeout(450); await shot('nozzle');
      const st = await page.evaluate(() => { const p = GAME.room.session.state.players[GAME.me]; return { suck: GAME.ui.suck, nozzle: GAME.ui.nozzle, target: p.target, want: p.wantSuck, docked: p.noz.docked }; }); console.log('multi-touch nozzle+suck', JSON.stringify(st));
      await page.waitForTimeout(1500); const tubes = await page.evaluate(() => { const p = GAME.room.session.state.players[GAME.me]; return p.tubes.map(t => t.length).join(',') + ' ammo ' + p.ammo.length; }); console.log('after sucking 2s:', tubes);
      await tp('touchEnd', []); await page.waitForTimeout(300);
      // give me ammo then pull plunger
      await page.evaluate(() => { const S = GAME.room.session.state, p = S.players[GAME.me]; for (const b of S.balls) if (b.state === 0 && p.ammo.length < 2) { b.kind = p.ammo.length ? 'heavy' : 'knock'; b.shell = 1; b.state = 3; p.ammo.push(b.id); } });
      const kx = info.cannon.x, ky = info.P.y + 16;
      await tp('touchStart', [[3, kx, ky]]); for (let i = 1; i <= 8; i++) { await tp('touchMove', [[3, kx - 4 * i, ky + 7 * i]]); await page.waitForTimeout(30); }
      await page.waitForTimeout(500); await shot('plunger');
      await tp('touchEnd', []); await page.waitForTimeout(250);
      console.log('fired:', await page.evaluate(() => GAME.room.session.state.shots.length + ' shots in flight, ammo ' + GAME.room.session.state.players[GAME.me].ammo.length));
      // shield + aim, with an incoming shot
      await page.evaluate(() => { const S = GAME.room.session.state, me = GAME.me; const o = S.players[(me + 1) % S.n]; for (const b of S.balls) if (b.state === 0 && !o.ammo.length) { b.kind = 'knock'; b.shell = 1; b.state = 3; o.ammo.push(b.id); } S.shots.push({ id: S.shotSeq++, from: o.id, to: me, ball: o.ammo.shift(), kind: 'knock', card: null, color: S.balls[0].color, toColor: -1, t: 0.2, dur: 3, refl: false, piece: false, split: 0, o1: -1, o2: -1, oU: 0 }); S.balls[S.shots[S.shots.length - 1].ball].state = 4; S.shots[S.shots.length-1].color = S.balls[S.shots[S.shots.length - 1].ball].color; });
      await tp('touchStart', [[4, info.shield.x, info.shield.y]]); await page.waitForTimeout(60);
      await tp('touchStart', [[4, info.shield.x, info.shield.y], [5, info.cx - 60, info.cy]]); await page.waitForTimeout(400); await shot('shield');
      console.log('shield state', await page.evaluate(() => { const p = GAME.room.session.state.players[GAME.me]; return JSON.stringify({ shield: p.shield, aim: p.shieldAim.toFixed(2) }); }));
      await tp('touchEnd', []); await page.waitForTimeout(200);
      // card pick
      const f = info.fan[info.fan.length - 1]; await tp('touchStart', [[6, f.x, f.y]]); await page.waitForTimeout(300); await shot('cards');
      await tp('touchMove', [[6, info.shield.x, info.shield.y]]); await page.waitForTimeout(200); await tp('touchEnd', []);
      console.log('after cancel, cards:', await page.evaluate(() => GAME.room.session.state.players[GAME.me].cards.length));
    }
  }
  console.log(name, errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no console errors');
  await b.close();
})();
