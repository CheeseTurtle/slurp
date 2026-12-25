// drives the results / give-up / spectator / lobby flow in the real page
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage(); const errs = [];
  page.on('console', m => { if ((m.type() === 'error' || m.type() === 'warning') && !/ReadPixels/.test(m.text())) errs.push(m.text()); }); page.on('pageerror', e => errs.push('PAGEERROR ' + e.message + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
  await page.route('**/pixi.min.js', r => r.fulfill({ path: require('./qaenv').PIXI_JS, contentType: 'application/javascript' }));
  await page.goto(require('./qaenv').PAGE); await page.waitForTimeout(500);
  const FEELQ = process.env.FEEL || 'new', FEEL = FEELQ === 'old' ? 'old' : 'new'; await page.click(FEEL === 'old' ? '#feelold' : '#feelnew'); if (FEEL === 'new') await page.click(FEELQ === 'newfull' ? '#gfull' : '#gsimple'); console.log('feel:', await page.evaluate(() => CONFIG.feel));   // FEEL=old | new (Simple, the default) | newfull (new feel, Everything)
  const say = async (l) => console.log(l, JSON.stringify(await page.evaluate(() => ({ phase: GAME.room.phase, me: GAME.me, seats: GAME.room.seats.map(s => s.name + ':' + s.type[0]).join(' '), watchers: GAME.room.watchers.map(s => s.name).join(), vis: ['lobby', 'results', 'pause'].filter(k => document.getElementById(k).classList.contains('on')).join() }))));
  // name field
  await page.fill('input.sname', '  Sam   the   Great Person '); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  console.log('name ->', await page.inputValue('input.sname'));
  await page.fill('input.sname', 'pip'); await page.keyboard.press('Enter'); await page.waitForTimeout(100); await say('took a bot name');
  for (let i = 0; i < 6; i++) { await page.click('#addbot', { force: true }).catch(() => { }); await page.waitForTimeout(80); }
  console.log('addbot disabled:', await page.evaluate(() => document.getElementById('addbot').disabled + ' "' + document.getElementById('addbot').textContent + '"'));
  await page.waitForTimeout(600); await page.screenshot({ path: require('./qaenv').SHOTS + '/f_lobby8.png' });
  await page.click('.srow .chip.x'); await page.waitForTimeout(400);
  await page.click('#play'); await page.waitForTimeout(600); await say('playing');
  // typing keys while in game should work, and a hit on me shows text
  await page.evaluate(() => { const S = GAME.room.session.state, me = GAME.me; for (const b of S.balls) if (b.state === 0 && b.color === 0 && S.players[me].tubes[0].length < 3) { b.state = 2; S.players[me].tubes[0].push(b.id); }
    const o = S.players[(me + 1) % S.n]; let k = 0; for (const b of S.balls) if (b.state === 0 && b.color === 0 && k < 2) { b.kind = k ? 'heavy' : 'knock'; b.shell = 1; b.state = 4; S.shots.push({ id: S.shotSeq++, from: o.id, to: me, ball: b.id, kind: b.kind, card: null, color: 0, toColor: -1, t: 0.55 + k * 0.1, dur: 1, refl: false, piece: false, split: 0, o1: -1, o2: -1, oU: 0 }); k++; } });
  await page.waitForTimeout(650); await page.screenshot({ path: require('./qaenv').SHOTS + '/f_hit.png' });
  // fast-forward to the end of the round
  await page.evaluate(() => { const s = GAME.room.session; for (let i = 0; i < 60 * 1500 && s.state.phase === 'play'; i++) { step(s.state, sessionInputs(s, [], 1 / 60), 1 / 60); s.state.events.length = 0; } });
  await page.waitForTimeout(6000); await say('after round'); await page.screenshot({ path: require('./qaenv').SHOTS + '/f_results.png' });
  await page.click('#giveup'); await page.waitForTimeout(250); await page.screenshot({ path: require('./qaenv').SHOTS + '/f_giveup.png' }); await page.waitForTimeout(900); await say('gave up -> watching');
  await page.evaluate(() => { const s = GAME.room.session; for (let i = 0; i < 60 * 1500 && s.state.phase === 'play'; i++) { step(s.state, sessionInputs(s, [], 1 / 60), 1 / 60); s.state.events.length = 0; } });
  await page.waitForTimeout(6000); await say('watched round over'); await page.screenshot({ path: require('./qaenv').SHOTS + '/f_results_watch.png' });
  await page.click('#takeback'); await page.evaluate(() => { GAME.room.countdown = 0.2; }); await page.waitForTimeout(1200); await say('took spot back');
  await page.evaluate(() => { const s = GAME.room.session; for (let i = 0; i < 60 * 1500 && s.state.phase === 'play'; i++) { step(s.state, sessionInputs(s, [], 1 / 60), 1 / 60); s.state.events.length = 0; } });
  await page.waitForTimeout(6000); await page.evaluate(() => { GAME.room.countdown = 0.2; }); await page.waitForTimeout(1200); await say('unattended countdown');
  await page.click('#watch'); await page.waitForTimeout(500); await say('watch bots');
  await page.click('#menu'); await page.waitForTimeout(300); await say('menu from watching');
  console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no console errors');
  await b.close();
})();
