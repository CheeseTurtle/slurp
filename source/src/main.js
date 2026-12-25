/* ============================================================
   8. GAME — input (touch / mouse / keys), the frame loop, lobby, results, hints and the tuning panel.
   All table state lives in one room object; nothing here is needed by the sim.
   ============================================================ */
const GAME = (() => {
  const $ = id => document.getElementById(id);
  const store = { get(k, d) { try { const v = localStorage.getItem('slurp.' + k); return v === null ? d : v; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('slurp.' + k, v); } catch (e) { } } };
  const soloRoom = makeRoom('local', ((Date.now() & 0xfffff) | 1));
  let room = soloRoom;            // a guest swaps this for a mirror of the host's room
  let mode = 'solo';              // 'solo' | 'host' | 'guest'
  let HN = null, GN = null, glink = null, lastV = null, lastRes = null, lobbyDirty = false, wl = null, netT = 0, pingT = 0, inT = 0, gOver = false, hostCode = '', hostWarn = '', myIdSolo = -1;
  const gs = { state: 'idle', code: '', name: '', want: 'play', since: 0, timer: 0 };
  let myId = -1, watching = false, paused = false, overT = -1, last = 0, started = false, stats = [], avatarURL = {}, countdownShown = -1, swapBusy = 0;
  const ui = { nozzle: false, nx: 0, ny: 0, suck: false, suckBtn: false, shield: false, shieldAim: Math.PI / 2, pulling: false, pull: 0, aim: -1, pick: { active: false, sel: -1, key: false }, touch: false, keys: false, mx: 0, my: 0 };
  const once = { card: -1, draw: false, unload: false, abort: false };
  const ptr = new Map(); let mainPtr = null;
  const hint = { step: store.get('hints', '') === 'done' ? 9 : 0, t: 0, shotsAtMe: 0 };

  const meIndex = () => { if (mode === 'guest') return GN && room.phase === 'round' ? GN.me : -1; const s = room.session; if (!s || room.phase !== 'round') return -1; const i = s.seatIds.indexOf(myId); return i >= 0 && !s.brains[i] ? i : -1; };

  /* ---------------- pointer input ---------------- */
  function roleFor(x, y) {
    const L = VIEW.L, u = L.u, me = VIEW.state.me; if (me < 0 || !L.suck) return null;
    if (L.suck.r > 0 && Math.hypot(x - L.suck.x, y - L.suck.y) < L.suck.r * 1.22) return 'suck';
    if (Math.hypot(x - L.shield.x, y - L.shield.y) < L.shield.r * 1.15) return ui.pick.active ? null : 'shield';
    for (const it of L.fan) if (Math.hypot(x - it.x, y - it.y) < 24 * u) return 'pick';
    if (mainPtr !== null) return null;
    if (ui.shield) return 'aim';
    if (CONFIG.dockGrab) { const d = VIEW.dockAt(me); if (Math.hypot(x - d.x, y - d.y) < 30 * u) return 'nozzle'; }   // taking hold of the parked nozzle is not a plunger pull
    return inTray(x, y) ? 'plunger' : 'nozzle';   // two big zones: my tray fires, everywhere else moves the nozzle
  }
  function inTray(x, y) { const L = VIEW.L, P = L.P[VIEW.state.me]; return Math.abs(x - (P.x + 11 * P.s * L.hs)) < 118 * P.s + 6 && y > P.y - 143 * P.s; }   // the tray, and down to the edge of the screen
  function aimShield(x, y) { const b = VIEW.L.body; if (!b || CONFIG.shieldAuto) return; ui.shieldAim = VIEW.phiOfPsi(clamp(Math.atan2(-(y - b.y), x - b.x), y > b.y ? (x > b.x ? 0.02 : Math.PI - 0.02) : 0.02, Math.PI - 0.02)); }
  function defaultAim() {
    const S = lastV, me = VIEW.state.me; if (!S) return;
    if (CONFIG.smartAim) { // each pull starts on whoever this shot would hurt most; sliding sideways still changes it
      const Ld = loadedShot(S, S.players[me]); let best = -1, bv = -1;
      for (const p of S.players) if (p.id !== me) { let m = 0; for (const t of p.tubes) m = Math.max(m, t.length); const v = Ld && !Ld.card && Ld.kind !== 'split' && Ld.color >= 0 ? p.tubes[Ld.color].length * 10 + m : m; if (v > bv) { bv = v; best = p.id; } }
      ui.aim = best; return;
    }
    if (ui.aim >= 0 && ui.aim < S.n && ui.aim !== me) return;
    let best = -1, bv = -1; for (const p of S.players) if (p.id !== me) { let m = 0; for (const t of p.tubes) m = Math.max(m, t.length); if (m > bv) { bv = m; best = p.id; } } ui.aim = best;
  }
  function pickAt(x, y) {
    const L = VIEW.L, u = L.u; if (Math.hypot(x - L.shield.x, y - L.shield.y) < L.shield.r) return -1;   // the cancel spot
    let best = -1, bd = 46 * u; L.fan.forEach((it, j) => { const d = Math.hypot(x - it.x, y - it.y); if (d < bd) { bd = d; best = j; } }); return best;
  }
  function usePick(j) {
    const it = VIEW.L.fan[j]; if (!it || !lastV) return;
    const p = lastV.players[VIEW.state.me], sx = it.x + 60 * VIEW.L.u * VIEW.L.hs, sy = it.y - 40 * VIEW.L.u;
    if (it.kind === 'draw') { if (it.ready) once.draw = true; else VIEW.say(p.cards.length >= CONFIG.maxHand ? 'Hand is full' : 'No draw yet: fire or block ' + (CONFIG.cardEarn - p.credit) + ' more', sx, sy); }
    else if (it.kind === 'loaded') once.unload = true;
    else if (CARDS[it.card].tossed && p.loaded) VIEW.say('The cannon already holds a card', sx, sy);
    else { once.card = it.idx; if (mode === 'guest' && GN) GN.cardPlayed(it.idx, p.cards, performance.now()); }
  }
  function onDown(e) {
    AUDIO.unlock(); if (room.phase !== 'round' || paused) return;
    if (overT > 0.6) { overT = 9; return; }   // the win moment can be tapped away
    e.preventDefault(); const x = e.clientX, y = e.clientY, touch = e.pointerType !== 'mouse'; ui.touch = touch;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const role = roleFor(x, y); if (!role || (role === 'aim' && !ui.shield)) { VIEW.tap(x, y); return; }   // even a touch that does nothing is acknowledged
    const p = { role, sx: x, sy: y, x, y, touch }; ptr.set(e.pointerId, p);
    try { e.target.setPointerCapture(e.pointerId); } catch (err) { }
    if (role === 'suck') { ui.suckBtn = ui.suck = true; if (ui.shield) VIEW.say('Shield is up: let go of it to suck', x + 70 * VIEW.L.u * VIEW.L.hs, y - 60 * VIEW.L.u); else if (!ui.nozzle) { const d = VIEW.dockAt(VIEW.state.me); VIEW.say('Hold a ball in the pool first', d.x - 40 * VIEW.L.u * VIEW.L.hs, d.y - 56 * VIEW.L.u); } }
    else if (role === 'shield') { ui.shield = true; AUDIO.play('shieldUp', 0.8); if (!touch) aimShield(ui.mx, ui.my); }
    else if (role === 'pick') { ui.pick.active = true; ui.pick.key = false; ui.pick.sel = pickAt(x, y); AUDIO.play('cardSelect', 0.8); }
    else { mainPtr = e.pointerId; if (role === 'nozzle') ui.nozzle = true; if (role === 'plunger') { ui.pulling = true; ui.pull = 0; defaultAim(); } onMove(e); }
  }
  function onMove(e) {
    const x = e.clientX, y = e.clientY; if (e.pointerType === 'mouse') { ui.mx = x; ui.my = y; if (ui.shield && mainPtr === null && VIEW.L && VIEW.state.me >= 0) aimShield(x, y); }
    const p = ptr.get(e.pointerId); if (!p) return; p.x = x; p.y = y; const L = VIEW.L, u = L.u;
    if (p.role === 'pick') { const j = pickAt(x, y); if (j !== ui.pick.sel) { ui.pick.sel = j; if (j >= 0) AUDIO.play('cardHover', 0.7); } return; }
    if (p.role === 'suck' || p.role === 'shield') return;
    if (ui.shield) { aimShield(x, y); if (p.role !== 'aim') return; }
    if (p.role === 'aim') { if (ui.shield) aimShield(x, y); return; }
    if (p.role === 'plunger' && y < p.sy - 24 * u && !inTray(x, y)) { p.role = 'nozzle'; ui.pulling = false; ui.pull = 0; once.abort = true; ui.nozzle = true; }   // dragged up out of the tray: they wanted the nozzle
    if (p.role === 'nozzle') { // on touch the nozzle rides above the thumb so the ball stays visible
      const off = p.touch ? 38 * u : 0; ui.nx = x; ui.ny = y - off;
    } else if (p.role === 'plunger') {
      const dx = x - p.sx, dy = y - p.sy, len = Math.hypot(dx, dy); ui.pull = clamp(len / (62 * u), 0, 1);
      if (len > 12 * u) { // slingshot: aim opposite the pull, generously snapped to a player
        const dev = clamp(Math.atan2(-dx, Math.abs(dy) + 4) * 1.35, -1.5, 1.5), me = VIEW.state.me, c = VIEW.cannonAt(me); let best = ui.aim, bd = 1e9;
        for (let i = 0; i < L.n; i++) { if (i === me) continue; const t = VIEW.bodyAt(i), d = Math.abs(Math.atan2(t.x - c.x, -(t.y - c.y)) - dev) - (i === ui.aim ? 0.07 : 0); if (d < bd) { bd = d; best = i; } }
        ui.aim = best;
      }
    }
  }
  function onUp(e) {
    const p = ptr.get(e.pointerId); if (!p) return; ptr.delete(e.pointerId);
    if (p.role === 'suck') ui.suckBtn = ui.suck = false; else if (p.role === 'shield') { ui.shield = false; AUDIO.play('shieldDown', 0.6); }
    else if (p.role === 'pick') { if (ui.pick.active && ui.pick.sel >= 0 && e.type !== 'pointercancel') usePick(ui.pick.sel); else AUDIO.play('cardCancel', 0.8); ui.pick.active = false; ui.pick.sel = -1; }
    else { if (mainPtr === e.pointerId) mainPtr = null; if (p.role === 'nozzle') ui.nozzle = false; if (p.role === 'plunger') { ui.pulling = false; if (e.type === 'pointercancel') { ui.pull = 0; once.abort = true; } } }
  }
  function releaseAll() { if (ui.pulling) once.abort = true; ptr.clear(); mainPtr = null; ui.nozzle = ui.suck = ui.suckBtn = ui.shield = ui.pulling = false; ui.pull = 0; ui.pick.active = false; ui.pick.sel = -1; }   // a pause or a lost touch never fires the cannon
  function onKey(e, down) {
    const tag = e.target && e.target.tagName; if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;   // typing a name must not play the game
    const k = e.key;
    if (down && k === '`') { toggleTune(); return; }
    if (down && (k === 'm' || k === 'M')) { setMute(!AUDIO.muted); return; }
    if (room.phase !== 'round') return;
    if (down && overT > 0.6) { overT = 9; return; }
    if (down && (k === 'p' || k === 'P')) { setPaused(!paused); return; }
    if (paused || VIEW.state.me < 0) return;
    if (k === ' ' || k === 'Spacebar') { ui.suckBtn = ui.suck = down; ui.keys = true; e.preventDefault(); AUDIO.unlock(); }
    else if (k === 'Shift') { if (ui.shield !== down) AUDIO.play(down ? 'shieldUp' : 'shieldDown', down ? 0.8 : 0.6); ui.shield = down; ui.keys = true; if (down) aimShield(ui.mx, ui.my); }
    else if (k === 'Escape') { if (down) { if (ui.pick.active) { ui.pick.active = false; ui.pick.sel = -1; AUDIO.play('cardCancel', 0.8); } else once.unload = true; } }
    else if ((k >= '1' && k <= '9') || k === 'd' || k === 'D' || k === '0') {
      ui.keys = true; const fan = VIEW.L.fan; let j = -1;
      if (k === 'd' || k === 'D' || k === '0') j = 0; else fan.forEach((it, i) => { if (it.kind === 'card' && it.idx === +k - 1) j = i; });
      if (down && !e.repeat && j >= 0) { ui.pick.active = true; ui.pick.key = true; ui.pick.sel = j; AUDIO.play('cardSelect', 0.8); }
      else if (!down && ui.pick.active && ui.pick.key) { if (ui.pick.sel === j && j >= 0) usePick(j); ui.pick.active = false; ui.pick.sel = -1; }
    }
  }

  /* inputs worked out from the touches each frame. New feel: a nozzle in the pool always sucks, and the shield faces the next shot by itself. */
  function derive() {
    if (CONFIG.oneFinger) ui.suck = ui.suckBtn || ui.nozzle;   // old feel: ui.suck is simply the SUCK button or Space, as it always was
    if (CONFIG.shieldAuto && ui.shield && lastV && VIEW.state.me >= 0) {
      const me = VIEW.state.me; let best = null, bl = 1e9;
      for (const sh of lastV.shots) if (sh.to === me && !sh.split) { const left = (1 - sh.t) * (sh.dur || 1); if (left < bl) { bl = left; best = sh; } }
      if (best) ui.shieldAim = frontAngle(lastV.n, me, best.from);
    }
  }
  /* ---------------- frame loop ---------------- */
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000; last = now; if (!(dt > 0)) return; dt = Math.min(dt, 0.05);
    if (mode !== 'solo') netTick(now);
    derive();
    if (mode === 'guest') { guestFrame(now, dt); return; }
    const sess = room.session; if (!sess) return;
    const S = sess.state, me = meIndex(), frozen = paused && mode === 'solo';   // a hosted game never stops for a menu
    if (VIEW.state.me !== me || VIEW.state.vp.length !== S.n) VIEW.reset(S, me);
    if (!frozen) {
      const n = dt > 1 / 45 ? 2 : 1, h = dt / n, hi = [];
      for (let k = 0; k < n; k++) {
        if (me >= 0) {
          const inp = { nz: null, suck: ui.suck, shield: ui.shield, shieldAim: ui.shieldAim, pull: ui.pulling ? ui.pull : 0, aim: ui.aim, card: once.card, draw: once.draw, unload: once.unload, abort: once.abort };
          if (ui.nozzle && VIEW.L) inp.nz = VIEW.s2w(ui.nx, ui.ny);
          once.card = -1; once.draw = false; once.unload = false; once.abort = false; hi[me] = inp;
        }
        if (HN) HN.inputs(hi, now);
        step(S, sessionInputs(sess, hi, h), h);
      }
      if (HN) HN.events(S);
    }
    const V = viewFor(S, me); lastV = V;
    tally(V); hints(V, me, dt);
    VIEW.render(V, ui, frozen ? 0.0001 : dt);
    contSounds(V, me, frozen);
    if (HN && room.phase === 'round') HN.snaps(S, now);
    S.events.length = 0;
    if (room.phase === 'round' && S.phase === 'over') { if (overT < 0) { overT = 0; releaseAll(); } overT += dt; if (overT > 2.4) { overT = -1; finishRound(room); if (HN) HN.roundEnd(); const res = buildRes(); showResults(res); if (HN) HN.results(res); } }
    if (room.phase === 'results') tickResults(dt);
    if (tuneOpen) $('tuneinfo').textContent = Math.round(VIEW.state.fps) + ' fps · ' + S.balls.length + ' balls · audit ' + (auditBalls(S) || 'ok') + ' · t ' + S.t.toFixed(0) + 's';
  }
  function contSounds(V, me, frozen) { // continuous sounds: my vacuum (rises as the ball gives way), everyone else's as one quiet bed, the plunger creak
    let amount = 0, give = 0, cont = false, locked = false, others = 0, oth = 0;
    for (const p of V.players) { if (!p.wantSuck) continue; const tb = p.target >= 0 ? V.balls[p.target] : null;
      if (p.id === me) { amount = tb ? 0.55 + 0.45 * Math.min(1, p.suckF / 1.5) : p.puff > 0 ? 0.25 * p.puff / CONFIG.puffTime : 0.3; give = tb && tb.prog ? tb.prog[me] || 0 : 0; cont = !!tb && tb.nPull > 1; locked = p.locked; }
      else if (tb) { others++; oth = Math.max(oth, tb.prog ? tb.prog[p.id] || 0 : 0); } }
    if (frozen || V.phase !== 'play') { amount = 0; others = 0; }
    if (VIEW.state.othersQuiet) others = 0;
    if (AUDIO.vacuum) AUDIO.vacuum({ amount, tension: give, contested: cont, locked, pan: 0 }); else AUDIO.whoosh(amount, give);
    if (AUDIO.vacuumOthers) AUDIO.vacuumOthers(Math.min(1, others / 3), oth);
    if (AUDIO.plunger) AUDIO.plunger(!frozen && ui.pulling ? ui.pull : 0);
  }
  /* A guest's frame: no game runs here. Draw the host's picture a moment late, my own controls at once, and send those controls. */
  function guestFrame(now, dt) {
    if (!GN || room.phase === 'lobby') return;
    let me = meIndex(); const live = me >= 0 && !paused && VIEW.L && VIEW.state.me === me;
    const nzw = live && ui.nozzle ? VIEW.s2w(ui.nx, ui.ny) : null;
    const press = { card: once.card, draw: once.draw, unload: once.unload, abort: once.abort }; once.card = -1; once.draw = false; once.unload = false; once.abort = false;
    const V = GN.view(now, live ? ui : null, nzw, press.abort, dt); if (!V) return;
    if (V.viewer !== me) me = -1;
    if (VIEW.state.me !== me || VIEW.state.vp.length !== V.n) { VIEW.reset(V, me); releaseAll(); }
    lastV = V;
    if (me >= 0 && V.phase === 'play' && glink && (now - inT > 14 || press.card >= 0 || press.draw || press.unload || press.abort)) { inT = now; glink.fast(GN.input(now, ui, nzw, press)); }
    if (V.phase === 'over') { if (!gOver) { gOver = true; releaseAll(); } } else gOver = false;
    tally(V); hints(V, me, dt);
    VIEW.render(V, ui, dt);
    contSounds(V, me, false);
    if (room.phase === 'results') tickResults(dt);
    if (tuneOpen) $('tuneinfo').textContent = Math.round(VIEW.state.fps) + ' fps · ping ' + Math.round(GN.rtt) + ' ms · loop ' + Math.round(GN.loop) + ' ms · behind ' + Math.round(GN.delay) + ' ms';
  }
  function tally(V) {
    for (const e of V.events) {
      if (mode !== 'guest') { if (e.type === 'pop') stats[e.player].pops++; else if (e.type === 'fire') stats[e.from].shots++;
        else if (e.type === 'hit' && !e.dud) stats[e.from].hits++; else if (e.type === 'block' || e.type === 'mirror') stats[e.player].blocks++; }
      if (e.type === 'fire' && e.to === VIEW.state.me) hint.shotsAtMe++;
      if (hint.step === 1 && e.type === 'pop' && e.player === VIEW.state.me) hint.step = 2;
      if (hint.step === 3 && e.type === 'fire' && e.from === VIEW.state.me) hint.step = 4;
      if (hint.step === 5 && (e.type === 'block' || e.type === 'hit') && (e.player === VIEW.state.me || e.target === VIEW.state.me) && hint.shotsAtMe >= 2) { hint.step = 6; hint.t = 0; }
    }
  }
  function hints(V, me, dt) { // very short first-play nudges, one at a time
    let h = ''; const key = !ui.touch;
    if (me >= 0 && hint.step < 9 && V.phase === 'play') {
      const p = V.players[me];
      if (hint.step === 0) { h = CONFIG.oneFinger ? 'Press on a ball and hold: it comes to you' : 'Hold your ' + (key ? 'mouse button' : 'thumb') + ' over a ball'; if (ui.nozzle && !p.noz.docked) hint.step = 1; }
      else if (hint.step === 1) h = CONFIG.oneFinger ? (CONFIG.yank ? 'Keep holding… then tug away to pop it early' : 'Keep holding: it pops in') : key ? 'Hold SPACE to suck' : 'Hold SUCK with your other thumb';
      else if (hint.step === 2) { if (p.ammo.length || p.loaded) hint.step = 3; else h = CONFIG.onlyKnock ? 'Caged balls are ammo for your cannon' : 'Caged balls are ammo: knock a ball loose and it is yours'; hint.t += dt; if (hint.t > 6) h = ''; }
      else if (hint.step === 3) h = 'Pull back on your tray, let go to fire';
      else if (hint.step === 4) { if (V.shots.some(s => s.to === me)) hint.step = 5; }
      else if (hint.step === 5) h = CONFIG.shieldAuto ? (key ? 'Hold SHIFT to block the shot' : 'Hold SHIELD to block the shot') : key ? 'Hold SHIFT, point at the arrow' : 'Hold SHIELD, aim at the arrow';
      else if (hint.step === 6) { h = CONFIG.tubesToWin > 1 ? 'A full tube is a star. Three stars win' : 'Fill any one tube to win'; hint.t += dt; if (hint.t > 5) { hint.step = 9; store.set('hints.' + myFeel, 'done'); } }
    }
    VIEW.state.hint = h;
  }

  /* ---------------- lobby ---------------- */
  function avatar(i, bot) { const k = i + (bot ? 'b' : 'h'); return avatarURL[k] || (avatarURL[k] = VIEW.tex.avatarCanvas(i, bot).toDataURL()); }
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function seatCell(s, i, opts) {
    const cell = el('div', 'seat' + (s ? '' : ' empty')); cell.dataset.i = i;
    if (!s) { cell.appendChild(el('div', 'sname', ' ')); cell.appendChild(el('div', 'cup')); return cell; }
    if (opts.edit && s.id === myId) {
      const inp = el('input', 'sname me'); inp.value = s.name; inp.maxLength = CONFIG.nameMax; inp.setAttribute('aria-label', 'Your name'); inp.autocomplete = 'off'; inp.spellcheck = false; inp.enterKeyHint = 'done';
      const commit = () => {
        if (mode === 'guest') { if (glink && normName(inp.value) !== s.name) { store.set('name', normName(inp.value)); glink.send({ t: 'name', name: inp.value }); } return; }   // the host answers; the lobby redraws when it does
        const r = setName(room, myId, inp.value); if (r.ok) { inp.value = r.name; store.set('name', r.name); $('namemsg').textContent = ''; if (HN) HN.sync(); renderLobby(undefined, true); } else { inp.value = r.name || s.name; $('namemsg').textContent = "That name's taken"; } };
      inp.addEventListener('change', commit); inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); });
      inp.addEventListener('blur', () => { if (lobbyDirty) setTimeout(() => renderLobby(undefined, true), 0); });
      cell.appendChild(inp);
    } else { const nm = el('div', 'sname', s.name); if (s.id === myId) nm.classList.add('you'); cell.appendChild(nm); }
    const cup = el('div', 'cup'); const img = el('img', 'pball'); img.src = avatar(i, s.type === 'bot'); img.alt = ''; img.draggable = false; cup.appendChild(img); cell.appendChild(cup);
    if (opts.edit && opts.bots !== false && s.type === 'bot') {
      const row = el('div', 'srow');
      const lv = el('button', 'chip', s.level); lv.title = 'Bot difficulty'; lv.onclick = () => { const o = ['easy', 'normal', 'hard']; setBotLevel(room, s.id, o[(o.indexOf(s.level) + 1) % 3]); store.set('level', s.level); AUDIO.play('button', 0.8); if (HN) HN.sync(); renderLobby(); };
      const rm = el('button', 'chip x', '×'); rm.setAttribute('aria-label', 'Remove ' + s.name); rm.onclick = () => { if (swapBusy) return; swapBusy = 1; AUDIO.play('botRemove', 0.8); img.classList.add('popout'); setTimeout(() => { swapBusy = 0; removeBot(room, s.id); if (HN) HN.sync(); renderLobby(); }, 190); };
      row.appendChild(lv); row.appendChild(rm); cell.appendChild(row);
    } else if (s.type === 'bot') cell.appendChild(el('div', 'tag', 'bot ' + s.level));
    else cell.appendChild(el('div', 'tag', s.id === myId ? (mode === 'host' ? 'you · host' : 'you') : mode !== 'solo' && s.id === hostId() ? 'host' : ''));
    return cell;
  }
  const hostId = () => (mode === 'host' ? myId : mode === 'guest' ? room.host || 0 : 0);
  const nameOfId = id => { const q = room.seats.find(s => s.id === id) || room.queue.find(s => s.id === id) || room.watchers.find(s => s.id === id); return q ? q.name : ''; };
  /* the second row: people waiting in line as small balls, then whoever is only watching */
  function renderLine(box) {
    box.textContent = ''; const q = room.queue, w = room.watchers; box.classList.toggle('on', q.length + w.length > 0);
    if (q.length) { box.appendChild(el('span', 'lab', 'In line')); q.forEach((s, k) => { const c = el('div', 'wait'); c.dataset.id = s.id; const img = el('img', 'pball'); img.src = avatar(s.id % 8, false); img.alt = ''; img.draggable = false; c.appendChild(img); const nm = el('span', 'wname', s.name); if (s.id === myId) nm.classList.add('you'); c.appendChild(nm); box.appendChild(c); }); }
    if (w.length) { box.appendChild(el('span', 'lab', 'Watching')); const names = el('span', 'wlist'); w.forEach((s, k) => { const nm = el('span', s.id === myId ? 'you' : '', s.name + (k < w.length - 1 ? ', ' : '')); names.appendChild(nm); }); box.appendChild(names); }
  }
  /* reusable seat change: ball A arrives and displaces ball B (B may be absent = an empty seat). */
  function displace(cup, newSrc, done) {
    const old = cup.querySelector('.pball');
    if (old) { old.classList.add('knocked'); setTimeout(() => old.remove(), 420); AUDIO.play('thunk', 0.6); }
    if (newSrc) { const img = el('img', 'pball dropin'); img.src = newSrc; img.alt = ''; img.draggable = false; cup.appendChild(img); setTimeout(() => AUDIO.play('botAdd', 0.8), 230); }
    setTimeout(done || (() => { }), 520);
  }
  /* a waiting ball shoots in from the line and knocks the seated ball out */
  function shootIn(cup, src, from) {
    if (!from || !cup.animate || VIEW.state.reduced) { displace(cup, src); return; }
    const a = from.getBoundingClientRect(), b = cup.getBoundingClientRect(), fly = el('img', 'pball fly'); fly.src = src; fly.alt = '';
    fly.style.left = a.left + 'px'; fly.style.top = a.top + 'px'; fly.style.width = a.width + 'px'; fly.style.height = a.height + 'px'; document.body.appendChild(fly); from.style.visibility = 'hidden';
    const an = fly.animate([{ transform: 'translate(0,0) scale(1)' }, { transform: 'translate(' + (b.left + 3 - a.left) + 'px,' + (b.top + 1 - a.top) + 'px) scale(' + (44 / Math.max(1, a.width)) + ')' }], { duration: 240, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' });
    const land = () => { fly.remove(); const old = cup.querySelector('.pball'); if (old) { old.classList.add('knocked'); setTimeout(() => old.remove(), 420); AUDIO.play('thunk', 0.7); } const img = el('img', 'pball'); img.src = src; img.alt = ''; img.draggable = false; cup.appendChild(img); };
    an.onfinish = land; an.oncancel = land;
  }
  function playSwaps(swaps, done) { // on the results sheet: given-up seats change hands, line first
    const row = $('rseats'), line = $('rqueue'); let wait = 0;
    swaps.forEach((sw, j) => { const cell = row.children[sw.seat]; if (!cell) return; wait = j * 150 + 700;
      setTimeout(() => { const from = sw.line ? line.querySelector('.wait[data-id="' + (sw.id | 0) + '"] .pball') : null; shootIn(cell.querySelector('.cup'), avatar(sw.seat, sw.bot), from);
        const nm = cell.querySelector('.sname'); if (nm) { nm.textContent = sw.name; nm.classList.toggle('you', sw.id === myId); } cell.dataset.c = ''; const tg = cell.querySelector('.tag'); if (tg) tg.textContent = sw.bot ? 'bot' : sw.id === myId ? 'you' : ''; }, j * 150); });
    setTimeout(done || (() => { }), wait);
  }
  function renderLobby(dropId, force) {
    const ae = document.activeElement; if (!force && ae && ae.tagName === 'INPUT' && ae.classList.contains('sname')) { lobbyDirty = true; return; }   // never pull the name field out from under someone typing
    lobbyDirty = false;
    const g = mode === 'guest', h = mode === 'host', lob = $('lobby'); lob.dataset.mode = mode;
    const row = $('seats'); row.textContent = '';
    for (let i = 0; i < room.max; i++) { const s = room.seats[i], c = seatCell(s, i, { edit: true, bots: !g }); row.appendChild(c); if (s && s.id === dropId) { const cup = c.querySelector('.cup'), src = cup.querySelector('.pball').src; cup.textContent = ''; displace(cup, src); } }
    renderLine($('line'));
    const full = room.seats.length >= room.max, add = $('addbot');
    add.disabled = full; add.textContent = full ? "Table's full" : '+ Add a bot';
    $('play').disabled = !canStart(room) || (!h && personState(room, myId) !== 'playing'); $('play').textContent = h ? 'Start game' : 'Play alone';
    $('watch').disabled = room.seats.filter(s => s.type === 'bot').length < CONFIG.minPlayers;
    $('count').textContent = room.seats.length + ' of ' + room.max + ' seats';
    $('hand').textContent = 'Main thumb: ' + (VIEW.state.hand === 'R' ? 'right' : 'left'); $('snd').textContent = 'Sound: ' + (AUDIO.muted ? 'off' : 'on'); $('vib').textContent = 'Buzz: ' + (VIEW.state.haptics ? 'on' : 'off');
    $('others').textContent = "Others' sounds: " + (VIEW.state.othersQuiet ? 'off' : 'on');
    if (h) { const n = HN ? HN.count() : 0; $('hostnote').textContent = hostWarn || (n ? n + (n === 1 ? ' friend is here. ' : ' friends are here. ') : '') + 'Keep this page open: the game runs on this device.'; $('hostnote').classList.toggle('warn', !!hostWarn); }
    if (g) { const st = personState(room, myId), hn = nameOfId(room.host) || 'the host', pos = room.queue.findIndex(s => s.id === myId) + 1;
      $('gstatus').textContent = st === 'playing' ? "You're in. Waiting for " + hn + ' to start.' : st === 'waiting' ? "You're in line (number " + pos + '): a seat is yours as soon as one frees up.' : "You're watching.";
      $('gseat').textContent = st === 'playing' ? 'Just watch' : st === 'waiting' ? 'Leave the line' : 'Join in'; }
  }
  function show(id) { for (const k of ['lobby', 'results', 'pause', 'join']) $(k).classList.toggle('on', k === id); $('hud').classList.toggle('on', !id); hudNote(); }
  function hudNote() { // a small reminder while watching a hosted game
    const n = $('hudnote'); let t = '';
    if (mode !== 'solo' && room.phase === 'round' && meIndex() < 0) { const st = personState(room, myId), pos = room.queue.findIndex(s => s.id === myId) + 1; t = st === 'waiting' ? 'In line (number ' + pos + ')' : 'Watching'; }
    n.textContent = t; n.classList.toggle('on', !!t);
  }
  function toLobby() {
    if (mode === 'guest') { leaveGame(); return; }
    releaseAll(); paused = false; watching = false; AUDIO.whoosh(0, 0);
    if (mode === 'host') { // everyone goes back to the lobby together
      if (room.phase === 'results') { for (const q of room.seats) if (q.type === 'human' && !room.choices[q.id] && (q.id === myId || HN.here(q.id))) room.choices[q.id] = 'again';   // cut short by the host: whoever had not answered yet keeps their seat
        resolveResults(room); HN.afterResolve(); }
      room.phase = 'lobby'; room.session = null; HN.roundEnd(); seatQueued(room);
      if (personState(room, myId) === 'watching') joinLine(room, myId);
      HN.sync(); renderLobby(undefined, true); show('lobby'); return;
    }
    if (room.phase === 'round') { leaveRoom(room, myId); room.phase = 'lobby'; } else if (room.phase === 'results') resolveResults(room);
    room.phase = 'lobby'; room.session = null;
    const stt = personState(room, myId);
    if (stt === 'watching') joinLine(room, myId); else if (!stt) { let r = joinHuman(room, store.get('name', '')); if (!r.ok) r = joinHuman(room, ''); myId = r.seat.id; }
    renderLobby(); show('lobby');
  }
  function begin() {
    AUDIO.unlock(); const s = startRound(room); if (!s) { if (mode === 'host' && room.phase !== 'round') toLobby(); return; }
    stats = s.state.players.map(() => ({ pops: 0, shots: 0, hits: 0, blocks: 0 })); overT = -1; hint.shotsAtMe = 0; ui.aim = -1;
    if (meIndex() >= 0) watching = false; VIEW.reset(s.state, meIndex()); releaseAll(); show(null); AUDIO.play('start', 0.9); $('hud').classList.toggle('watch', meIndex() < 0);
    if (HN) HN.roundStart();
  }

  /* ---------------- results ---------------- */
  function buildRes() { const S = room.session.state; return { winner: S.winner, time: S.t, players: S.players.map(p => ({ name: p.name, ctrl: p.ctrl, tubes: p.tubes.map(t => t.length), stars: p.stars })), stats: stats.map(st => Object.assign({}, st)), seatIds: room.session.seatIds.slice() }; }
  function showResults(res) {
    lastRes = res; const me = res.seatIds.indexOf(myId), played = personState(room, myId) === 'playing', w = res.players[res.winner];
    $('rtitle').textContent = !w ? 'Round over' : played && res.winner === me ? 'You win!' : w.name + ' wins!';
    const row = $('rseats'); row.textContent = '';
    res.players.forEach((p, i) => {
      const seat = room.seats[i], c = seatCell(seat ? { id: seat.id, name: p.name, type: p.ctrl, level: seat.level || '' } : { id: -9, name: p.name, type: p.ctrl, level: '' }, i, { edit: false });
      if (i === res.winner) c.classList.add('winner');
      const tubes = el('div', 'rtubes'); p.tubes.forEach((t, c2) => { const tb = el('div', 'rtube c' + c2); for (let k = CONFIG.tubeCap - 1; k >= 0; k--) tb.appendChild(el('i', k < t ? 'f' : '')); tubes.appendChild(tb); });
      if (CONFIG.tubesToWin > 1) c.appendChild(el('div', 'rstars', '★'.repeat(p.stars || 0) + '☆'.repeat(Math.max(0, CONFIG.tubesToWin - (p.stars || 0)))));
      c.appendChild(tubes); const st2 = res.stats[i] || {}; c.appendChild(el('div', 'tag', (st2.hits || 0) + (st2.hits === 1 ? ' hit' : ' hits')));
      row.appendChild(c);
    });
    const m = Math.floor(res.time / 60), s = Math.floor(res.time % 60);
    $('rstats').textContent = 'Round took ' + (m ? m + ' min ' : '') + s + ' s' + (played && res.stats[me] ? ' · you blocked ' + res.stats[me].blocks + ', fired ' + res.stats[me].shots : '');
    countdownShown = -1; resultsState(); show('results');
  }
  /* the parts of the results sheet that change while it is up: the line, who has answered, my buttons */
  function resultsState() {
    const st = personState(room, myId), played = st === 'playing', mine = room.choices[myId], net = mode !== 'solo';
    renderLine($('rqueue')); $('rline').textContent = '';
    const row = $('rseats'); for (let i = 0; i < row.children.length; i++) { const seat = room.seats[i]; row.children[i].dataset.c = seat && seat.type === 'human' ? room.choices[seat.id] || '' : ''; }
    $('again').style.display = played ? '' : 'none'; $('giveup').style.display = played ? '' : 'none';
    $('again').textContent = net && mine === 'again' ? 'Playing again ✓' : 'Play again'; $('giveup').textContent = net && mine === 'giveup' ? 'Giving up my spot ✓' : 'Give up my spot';
    $('takeback').style.display = played ? 'none' : ''; $('takeback').textContent = st === 'waiting' ? "You're in next round ✓" : net ? 'Join the line' : 'Take my spot back'; $('takeback').disabled = st === 'waiting';
    $('rlobby').style.display = mode === 'guest' ? 'none' : ''; $('rlobby').textContent = mode === 'host' ? 'Everyone back to the lobby' : 'Back to lobby'; $('rleave').style.display = mode === 'guest' ? '' : 'none';
    if (net && played && mine) $('rline').textContent = mine === 'again' ? 'Waiting for the others…' : "You'll watch the next round.";
  }
  function tickResults(dt) {
    if (swapBusy) return;
    room.countdown -= dt; const n = Math.max(0, Math.ceil(room.countdown));
    if (n !== countdownShown) { countdownShown = n; const played = personState(room, myId) === 'playing'; $('rcount').textContent = (played && !(mode !== 'solo' && room.choices[myId]) ? 'Choose within ' : 'Next round in ') + n + ' s'; if (n <= 3 && n > 0) AUDIO.play('count', 0.7, 0, n); if (HN) HN.sync(); }
    if (mode !== 'guest' && room.countdown <= 0) nextRound();
  }
  function nextRound() { // apply everyone's answer; an unattended device gives up its spot
    if (mode === 'host') { nextRoundHost(); return; }
    const wasPlaying = personState(room, myId) === 'playing', chose = room.choices[myId];
    const r = resolveResults(room);
    if (r.humans === 0 && !(watching || chose === 'giveup')) { toLobby(); return; }   // nobody chose anything: don't loop bot-only rounds
    if (r.humans === 0) watching = true;
    if (wasPlaying && personState(room, myId) !== 'playing') { // my ball leaves, a bot's ball takes the seat
      const sw = r.swaps.find(s => s.out === myId), cell = sw && $('rseats').children[sw.seat];
      if (cell) { swapBusy = 1; room.phase = 'results'; room.countdown = 99; displace(cell.querySelector('.cup'), avatar(sw.seat, true), () => { swapBusy = 0; room.phase = 'lobby'; begin(); }); const nm = cell.querySelector('.sname'); if (nm) nm.textContent = room.seats[sw.seat].name; return; }
    }
    begin();
  }
  function nextRoundHost() { // given-up seats go to the line first, then to bots; if nobody wants another round, back to the lobby
    if (swapBusy) return;
    const qids = room.queue.map(s => s.id), r = resolveResults(room); HN.afterResolve();
    if (r.humans === 0 || !canStart(room)) { toLobby(); return; }
    const swaps = r.swaps.map(sw => { const seat = room.seats[sw.seat]; return { seat: sw.seat, id: seat.id, name: seat.name, bot: seat.type === 'bot', line: qids.indexOf(seat.id) >= 0 }; });
    if (!swaps.length) { begin(); return; }
    swapBusy = 1; HN.sync({ swaps }); playSwaps(swaps, () => { swapBusy = 0; if (mode === 'host' && room.phase === 'lobby') begin(); });
  }

  /* ---------------- options, pause, tuning ---------------- */
  function setMute(m) { AUDIO.setMute(m); store.set('mute', m ? '1' : '0'); $('mute').classList.toggle('off', m); if ($('lobby').classList.contains('on')) renderLobby(); }
  function setPaused(p) { if (room.phase !== 'round') return; paused = p; if (p) { releaseAll(); menuState(); show('pause'); } else show(null); }
  function menuState() { // the same sheet is "Paused" alone and "Menu" in a hosted game, which never stops
    const h = mode === 'host', g = mode === 'guest', st = personState(room, myId); $('pause').dataset.mode = mode;
    $('ptitle').textContent = mode === 'solo' ? 'Paused' : 'Menu'; $('pnote').textContent = mode === 'solo' ? '' : 'The game keeps going while this is open.';
    $('resume').textContent = mode === 'solo' ? 'Resume' : 'Back to game'; $('quit').textContent = h ? 'End this round for everyone' : g ? 'Leave game' : 'Leave to lobby';
    $('pseat').textContent = st === 'playing' ? 'Give up my seat and watch' : st === 'waiting' ? 'Leave the line' : 'Join the line';
    $('pothers').textContent = "Others' sounds: " + (VIEW.state.othersQuiet ? 'off' : 'on');
  }
  function setOthers(flip) { if (flip) store.set('others', VIEW.state.othersQuiet ? '1' : '0'); VIEW.state.othersQuiet = mode !== 'solo' && store.get('others', '0') !== '1'; }   // with several phones in one room, each plays its own player's sounds
  function seatToggle() { // playing -> watch, in line -> watch, watching -> join in
    const st = personState(room, myId), a = st === 'watching' ? 'line' : 'watch';
    if (mode === 'guest') { if (glink) glink.send({ t: 'seat', a }); return; }
    if (mode !== 'host') return;
    if (st === 'watching') joinLine(room, myId); else if (st === 'waiting') leaveLine(room, myId); else if (room.phase === 'round') giveUpSeat(room, myId); else { const i = room.seats.findIndex(q => q.id === myId); if (i >= 0) room.watchers.push(room.seats.splice(i, 1)[0]); }
    HN.sync();
  }

  /* ---------------- playing together ---------------- */
  const sstore = { get(k) { try { return sessionStorage.getItem('slurp.' + k) || ''; } catch (e) { return ''; } }, set(k, v) { try { if (v) sessionStorage.setItem('slurp.' + k, v); else sessionStorage.removeItem('slurp.' + k); } catch (e) { } } };
  function note(title, text, btns) { // one plain sheet for every "something is happening / went wrong" moment
    $('ntitle').textContent = title; $('ntext').textContent = text || ''; const b = btns || [];
    ['nbtn1', 'nbtn2'].forEach((id, i) => { const e = $(id); e.style.display = b[i] ? '' : 'none'; if (b[i]) { e.textContent = b[i].label; e.onclick = () => { AUDIO.play('button', 0.8); b[i].fn(); }; } });
    $('note').classList.add('on');
  }
  function noteOff() { $('note').classList.remove('on'); }
  function wake(want) { // keep the screen on while playing together, where the browser allows it
    try {
      if (want) { if (!wl && navigator.wakeLock && !document.hidden) navigator.wakeLock.request('screen').then(l => { wl = l; l.addEventListener('release', () => { if (wl === l) wl = null; }); if (mode === 'solo') wake(false); }, () => { }); }
      else if (wl) { const l = wl; wl = null; l.release().catch(() => { }); }
    } catch (e) { }
  }
  const FAIL = {
    broker: ["Can't reach the matchmaking service", 'It introduces the devices to each other, so it needs the internet for a moment. Check this device is online, then try again. Playing alone still works.'],
    nocode: ['No game with that code', "Check the code on the host's screen. If it is right, the host may have closed the game."],
    blocked: ["Couldn't connect to the host", 'The game was found, but this Wi-Fi will not let the two devices talk to each other. Guest, hotel and school networks often block that. Try a different Wi-Fi, or turn on a phone hotspot and have everyone join it.'],
    webrtc: ["This browser can't connect devices directly", 'Try a current Chrome, Safari, Firefox or Edge.'],
    full: ['That game is full', 'It already has as many people as it can hold.'],
    version: ['Refresh the page', 'This device and the host have different versions of the game. Refresh the page on both, then join again.'],
    bad: ["Couldn't join", 'The host did not accept the request. Refresh the page and try again.'],
  };
  FAIL.lib = FAIL.broker;
  function netFail(why, retry) {
    const f = FAIL[why] || FAIL.broker;
    note(f[0], f[1], why === 'version' ? [{ label: 'Refresh', fn: () => location.reload() }, { label: 'Back', fn: noteOff }] : [{ label: 'Try again', fn: retry }, { label: 'Back', fn: noteOff }]);
  }
  function setUrl(code) { try { history.replaceState(null, '', code ? '?join=' + code : location.pathname); } catch (e) { } }
  const inviteLink = () => location.href.replace(/[?#].*$/, '') + '?join=' + hostCode;

  /* ---- hosting ---- */
  let hostTry = 0;
  function hostGo(code, n) {
    const tk = ++hostTry, c = code || roomCode(); gs.state = 'opening';
    note('Opening your game…', '', [{ label: 'Cancel', fn: () => hostStop() }]);
    LINK.load().then(() => {
      if (tk !== hostTry) return;
      LINK.host(c, {
        ready(c2) { if (tk !== hostTry) return; hostCode = c2; mode = 'host'; gs.state = 'idle'; hostWarn = '';
          HN = netHost(room, { selfId: myId, changed: netChanged, chose: () => { if (mode === 'host' && room.phase === 'results' && allAnswered(room)) nextRound(); } });
          sstore.set('hosting', c2); setOthers(); wake(true); noteOff(); QR.draw($('qr'), inviteLink(), 300); $('code').textContent = c2; $('linktxt').value = inviteLink(); renderLobby(undefined, true); show('lobby'); },
        taken() { if (tk !== hostTry) return; if ((n || 0) < 6) hostGo(null, (n || 0) + 1); else { hostStop(); netFail('broker', () => hostGo()); } },
        trouble(kind) { if (tk !== hostTry) return;
          if (kind === 'lost') { hostWarn = "Lost touch with the matchmaking service. Friends already here are fine; new ones can't join until it is back."; if (room.phase === 'lobby') renderLobby(); }
          else { hostStop(); netFail(kind, () => hostGo()); } },
        back() { hostWarn = ''; if (room.phase === 'lobby') renderLobby(); },
        open(l) { if (HN && tk === hostTry) HN.accept(l, performance.now()); else l.close(); },
        data(l, m) { if (HN) HN.recv(l, m, performance.now()); }, fast(l, b) { if (HN) HN.recvFast(l, b, performance.now()); }, closed(l) { if (HN) HN.closed(l, performance.now()); }, junk(l) { if (HN) HN.junk(l); },
      });
    }, () => { if (tk !== hostTry) return; hostStop(); netFail('lib', () => hostGo()); });
  }
  function hostStop() { // close the room: friends are told, the table goes back to just me and the bots
    hostTry++; gs.state = 'idle'; const had = HN; if (HN) HN.end(); HN = null; setTimeout(() => { if (mode === 'solo' && gs.state === 'idle') LINK.stop(); }, had ? 400 : 0);
    if (mode !== 'host') { noteOff(); return; }
    mode = 'solo'; sstore.set('hosting', ''); wake(false); paused = false; releaseAll(); AUDIO.whoosh(0, 0);
    if (room.phase === 'results') resolveResults(room); room.phase = 'lobby'; room.session = null; room.away = []; room.queue = [];
    room.watchers = room.watchers.filter(q => q.id === myId); room.seats = room.seats.filter(q => q.type === 'bot' || q.id === myId);
    if (personState(room, myId) === 'watching') joinLine(room, myId);
    setOthers(); noteOff(); renderLobby(undefined, true); show('lobby');
  }
  function netChanged() { // the room changed (someone joined, left, answered…): redraw whatever is showing
    if (room.phase === 'lobby') { if ($('lobby').classList.contains('on')) renderLobby(); } else if (room.phase === 'results') { if ($('results').classList.contains('on')) resultsState(); } else if (paused) menuState();
    hudNote();
  }
  function netTick(now) {
    if (mode === 'host' && HN) { if (now - netT > 250) { netT = now; HN.tick(now); } return; }
    if (mode !== 'guest' || !GN || !glink || !glink.open) return;
    if (now - pingT > 2000) { pingT = now; glink.send(GN.ping(now)); }
    if (now - netT > 500) { netT = now; if (now - inT > 400) glink.probe();
      if (now - GN.lastRx > (GN.held ? 90000 : 6000)) { const l = glink; glink = null; l.close(); lost(); } }   // nothing from the host for a while: treat it as gone and try again
  }

  /* ---- joining ---- */
  function token(code) { // remembered per room, so a refresh or a dropped connection gets the same seat back
    if (gs.tok && gs.tokCode === code) return gs.tok;
    const saved = sstore.get('tok') || store.get('tok', ''), i = saved.indexOf(':'); let t = i > 0 && saved.slice(0, i) === code && /^[A-Za-z0-9]{16}$/.test(saved.slice(i + 1)) ? saved.slice(i + 1) : '';
    if (!t) { const a = new Uint8Array(16), ch = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'; try { crypto.getRandomValues(a); } catch (e) { for (let k = 0; k < 16; k++) a[k] = (Math.random() * 256) | 0; } for (const v of a) t += ch[v % 62]; store.set('tok', code + ':' + t); }
    sstore.set('tok', code + ':' + t);   // a second copy with this tab: a quick refresh can outrun the browser saving the first
    gs.tok = t; gs.tokCode = code; return t;
  }
  function joinOpen(code, msg) { $('jcode').value = code || ''; $('jname').value = store.get('name', ''); $('jmsg').textContent = msg || ''; show('join'); }
  function joinPress(want) {
    AUDIO.unlock(); const code = cleanCode($('jcode').value), name = $('jname').value;
    if (code.length !== CONFIG.codeLen) { $('jmsg').textContent = 'Type the ' + CONFIG.codeLen + "-character code from the host's screen"; return; }
    $('jmsg').textContent = '';
    if (gs.state === 'naming' && glink && glink.open && gs.code === code) { gs.name = name; gs.want = want; gs.state = 'connecting'; glink.send({ t: 'hello', v: CONFIG.build, name, token: gs.tok, want }); return; }
    joinGo(code, name, want);
  }
  function joinGo(code, name, want) {
    if (mode === 'host') return;
    gs.code = code; gs.name = name; gs.want = want; gs.state = 'connecting'; gs.since = 0; token(code);
    GN = netGuest({ welcome: gWelcome, no: gNo, room: guestScreen, start: gStart, results: res => { lastRes = res; guestScreen(); }, hold: gHold, end: gEnd, named: (ok, why) => { $('namemsg').textContent = ok ? '' : why === 'round' ? 'Names can change between rounds' : "That name's taken"; if (!ok) renderLobby(undefined, true); } });
    note('Joining game ' + code + '…', '', [{ label: 'Cancel', fn: () => { leaveGame(true); joinOpen(code); } }]);
    dial();
  }
  function dial() {
    const my = gs.dial = (gs.dial || 0) + 1, G = GN; clearTimeout(gs.timer);
    LINK.load().then(() => {
      if (my !== gs.dial) return;
      LINK.join(gs.code, {
        open(l) { if (my !== gs.dial) { l.close(); return; } glink = l; const hello = () => { if (glink !== l || !l.open || (gs.state !== 'connecting' && gs.state !== 'retry')) { clearInterval(ht); return; } l.send({ t: 'hello', v: CONFIG.build, name: gs.name, token: gs.tok, want: gs.want }); };
          const ht = setInterval(hello, 900); hello(); },   // said again until the host answers, in case the first one arrived before the host was listening
        data(l, m) { if (l === glink && G === GN) G.recv(m, performance.now()); }, fast(l, b) { if (l === glink && G === GN) G.recvFast(b, performance.now()); },
        closed(l) { if (l === glink) { glink = null; lost(); } },
        fail(why) { if (my === gs.dial) dialFail(why); },
      });
    }, () => { if (my === gs.dial) dialFail('lib'); });
  }
  function gWelcome(name) {
    if (mode === 'solo') myIdSolo = myId;
    mode = 'guest'; gs.state = 'in'; gs.since = 0; myId = GN.id; room = GN.room; GN.resetRound(); GN.lastRx = performance.now(); GN.held = false;
    if (name) { store.set('name', name); sstore.set('name', name); } sstore.set('in', gs.code); setUrl(gs.code); setOthers(); wake(true); noteOff(); $('jmsg').textContent = '';
    if (document.hidden && glink) glink.send({ t: 'away' });
  }
  function gNo(why) {
    if (why === 'name' && gs.state !== 'retry') { gs.state = 'naming'; noteOff(); joinOpen(gs.code, "That name's taken in this game. Pick another."); $('jname').value = gs.name; try { $('jname').focus(); $('jname').select(); } catch (e) { } return; }
    const code = gs.code, name = gs.name, want = gs.want; leaveGame(true); joinOpen(code); $('jname').value = name; netFail(why === 'name' ? 'bad' : why, () => joinGo(code, name, want));
  }
  function gStart(fresh) {
    if (GN && GN.feel) setFeel(feelKey(), GN.feel);   // I keep my own controls; the rules are the host's
    if (fresh) { stats = []; for (let i = 0; i < CONFIG.maxPlayers; i++) stats.push({ pops: 0, shots: 0, hits: 0, blocks: 0 }); hint.shotsAtMe = 0; ui.aim = -1; paused = false; releaseAll(); lastRes = null; AUDIO.play('start', 0.9); }
    guestScreen();
  }
  function gHold(on) { if (mode !== 'guest') return; if (on) { releaseAll(); note("Paused: the host's screen is off", 'The game carries on as soon as they are back.', [{ label: 'Leave game', fn: () => leaveGame() }]); } else if (gs.state === 'in') noteOff(); }
  function gEnd(why) {
    leaveGame(true);
    if (why === 'moved') note('Playing somewhere else', 'This device joined the same game again in another tab, so this one has stepped out.', [{ label: 'Back to start', fn: noteOff }]);
    else note('The host ended the game', 'You can host a game yourself, or play alone.', [{ label: 'Back to start', fn: noteOff }]);
  }
  /* put the right sheet up for where the host's room is now */
  function guestScreen(swaps) {
    if (mode !== 'guest') return; const ph = room.phase, up = id => $(id).classList.contains('on');
    if (swaps && swaps.length && up('results')) { playSwaps(swaps); return; }
    if (ph === 'round') { if (up('pause') && paused) menuState(); else { paused = false; if (up('lobby') || up('results') || up('join')) show(null); } $('hud').classList.toggle('watch', meIndex() < 0); hudNote(); return; }
    paused = false;
    if (ph === 'results' && lastRes) { if (!up('results') || $('rseats').dataset.round !== String(room.round)) { releaseAll(); showResults(lastRes); $('rseats').dataset.round = String(room.round); } else { resultsState(); countdownShown = -1; } return; }
    releaseAll(); renderLobby(); if (!up('lobby')) show('lobby');
  }
  function lost() { // the connection dropped without a goodbye: keep trying for a while before giving up
    if (gs.state !== 'in' && gs.state !== 'retry') return;
    if (gs.state === 'in') gs.since = performance.now(); gs.state = 'retry'; releaseAll();
    note('Lost the host', 'Trying to get back in…', [{ label: 'Leave game', fn: () => leaveGame() }]);
    clearTimeout(gs.timer); gs.timer = setTimeout(dial, 700);
  }
  function dialFail(why) {
    if (gs.state === 'retry') {
      if (performance.now() - gs.since > (GN && GN.held ? 90 : CONFIG.netRetry) * 1000 || why === 'webrtc') { leaveGame(true); note('The host left the game', 'The game ran on their device, so it has ended here too. You can host one yourself, or play alone.', [{ label: 'Back to start', fn: noteOff }]); }
      else { clearTimeout(gs.timer); gs.timer = setTimeout(dial, 2500); }
      return;
    }
    const code = gs.code, name = gs.name, want = gs.want; leaveGame(true); joinOpen(code); $('jname').value = name; netFail(why, () => joinGo(code, name, want));   // "Back" lands on the join sheet, code still there to correct
  }
  function leaveGame(quiet) { // back to my own table
    setFeel(feelKey());   // my own rules again
    gs.dial = (gs.dial || 0) + 1; clearTimeout(gs.timer); const l = glink; glink = null;
    if (l && l.open && !quiet) l.send({ t: 'bye' });
    gs.state = 'idle'; gs.since = 0; setTimeout(() => { if (gs.state === 'idle' && mode !== 'host') LINK.stop(); }, 350);
    if (mode === 'guest') { mode = 'solo'; room = soloRoom; myId = myIdSolo; }
    GN = null; lastV = null; lastRes = null; paused = false; releaseAll(); sstore.set('in', ''); setUrl(''); setOthers(); wake(false); AUDIO.whoosh(0, 0);
    noteOff(); renderLobby(undefined, true); show('lobby');
  }

  const TUNE = [['suckTime', 0.2, 2, 0.02], ['yankAt', 0.2, 1, 0.05], ['yankSpeed', 20, 300, 5], ['chainBoost', 0, 0.4, 0.02], ['contest', 0, 1, 0.05], ['suckRange', 10, 60, 1], ['lockTime', 0, 1.5, 0.05], ['lockBreak', 20, 120, 2], ['surgeMax', 0, 3, 0.1], ['hoseTime', 0.15, 1.2, 0.05],
    ['shotTime', 0.5, 3, 0.05], ['fireCooldown', 0, 2, 0.05], ['shieldArc', 0.1, 1, 0.05], ['meterPerShot', 0.02, 1, 0.005], ['mirrorTime', 0.5, 8, 0.25],
    ['armBasePerSec', 0, 3, 0.05], ['armPerPlayerPerSec', 0, 0.6, 0.01], ['armOnReturn', 0, 1, 0.02], ['poolAmmoMaxFrac', 0.05, 0.9, 0.01], ['ballsPerColorPerPlayer', 1, 5, 0.25], ['startCards', 0, 5, 1], ['cardEarn', 1, 12, 1], ['superTime', 3, 40, 1],
    ['botSpeedMul', 0.3, 2.5, 0.05], ['botPauseMul', 0.2, 3, 0.05], ['zoomAim', 0, 0.9, 0.05], ['zoomPool', 0, 0.8, 0.05], ['lensMag', 0, 0.5, 0.01], ['tubeKick', 0, 10, 0.2], ['jolt', 0, 20, 0.5], ['resultsCountdown', 3, 60, 1]];
  let tuneOpen = false;
  /* "Try: new feel / old feel": one switch for everything in FEELS (sim.js). Remembered on this device. */
  let myFeel = 'new', myGame = 'simple';
  const feelKey = () => myFeel === 'old' ? 'old' : myGame === 'full' ? 'newfull' : myGame === 'quick' ? 'new1' : 'new';
  function chooseFeel(name, game, quiet) {
    if (room.phase === 'round') return;
    myFeel = name === 'old' ? 'old' : 'new'; if (game) myGame = game === 'full' || game === 'quick' ? game : 'simple';
    setFeel(feelKey(), mode === 'guest' && GN && GN.feel ? GN.feel : undefined); store.set('feel', myFeel); store.set('game', myGame);
    $('feelnew').classList.toggle('sel', myFeel === 'new'); $('feelold').classList.toggle('sel', myFeel === 'old');
    $('gamerow').style.display = myFeel === 'new' ? '' : 'none'; $('gquick').classList.toggle('sel', myGame === 'quick'); $('gsimple').classList.toggle('sel', myGame === 'simple'); $('gfull').classList.toggle('sel', myGame === 'full');
    $('feelnote').textContent = myFeel === 'old' ? 'The full game as it was: SUCK button, aimed shield, cards and powers.' : myGame === 'quick' ? 'The simple game, but the first full tube wins.' : myGame === 'simple' ? 'Press a ball and hold. Four of a colour fill a tube and score a star. Three stars win.' : 'New controls, with cards, power balls and the mirror back on.';
    document.querySelector('.sub').textContent = CONFIG.tubesToWin > 1 ? 'Vacuum up balls. Fill three tubes to win.' : 'Vacuum up balls. First to fill any one tube wins.';
    const kp = document.querySelector('.keys'); if (kp) kp.textContent = myFeel === 'new' ? (myGame !== 'full' ? 'Desktop: hold the mouse on a ball · Shift shields' : 'Desktop: hold the mouse on a ball · Shift shields · 1–5 cards · D draws · Esc cancels') : 'Desktop: mouse drags · Space sucks · Shift shields · 1–5 cards · D draws · Esc cancels';
    const box = $('tune'); if (box.dataset.built) { box.dataset.built = ''; $('tunelist').textContent = ''; if (tuneOpen) { tuneOpen = false; toggleTune(); } }   // the sliders show the new numbers
    hint.step = store.get('hints.' + myFeel, '') === 'done' ? 9 : 0; hint.t = 0;
    if (!quiet) AUDIO.play('button', 0.8);
  }
  function toggleTune() {
    tuneOpen = !tuneOpen; const box = $('tune'); box.classList.toggle('on', tuneOpen);
    if (tuneOpen && !box.dataset.built) {
      box.dataset.built = '1'; const list = $('tunelist');
      for (const [k, a, b, st2] of TUNE) { const lab = el('label'), nm = el('span', '', k), val = el('b', '', String(CONFIG[k])), r = el('input'); r.type = 'range'; r.min = a; r.max = b; r.step = st2; r.value = CONFIG[k];
        r.oninput = () => { CONFIG[k] = +r.value; val.textContent = r.value; }; lab.appendChild(nm); lab.appendChild(r); lab.appendChild(val); list.appendChild(lab); }
    }
  }

  function start() {
    const canvas = $('stage'); VIEW.init(canvas);
    try { ui.touch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0; } catch (e) { }
    chooseFeel(store.get('feel', 'new'), store.get('game', 'simple'), true); $('feelnew').onclick = () => chooseFeel('new'); $('feelold').onclick = () => chooseFeel('old'); $('gquick').onclick = () => chooseFeel('new', 'quick'); $('gsimple').onclick = () => chooseFeel('new', 'simple'); $('gfull').onclick = () => chooseFeel('new', 'full');
    VIEW.state.hand = store.get('hand', 'R') === 'L' ? 'L' : 'R'; VIEW.state.haptics = store.get('vib', '1') !== '0'; AUDIO.setMute(store.get('mute', '0') === '1'); $('mute').classList.toggle('off', AUDIO.muted);
    let r = joinHuman(room, store.get('name', '')); if (!r.ok) r = joinHuman(room, ''); myId = r.seat.id;
    const lvl = store.get('level', 'easy'); for (let i = 0; i < (store.get('feel', 'new') === 'old' ? 3 : 2); i++) addBot(room, lvl);   // new feel opens on a smaller table: two bots   // a first game is against easy bots
    canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp);
    for (const t of ['touchstart', 'touchmove', 'touchend']) canvas.addEventListener(t, e => e.preventDefault(), { passive: false });
    for (const t of ['contextmenu', 'gesturestart', 'gesturechange', 'dblclick', 'selectstart']) document.addEventListener(t, e => { if (!(e.target && e.target.tagName === 'INPUT')) e.preventDefault(); }, { passive: false });
    window.addEventListener('keydown', e => onKey(e, true)); window.addEventListener('keyup', e => onKey(e, false));
    window.addEventListener('blur', () => { releaseAll(); }); window.addEventListener('orientationchange', () => { releaseAll(); }); document.addEventListener('visibilitychange', () => {
      if (mode === 'solo') { if (document.hidden && room.phase === 'round' && meIndex() >= 0) setPaused(true); return; }
      releaseAll(); const now = performance.now();
      if (mode === 'host' && HN) { HN.hold(document.hidden, now); last = now; }   // a hidden tab cannot run the game: tell everyone, and carry on when it is back
      else if (mode === 'guest' && GN) { GN.lastRx = now; if (glink && glink.open) glink.send({ t: document.hidden ? 'away' : 'back' }); }   // a bot minds my seat while I am away
      if (!document.hidden) wake(true);
    });
    $('addbot').onclick = () => { AUDIO.unlock(); if (mode === 'guest') return; const b = addBot(room, store.get('level', 'easy')); if (b) { if (HN) HN.sync(); renderLobby(b.id); } };
    $('play').onclick = () => { if (mode === 'guest') return; watching = false; begin(); };
    $('watch').onclick = () => { if (mode !== 'solo') return; AUDIO.unlock(); const nm = (room.seats.find(s => s.id === myId) || {}).name; leaveRoom(room, myId); const w = joinWatcher(room, nm); myId = w.seat.id; watching = true; begin(); };
    $('hand').onclick = () => { VIEW.state.hand = VIEW.state.hand === 'R' ? 'L' : 'R'; store.set('hand', VIEW.state.hand); renderLobby(); };
    $('snd').onclick = () => { AUDIO.unlock(); setMute(!AUDIO.muted); AUDIO.play('button', 0.8); };
    for (const id of ['vol', 'pvol']) { const v = $(id); v.value = store.get('vol', '0.8'); v.oninput = () => { AUDIO.unlock(); if (AUDIO.setVolume) AUDIO.setVolume(+v.value); store.set('vol', v.value); $('vol').value = $('pvol').value = v.value; }; v.onchange = () => AUDIO.play('button', 0.8); }
    if (AUDIO.setVolume) AUDIO.setVolume(+store.get('vol', '0.8'));
    for (const id of ['hand', 'vib', 'tunebtn', 'resume', 'phand', 'again', 'giveup', 'rlobby', 'quit']) $(id).addEventListener('click', () => AUDIO.play('button', 0.8));
    $('vib').onclick = () => { VIEW.state.haptics = !VIEW.state.haptics; store.set('vib', VIEW.state.haptics ? '1' : '0'); renderLobby(); };
    $('tunebtn').onclick = toggleTune; $('tuneclose').onclick = toggleTune;
    $('mute').onclick = () => { AUDIO.unlock(); setMute(!AUDIO.muted); }; $('menu').onclick = () => { if (mode === 'solo' && meIndex() < 0) toLobby(); else setPaused(true); };
    $('resume').onclick = () => setPaused(false); $('quit').onclick = toLobby; $('phand').onclick = () => { VIEW.state.hand = VIEW.state.hand === 'R' ? 'L' : 'R'; store.set('hand', VIEW.state.hand); };
    const pick = c => { if (mode === 'guest') { if (glink) glink.send({ t: 'choice', c }); room.choices[myId] = c; resultsState(); return; }
      choose(room, myId, c); if (c === 'giveup') watching = true; if (HN) { HN.sync(); resultsState(); } if (allAnswered(room)) nextRound(); };
    $('again').onclick = () => pick('again');
    $('giveup').onclick = () => pick('giveup');
    $('takeback').onclick = () => { if (mode === 'guest') { if (glink) glink.send({ t: 'seat', a: 'line' }); } else { joinLine(room, myId); if (HN) HN.sync(); } $('takeback').textContent = "You're in next round ✓"; $('takeback').disabled = true; AUDIO.play('tick', 0.7); };
    $('rlobby').onclick = toLobby; $('rleave').onclick = () => leaveGame();
    // playing together
    $('hostbtn').onclick = () => { AUDIO.unlock(); if (mode === 'solo') hostGo(sstore.get('hosting')); };
    $('joinbtn').onclick = () => { AUDIO.unlock(); if (mode === 'solo') { joinOpen(''); try { $('jcode').focus(); } catch (e) { } } };
    $('stophost').onclick = () => hostStop(); $('pstop').onclick = () => hostStop();
    $('copylink').onclick = () => { const t = $('linktxt'), done = () => { $('copylink').textContent = 'Copied ✓'; setTimeout(() => { $('copylink').textContent = 'Copy link'; }, 1500); };
      try { navigator.clipboard.writeText(t.value).then(done, () => { t.focus(); t.select(); }); } catch (e) { try { t.focus(); t.select(); } catch (e2) { } } };
    $('gseat').onclick = seatToggle; $('gleave').onclick = () => leaveGame();
    $('pseat').onclick = () => { seatToggle(); setPaused(false); };
    for (const id of ['others', 'pothers']) $(id).onclick = () => { setOthers(true); if (paused) menuState(); else renderLobby(); };
    $('jgo').onclick = () => joinPress('play'); $('jwatch').onclick = () => joinPress('watch');
    $('jback').onclick = () => { if (gs.state === 'naming') leaveGame(true); else show('lobby'); setUrl(''); };
    $('jcode').addEventListener('input', () => { const v = cleanCode($('jcode').value); if (v !== $('jcode').value) $('jcode').value = v; });
    for (const id of ['jcode', 'jname']) $(id).addEventListener('keydown', e => { if (e.key === 'Enter') { e.target.blur(); joinPress('play'); } });
    for (const id of ['hostbtn', 'joinbtn', 'stophost', 'pstop', 'copylink', 'gseat', 'gleave', 'pseat', 'others', 'pothers', 'jgo', 'jwatch', 'jback', 'rleave']) $(id).addEventListener('click', () => AUDIO.play('button', 0.8));
    $('jname').maxLength = CONFIG.nameMax; $('jcode').maxLength = CONFIG.codeLen;
    try { if (window.SLURP_CFG && typeof window.SLURP_CFG === 'object') Object.assign(CONFIG, window.SLURP_CFG); } catch (e) { }   // lets the test scripts point at a local broker
    setOthers(); renderLobby(); show('lobby'); started = true; last = performance.now(); requestAnimationFrame(frame);
    // opened from an invite link or QR code (?join=CODE, #join=CODE or #CODE): go straight to joining
    let code = ''; try { const m = /[?&#]join=([^&#]*)/i.exec(location.search + location.hash) || /^#([A-Za-z0-9]+)$/.exec(location.hash); code = cleanCode(m ? decodeURIComponent(m[1]) : ''); } catch (e) { }
    if (code.length === CONFIG.codeLen) { if (sstore.get('in') === code) joinGo(code, sstore.get('name') || store.get('name', ''), 'play'); else joinOpen(code); }   // a refresh mid-game walks straight back in
    else if (sstore.get('hosting')) hostGo(sstore.get('hosting'));                                                                        // a host's refresh reopens the same room code
  }
  return { start, get room() { return room; }, ui, get me() { return meIndex(); }, begin, toLobby, displace,
    get mode() { return mode; }, get host() { return HN; }, get guest() { return GN; }, get link() { return glink; }, get code() { return hostCode; }, get lastV() { return lastV; }, get netState() { return gs.state; } };
})();
