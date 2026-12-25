// shared set-up for the multiplayer browser tests (netplay.js): a local PeerJS broker and pages pointed at it.
// The CDN and the public broker are not reachable from the sandbox, so PeerJS and the broker come from npm:
//   NET_MODULES = a folder with `peer` and `peerjs` installed (npm i peer peerjs@1.5.5)
const path = require('path'), fs = require('fs');
const { PIXI_JS, SHOTS, PAGE } = require('./qaenv');
const MODS = process.env.NET_MODULES || require('path').join(__dirname, 'node_modules');
const PEER_JS = path.join(MODS, 'peerjs/dist/peerjs.min.js');
const PORT = +(process.env.BROKER_PORT || 9000);
const CFG = { broker: { host: '127.0.0.1', port: PORT, path: '/slurp', secure: false }, iceServers: [] };
function broker() { const { PeerServer } = require(path.join(MODS, 'peer')); return PeerServer({ port: PORT, path: '/slurp', host: '127.0.0.1' }); }
/* one device = one browser context. opts: { viewport, cfg (extra CONFIG), storage (keep the context), touch } */
async function device(browser, name, opts = {}) {
  const ctx = opts.ctx || await browser.newContext({ viewport: opts.viewport || { width: 390, height: 700 }, deviceScaleFactor: 1, hasTouch: opts.touch !== false, isMobile: opts.touch !== false });
  const page = await ctx.newPage(); const errs = [];
  page.on('console', m => { if ((m.type() === 'error' || m.type() === 'warning') && !/ReadPixels|GPU stall|WebGL|ERR_FAILED|Failed to load resource|WebSocket connection to/.test(m.text())) errs.push(name + ': ' + m.text()); });
  page.on('pageerror', e => errs.push(name + ': PAGEERROR ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
  await page.route('**/pixi.min.js', r => r.fulfill({ path: PIXI_JS, contentType: 'application/javascript' }));
  await page.route('**/peerjs.min.js', r => (opts.noPeerLib ? r.abort() : r.fulfill({ path: PEER_JS, contentType: 'application/javascript' })));
  await page.addInitScript(cfg => { window.SLURP_CFG = cfg; }, Object.assign({}, CFG, opts.cfg || {}));
  await page.addInitScript(f => { try { if (!localStorage.getItem('slurp.feel')) { localStorage.setItem('slurp.feel', f === 'old' ? 'old' : 'new'); localStorage.setItem('slurp.game', f === 'newfull' ? 'full' : 'simple'); } } catch (e) { } }, process.env.FEEL || 'new');   // FEEL=old | new (Simple, the default) | newfull
  await page.goto(PAGE + (opts.query || '')); await page.waitForFunction(() => typeof GAME !== 'undefined' && (document.getElementById('lobby').classList.contains('on') || document.getElementById('join').classList.contains('on') || document.getElementById('note').classList.contains('on')));
  return { name, ctx, page, errs };
}
async function host(d) { await d.page.click('#hostbtn'); await d.page.waitForFunction(() => GAME.mode === 'host', null, { timeout: 15000 }); return d.page.evaluate(() => GAME.code); }
async function join(d, code, name, want) {
  if (!(await d.page.evaluate(() => document.getElementById('join').classList.contains('on')))) await d.page.click('#joinbtn');
  await d.page.fill('#jcode', code); await d.page.fill('#jname', name); await d.page.click(want === 'watch' ? '#jwatch' : '#jgo');
}
const joined = d => d.page.waitForFunction(() => GAME.mode === 'guest' && GAME.netState === 'in', null, { timeout: 20000 });
const state = d => d.page.evaluate(() => { const R = GAME.room, vis = ['lobby', 'results', 'pause', 'join', 'note'].filter(k => document.getElementById(k).classList.contains('on')).join();
  return { mode: GAME.mode, phase: R.phase, me: GAME.me, seats: R.seats.map(s => s.name + ':' + s.type[0]).join(' '), line: R.queue.map(s => s.name).join(), watch: R.watchers.map(s => s.name).join(), vis, note: document.getElementById('note').classList.contains('on') ? document.getElementById('ntitle').textContent : '' }; });
const sleep = ms => new Promise(r => setTimeout(r, ms));
module.exports = { broker, device, host, join, joined, state, sleep, SHOTS, CFG, PEER_JS, PAGE };
