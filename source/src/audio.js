/* ============================================================
   5. AUDIO — everything synthesised with Web Audio: filtered noise, FM, inharmonic partials. No samples.

   Calls (all safe before unlock, when muted, or with no Web Audio at all):
     AUDIO.unlock()                         call from a user gesture (also self-installs gesture listeners)
     AUDIO.play(name, vol, pan, n, opt)     one-shot. vol 1 = "happened to me"; below 0.5 it is also shortened.
                                            pan -1..1. n = count / amount where the sound has one. opt = extras.
     AUDIO.sfx(name, {vol,pan,n,mine,...})  same thing with named arguments (mine:false => quiet + short)
     AUDIO.event(e, me, panOf)              plays the right sound for a sim event; panOf(playerId) -> -1..1 optional
     AUDIO.vacuum({amount,tension,contested,locked,pan})   call every frame while the nozzle is out
     AUDIO.whoosh(amount, give)             older form of vacuum(): amount 0..1, give = tension 0..1
     AUDIO.vacuumOthers(amount, tension)    one shared quiet bed for everybody else's sucking
     AUDIO.plunger(pull)                    call every frame while pulling (0..1); creak + ratchet follow it
     AUDIO.setMute(m) / AUDIO.muted, AUDIO.setVolume(0..1) / AUDIO.volume
     AUDIO.suspend() / AUDIO.resume(), AUDIO.ready, AUDIO.names, AUDIO.has(name), AUDIO.stats()

   Sound names for play():
     vacuum/balls  lock pop(opt.contested) rattle(n=secs) lost note(n=1..5) ammoIn(n=1..3, opt.kind) thunk land full retract tick
     cannon        thump(n=pull 0..1) heavyThump cardToss(n=flight secs) cardSpin(n=secs) dry incoming(n=2 for heavy/card)
     forming       clink bloop scatter clank fizzle
     hits          hitKnock hitHeavy(n) hitSplit splitCrack hitSwap(opt.from, opt.to colours) hitBackfire(n) hitAbduct block mirror dud ping
     shield        shieldUp shieldDown mirrorReady mirrorEnd
     cards         cardHover cardSelect cardCancel cardLoad cardDraw cardReady cardBad cardPlay surge shuffle wipeout
                   superOn superTick(n=secs left) superOff global
     table         button botAdd botRemove count(n=secs left) start win lose quake
   ============================================================ */
const AUDIO = (() => {
  const cl = (v, a, b) => v < a ? a : v > b ? b : v;
  const rnd = () => Math.random();
  const MAXV = 20;              // one-shot voices alive at once; the quietest/oldest is stolen beyond this
  const OTHER = 0.24;           // level event() gives to things that happen to other players
  let ctx = null, bus = null, master = null, muted = false, volume = 0.8, offline = false, hidden = false;
  let bufW = null, bufP = null, bufC = null;
  let V = null;                 // voice being built
  let vac = null, oth = null, plg = null;
  const voices = [], last = {}; let maxSeen = 0, stolen = 0;

  /* ---------- graph ---------- */
  function mkNoise() {
    const sr = ctx.sampleRate, n = sr * 2 | 0;
    bufW = ctx.createBuffer(1, n, sr); bufP = ctx.createBuffer(1, n, sr); bufC = ctx.createBuffer(1, n, sr);
    const w = bufW.getChannelData(0), p = bufP.getChannelData(0), c = bufC.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, e = 0, amp = 0;
    for (let i = 0; i < n; i++) {
      const x = rnd() * 2 - 1; w[i] = x;
      b0 = 0.99765 * b0 + x * 0.0990460; b1 = 0.96300 * b1 + x * 0.2965164; b2 = 0.57000 * b2 + x * 1.0526913;
      p[i] = (b0 + b1 + b2 + x * 0.1848) * 0.22;                     // pink-ish
      if (rnd() < 55 / sr) { e = 1; amp = 0.35 + rnd() * 0.65; }     // crackle: sparse little bursts
      c[i] = e > 0.001 ? x * e * amp : 0; e *= 0.985;
    }
  }
  function build(ac, isOffline) {
    ctx = ac; offline = !!isOffline; voices.length = 0; maxSeen = 0; stolen = 0; vac = oth = plg = null;
    for (const k in last) delete last[k];
    bus = ctx.createGain(); bus.gain.value = 0.85;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -15; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = 0.004; comp.release.value = 0.18;
    master = ctx.createGain(); master.gain.value = muted ? 0 : volume;
    // soft clipper as the final safety net: straight line to 0.75, then a tanh shoulder that never passes 0.97
    const pre = ctx.createGain(); pre.gain.value = 0.5;
    const sh = ctx.createWaveShaper(), N = 4097, cv = new Float32Array(N);
    for (let i = 0; i < N; i++) { const x = (i / (N - 1) * 2 - 1) * 2, a = Math.abs(x); cv[i] = a <= 0.75 ? x : Math.sign(x) * (0.75 + 0.22 * Math.tanh((a - 0.75) / 0.22)); }
    sh.curve = cv;
    bus.connect(comp); comp.connect(master); master.connect(pre); pre.connect(sh); sh.connect(ctx.destination);
    mkNoise();
  }
  function live() { return ctx && (offline || ctx.state === 'running'); }
  function resume() { if (ctx && !offline && !hidden && ctx.state !== 'running' && ctx.resume) { try { const r = ctx.resume(); if (r && r.catch) r.catch(() => { }); } catch (e) { } } }
  function suspend() { if (ctx && !offline && ctx.state === 'running' && ctx.suspend) { try { const r = ctx.suspend(); if (r && r.catch) r.catch(() => { }); } catch (e) { } } }
  function unlock() {
    try {
      if (!ctx) {
        const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext); if (!AC) return;
        build(new AC(), false);
        const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate); s.connect(ctx.destination); s.start(0); // iOS wake-up
        if (ctx.addEventListener) ctx.addEventListener('statechange', () => { if (ctx.state === 'interrupted') hidden || setTimeout(resume, 80); });
      }
      resume();
    } catch (e) { ctx = null; }
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    // iOS only starts or resumes audio inside a gesture, so every gesture is a chance to (re)start. Never before one.
    ['pointerdown', 'pointerup', 'touchend', 'mousedown', 'keydown', 'click'].forEach(t => document.addEventListener(t, unlock, { capture: true, passive: true }));
    document.addEventListener('visibilitychange', () => { hidden = document.hidden; if (hidden) suspend(); else resume(); });
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => { hidden = true; suspend(); });
      window.addEventListener('pageshow', () => { hidden = !!document.hidden; resume(); });
      window.addEventListener('focus', () => { hidden = !!document.hidden; resume(); });
    }
  }

  /* ---------- one-shot voices ---------- */
  function begin(name, vol, pan, short) {
    const g = ctx.createGain(); g.gain.value = vol;
    let p = null;
    if (pan && ctx.createStereoPanner) { p = ctx.createStereoPanner(); p.pan.value = cl(pan, -1, 1) * 0.85; g.connect(p); p.connect(bus); } else g.connect(bus);
    return { name, g, p, vol, t0: ctx.currentTime + 0.004, end: 0, n: 0, srcs: [], ds: short ? 0.62 : 1, short, rv: 1 + (rnd() - 0.5) * 0.06, dead: false };
  }
  function done(v) {
    if (--v.n > 0 || v.dead) return;
    v.dead = true; try { v.g.disconnect(); if (v.p) v.p.disconnect(); } catch (e) { }
    const i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1);
  }
  function track(v, src, tail, stopAt) {
    v.n++; v.srcs.push(src); if (stopAt > v.end) v.end = stopAt;
    src.onended = () => { try { tail.disconnect(); } catch (e) { } done(v); };
  }
  function steal() {
    const t = ctx.currentTime; let w = -1, ws = 1e9;
    for (let i = 0; i < voices.length; i++) { const v = voices[i]; if (v.stolen) continue; const s = v.vol * 4 + (v.end - t); if (s < ws) { ws = s; w = i; } }
    if (w < 0) return; const v = voices[w]; v.stolen = true; stolen++;
    v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, 0.006);
    for (const s of v.srcs) { try { s.stop(t + 0.04); } catch (e) { } }
  }
  /* primitives — times in seconds from the start of the voice, levels relative to the voice */
  function envl(g, t, a, dur, vol) {
    a = Math.min(a, dur * 0.5);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  function T(type, f0, f1, dur, vol, when, a, o) {           // oscillator: o.sw = fraction of dur the glide takes, o.lp = low-pass Hz, o.vib = {f, d}
    const v = V; o = o || {}; dur *= v.ds; const t = v.t0 + (when || 0) * v.ds;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    f0 *= v.rv; f1 = f1 ? f1 * v.rv : f0;
    osc.type = type; osc.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur * (o.sw || 1));
    envl(g, t, a || 0.004, dur, vol);
    let lfo = null;
    if (o.vib) { lfo = ctx.createOscillator(); const lg = ctx.createGain(); lfo.frequency.value = o.vib.f; lg.gain.setValueAtTime(o.vib.d, t); lg.gain.exponentialRampToValueAtTime(Math.max(0.01, o.vib.d * 0.1), t + dur); lfo.connect(lg); lg.connect(osc.frequency); lfo.start(t); lfo.stop(t + dur + 0.02); }
    if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; f.Q.value = 0.6; osc.connect(f); f.connect(g); } else osc.connect(g);
    g.connect(v.g); osc.start(t); osc.stop(t + dur + 0.02); track(v, osc, g, t + dur);
  }
  function N(ftype, f0, f1, q, dur, vol, when, a, o) {        // filtered noise: o.buf 'p' pink, 'c' crackle
    const v = V; o = o || {}; dur *= v.ds; const t = v.t0 + (when || 0) * v.ds;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = o.buf === 'p' ? bufP : o.buf === 'c' ? bufC : bufW; s.loop = true;
    f.type = ftype; f.Q.value = q; f0 *= v.rv; f1 = f1 ? f1 * v.rv : f0;
    f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    envl(g, t, a || 0.002, dur, vol);
    s.connect(f); f.connect(g); g.connect(v.g); s.start(t, rnd() * 1.8); s.stop(t + dur + 0.02); track(v, s, g, t + dur);
  }
  function FM(fc, ratio, i0, i1, dur, vol, when, a, fend) {   // two-operator FM: bells, clanks, servos
    const v = V; dur *= v.ds; const t = v.t0 + (when || 0) * v.ds;
    const c = ctx.createOscillator(), m = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain();
    fc *= v.rv; const fm = fc * ratio;
    c.frequency.setValueAtTime(fc, t); m.frequency.setValueAtTime(fm, t);
    if (fend) { c.frequency.exponentialRampToValueAtTime(fend * v.rv, t + dur); m.frequency.exponentialRampToValueAtTime(fend * v.rv * ratio, t + dur); }
    mg.gain.setValueAtTime(Math.max(0.01, i0 * fm), t); mg.gain.exponentialRampToValueAtTime(Math.max(0.01, i1 * fm), t + dur);
    envl(g, t, a || 0.003, dur, vol);
    m.connect(mg); mg.connect(c.frequency); c.connect(g); g.connect(v.g);
    c.start(t); m.start(t); c.stop(t + dur + 0.02); m.stop(t + dur + 0.02); track(v, c, g, t + dur);
  }
  function M(f, ratios, decs, vol, when) {                    // struck object: a few inharmonic sine partials
    for (let i = 0; i < ratios.length; i++) T('sine', f * ratios[i], 0, decs[i], vol / (1 + i * 0.45), when, 0.0015);
  }
  function rattle(at, dur, lv) {                              // ball clattering along the ribbed hose
    const k = 7;
    for (let i = 0; i < k; i++) {
      const t = at + dur * Math.pow((i + 0.3 + rnd() * 0.5) / k, 0.85), f = 700 + rnd() * 1100, a = lv * (0.6 + 0.5 * i / k);
      N('bandpass', f, f * 0.8, 5, 0.02, a * 1.5, t, 0.001); T('sine', 330 + rnd() * 240, 250, 0.03, a, t, 0.002);
    }
  }
  function spin(at, dur, lv) {                                // a card turning over and over in the air
    let t = at, i = 0;
    while (t < at + dur) { const u = (t - at) / dur, hi = i++ & 1; N('bandpass', hi ? 3400 : 2300, hi ? 4300 : 3000, 3.5, 0.04, lv * (1 - 0.6 * u), t, 0.012); t += 0.062 + 0.045 * u; }
  }
  const SC = [0, 2, 4, 7, 12];    // tube climb: G A B D G — the fourth leans, the fifth lands home
  const COLF = [330, 415, 523];   // one pitch per ball colour, for the repaint slide
  const FORM = { knock: 'clink', recolor: 'bloop', split: 'scatter', heavy: 'clank' };

  const S = {
    /* ---- vacuum & balls ---- */
    lock() { N('highpass', 4200, 0, 0.7, 0.008, 0.5, 0, 0.0008); T('sine', 2100, 1750, 0.032, 0.42, 0, 0.001); T('sine', 3170, 0, 0.016, 0.16, 0, 0.001); },
    pop(n, o) {
      if (o.chain > 1) V.rv = Math.pow(2, Math.min(o.chain - 1, 5) * 2 / 12);   // a run of pops climbs a whole tone each time
      if (o.snap) { T('sine', 1500, 2600, 0.045, 0.3, 0, 0.001); N('highpass', 5200, 0, 0.8, 0.03, 0.3, 0, 0.0008); }   // a yanked ball leaves with a snap
      T('sine', 600, 150, 0.12, 0.72, 0, 0.002, { sw: 0.45 }); T('triangle', 300, 118, 0.075, 0.26, 0, 0.002);
      N('bandpass', 3300, 1500, 1.2, 0.035, 0.46, 0, 0.0008); N('bandpass', 1900, 480, 2, 0.15, 0.17, 0.008, 0.008);
      T('sine', 930, 1560, 0.055, 0.15, 0.04, 0.004);
      if (o.contested) { N('bandpass', 2400, 1300, 1.2, 0.13, 0.5, 0, 0.002, { buf: 'c' }); T('sine', 128, 52, 0.17, 0.5, 0, 0.003, { sw: 0.6 }); }
      if (!V.short && o.rattle !== false) rattle(0.07, o.hose || 0.4, 0.085);
    },
    rattle(n) { rattle(0, n || 0.45, 0.2); },
    lost() { T('sine', 520, 230, 0.15, 0.36, 0, 0.006); N('bandpass', 2300, 650, 2, 0.13, 0.26, 0, 0.004); T('triangle', 196, 150, 0.08, 0.2, 0.1, 0.006); },
    note(n) {
      V.rv = 1 + (rnd() - 0.5) * 0.006;
      const c = cl(n | 0 || 1, 1, 5), f = 392 * Math.pow(2, SC[c - 1] / 12), hard = c === 4, top = c >= 5, k = hard ? 1.35 : 1;
      T('sine', hard ? 176 : 150, 62, hard ? 0.13 : 0.095, 0.5 * k, 0, 0.003, { sw: 0.6 }); N('lowpass', hard ? 760 : 470, 160, 0.7, 0.065, 0.36 * k, 0, 0.002, { buf: 'p' });
      T('triangle', f, 0, top ? 0.5 : 0.32, 0.36, 0.004, 0.005); T('sine', f * 2, 0, 0.13, 0.1, 0.004); T('sine', f * 3.93, 0, 0.06, 0.07, 0.004, 0.002); T('sine', f * 0.5, 0, 0.15, 0.15, 0.004);
      if (hard) { N('bandpass', 1500, 950, 3, 0.03, 0.26, 0, 0.001); T('sine', f * 2.76, 0, 0.09, 0.08, 0.004, 0.002); }
      if (top) { [7, 12, 19].forEach((s, i) => T('triangle', f * Math.pow(2, s / 12), 0, 0.26, 0.2, 0.06 * (i + 1), 0.004)); N('highpass', 6000, 9000, 0.7, 0.25, 0.05, 0.05, 0.05); }
    },
    ammoIn(n, o) {
      const c = cl(n | 0 || 1, 1, 3);
      FM(170 + c * 38, 2.41, 3, 0.3, 0.1, 0.34, 0, 0.002); N('bandpass', 2600, 1900, 6, 0.04, 0.4, 0, 0.001); T('sine', 140, 70, 0.075, 0.36, 0, 0.003);
      const k = o.kind && FORM[o.kind]; if (k && k !== 'clink' && !V.short) { const g = V.g; V.g = ctx.createGain(); V.g.gain.value = 0.45; V.g.connect(g); const t0 = V.t0; V.t0 += 0.07; S[k](0, o); V.t0 = t0; V.g = g; }
    },
    thunk() { T('sine', 138, 60, 0.13, 0.55, 0, 0.003, { sw: 0.6 }); T('triangle', 276, 150, 0.05, 0.26, 0, 0.002); N('bandpass', 620, 380, 2.5, 0.04, 0.42, 0, 0.001); N('lowpass', 450, 170, 0.8, 0.08, 0.42, 0, 0.002, { buf: 'p' }); },
    land() { T('sine', 330, 170, 0.055, 0.3, 0, 0.003); N('lowpass', 950, 380, 0.7, 0.035, 0.22, 0, 0.002, { buf: 'p' }); },
    full() {
      N('bandpass', 950, 250, 0.9, 0.5, 0.42, 0, 0.05, { buf: 'p' }); N('highpass', 2600, 0, 0.6, 0.26, 0.05, 0, 0.03);
      T('sine', 104, 80, 0.21, 0.6, 0.045, 0.018); T('triangle', 52, 42, 0.21, 0.3, 0.045, 0.018, { lp: 300 }); T('triangle', 208, 160, 0.19, 0.3, 0.045, 0.018, { lp: 520 });
    },
    retract() {
      N('bandpass', 520, 5200, 4, 0.125, 0.36, 0, 0.004); T('sawtooth', 95, 430, 0.125, 0.11, 0, 0.004, { lp: 2600 }); N('highpass', 3000, 0, 0.7, 0.11, 0.12, 0, 0.003, { buf: 'c' });
      T('sine', 470, 215, 0.055, 0.62, 0.128, 0.001, { sw: 0.5 }); T('sine', 1190, 900, 0.02, 0.16, 0.128, 0.001); N('bandpass', 770, 620, 8, 0.04, 0.6, 0.128, 0.001);
    },
    tick() { T('sine', 900, 0, 0.03, 0.3, 0, 0.002); N('highpass', 5000, 0, 0.7, 0.006, 0.15, 0, 0.0008); },
    /* ---- cannon ---- */
    dry() { N('bandpass', 1250, 700, 3, 0.03, 0.42, 0, 0.001); T('sine', 240, 175, 0.035, 0.3, 0, 0.002); N('lowpass', 520, 200, 0.7, 0.1, 0.16, 0.02, 0.012, { buf: 'p' }); },
    thump(n) {
      const s = 0.8 + 0.3 * cl(n === undefined ? 0.7 : n, 0, 1);
      T('sine', 190 * s, 40, 0.27, 0.9, 0, 0.002, { sw: 0.45 }); N('lowpass', 1100, 180, 0.7, 0.16, 0.55, 0, 0.001); N('bandpass', 2600, 900, 1.5, 0.03, 0.3, 0, 0.0008);
      T('triangle', 390 * s, 110, 0.1, 0.42, 0, 0.002); N('bandpass', 820, 300, 1.5, 0.09, 0.55, 0, 0.001); N('bandpass', 520, 200, 1.2, 0.26, 0.14, 0.04, 0.03, { buf: 'p' });
    },
    heavyThump() {
      T('sine', 122, 30, 0.44, 0.95, 0, 0.003, { sw: 0.5 }); N('lowpass', 620, 110, 0.7, 0.3, 0.6, 0, 0.002, { buf: 'p' }); N('bandpass', 1500, 600, 1.5, 0.04, 0.3, 0, 0.001);
      M(176, [1, 1.48, 2.9], [0.3, 0.22, 0.14], 0.2); N('bandpass', 520, 220, 1.5, 0.14, 0.55, 0, 0.001); T('triangle', 244, 70, 0.14, 0.4, 0, 0.002);
    },
    cardToss(n) { N('bandpass', 900, 4300, 2, 0.15, 0.36, 0, 0.004); T('triangle', 500, 810, 0.095, 0.2, 0, 0.004); if (!V.short) spin(0.1, n || 0.55, 0.2); },
    cardSpin(n) { spin(0, n || 0.8, 0.26); },
    incoming(n) {
      T('square', 740, 0, 0.075, 0.2, 0, 0.005, { lp: 2100 }); T('square', 988, 0, 0.1, 0.2, 0.095, 0.005, { lp: 2100 }); T('sine', 370, 0, 0.19, 0.12, 0, 0.01);
      if (n >= 2) T('square', 1319, 0, 0.11, 0.16, 0.19, 0.005, { lp: 2400 });
    },
    /* ---- powers forming in the pool: one voice each ---- */
    clink() { N('highpass', 5200, 0, 1, 0.012, 0.3, 0, 0.0008); M(2093, [1, 1.49, 2.31], [0.14, 0.095, 0.06], 0.2); N('highpass', 6000, 0, 1, 0.008, 0.16, 0.055, 0.0008); M(2637, [1, 1.49], [0.075, 0.05], 0.11, 0.055); },
    bloop() { T('sine', 300, 730, 0.115, 0.4, 0, 0.006); T('sine', 730, 430, 0.15, 0.4, 0.112, 0.006); T('triangle', 600, 1460, 0.11, 0.06, 0, 0.006); N('bandpass', 700, 1600, 6, 0.11, 0.1, 0, 0.02); },
    scatter() { [1250, 940, 700].forEach((f, i) => { T('triangle', f, f * 0.94, 0.07, 0.28, i * 0.055, 0.002); N('bandpass', f * 2, 0, 8, 0.02, 0.26, i * 0.055, 0.001); }); T('sine', 500, 580, 0.08, 0.14, 0.17, 0.004, { vib: { f: 42, d: 45 } }); },
    clank() { M(176, [1, 1.48, 2.9, 4.13], [0.44, 0.34, 0.25, 0.16], 0.3); N('bandpass', 720, 500, 2, 0.05, 0.46, 0, 0.001); T('sine', 88, 58, 0.13, 0.46, 0, 0.003); },
    fizzle() { N('highpass', 5200, 2400, 0.8, 0.07, 0.3, 0, 0.004); T('sine', 1400, 700, 0.075, 0.2, 0, 0.004); },   // a power wears off a pool ball
    /* ---- things that hit you: each echoes its forming voice ---- */
    hitKnock() {   // sharp crack, the grate rings, the ball pings loose
      N('bandpass', 2700, 1300, 1.5, 0.03, 0.8, 0, 0.0008); T('square', 430, 180, 0.035, 0.34, 0, 0.001, { lp: 3000 });
      M(1397, [1, 1.49, 2.31], [0.17, 0.11, 0.065], 0.24); T('sine', 740, 1480, 0.09, 0.36, 0.045, 0.003); T('sine', 1100, 1650, 0.05, 0.15, 0.15, 0.003);
    },
    hitHeavy(n) {  // low clang and thud
      M(110, [1, 1.48, 2.9, 4.13, 5.7], [0.62, 0.46, 0.32, 0.2, 0.11], 0.5); T('triangle', 220, 62, 0.16, 0.4, 0, 0.002); M(220, [1, 1.48, 2.9], [0.34, 0.25, 0.16], 0.3); T('sine', 108, 34, 0.35, 0.95, 0, 0.002, { sw: 0.5 });
      N('lowpass', 540, 110, 0.7, 0.23, 0.62, 0, 0.002, { buf: 'p' }); N('bandpass', 1800, 900, 1.5, 0.022, 0.36, 0, 0.0008);
      T('sine', 600, 1150, 0.07, 0.2, 0.1, 0.003); if (n !== 1) T('sine', 520, 1000, 0.07, 0.17, 0.19, 0.003);
    },
    hitSplit() {   // one prong of a split: a quick light rattle
      [940, 1250, 700, 1050, 830].forEach((f, i) => { T('triangle', f, f * 0.9, 0.034, 0.32, i * 0.027, 0.001); N('bandpass', f * 1.6, 0, 7, 0.014, 0.26, i * 0.027, 0.0008); });
      T('sine', 700, 1150, 0.06, 0.2, 0.15, 0.003);
    },
    splitCrack() { // the split itself: a crack, then three prongs springing apart
      N('bandpass', 3000, 1200, 2, 0.05, 0.5, 0, 0.0008); [1250, 940, 700].forEach((f, i) => T('triangle', f, f * 0.8, 0.05, 0.16, i * 0.012, 0.001));
      [520, 660, 830].forEach((f, i) => T('sine', f * 0.6, f * 1.25, 0.19, 0.24, 0.012 + i * 0.022, 0.003, { vib: { f: 30 + i * 7, d: f * 0.14 } }));
    },
    hitSwap(n, o) { // repaint: a short pitch slide from the old colour's note to the new one's
      const a = COLF[o.from] || 370, b = COLF[o.to] || (o.from === undefined ? 554 : a * 1.5);
      T('triangle', a, b, 0.17, 0.46, 0, 0.006, { sw: 0.7 }); T('sine', a * 2, b * 2, 0.17, 0.12, 0, 0.006, { sw: 0.7 }); N('bandpass', 600, 1900, 5, 0.13, 0.2, 0, 0.02);
      T('sine', b, 0, 0.1, 0.2, 0.15, 0.006); if (o.count === -1) T('sine', b, b * 0.5, 0.12, 0.2, 0.2, 0.006);
    },
    hitBackfire(n) { // sputter, then the tube pours away
      [0, 0.05, 0.085, 0.15, 0.185].forEach(t => { N('lowpass', 520 + rnd() * 320, 200, 1, 0.036, 0.62, t, 0.002); T('sawtooth', 72 + rnd() * 22, 52, 0.042, 0.3, t, 0.002, { lp: 520 }); });
      const k = cl(n | 0 || 4, 1, 5);
      for (let i = 0; i < k; i++) { const t = 0.27 + i * 0.058 - i * i * 0.003; FM(330 - i * 34, 2.41, 2.5, 0.3, 0.07, 0.26, t, 0.002); N('bandpass', 2400 - i * 220, 0, 6, 0.025, 0.24, t, 0.001); }
      N('bandpass', 1500, 380, 1.5, 0.3, 0.14, 0.25, 0.04, { buf: 'p' });
    },
    hitAbduct() {  // servo whirr and snatch
      T('square', 180, 770, 0.27, 0.16, 0, 0.012, { lp: 2400, vib: { f: 57, d: 26 } }); T('sawtooth', 362, 1540, 0.27, 0.07, 0, 0.012, { lp: 3200 });
      N('bandpass', 800, 5200, 2.5, 0.075, 0.55, 0.27, 0.003); T('sine', 300, 920, 0.065, 0.46, 0.278, 0.002); T('sine', 640, 240, 0.055, 0.34, 0.335, 0.002);
    },
    block() {      // dull rubbery bonk, nothing rings
      N('bandpass', 720, 420, 2.5, 0.08, 0.9, 0, 0.001); N('bandpass', 1400, 800, 2, 0.03, 0.4, 0, 0.001); T('triangle', 212, 120, 0.125, 0.55, 0, 0.002); T('sine', 96, 70, 0.1, 0.4, 0, 0.003);
      T('sine', 335, 250, 0.17, 0.2, 0.01, 0.004, { vib: { f: 38, d: 32 } });
    },
    mirror() {     // glassy zing that bounces back up
      [1568, 2093, 2637, 3520].forEach((f, i) => FM(f, 1.41, 1.6, 0.05, 0.42, 0.15, i * 0.028, 0.002));
      T('sine', 880, 1760, 0.19, 0.24, 0, 0.01, { sw: 0.8 }); N('highpass', 5200, 9000, 0.8, 0.3, 0.1, 0, 0.11);
    },
    dud() { N('lowpass', 430, 180, 1, 0.1, 0.5, 0, 0.006, { buf: 'p' }); N('bandpass', 720, 340, 2, 0.06, 0.4, 0.005, 0.004); T('triangle', 262, 196, 0.085, 0.42, 0.01, 0.005, { lp: 900 }); T('triangle', 196, 139, 0.12, 0.36, 0.11, 0.005, { lp: 800 }); T('sine', 98, 70, 0.1, 0.25, 0.11, 0.005); },
    ping() { M(1568, [1, 2.76, 5.4], [0.4, 0.22, 0.08], 0.32); },
    /* ---- shield ---- */
    shieldUp() { N('bandpass', 400, 1700, 2.5, 0.12, 0.34, 0, 0.01); T('triangle', 196, 294, 0.105, 0.34, 0, 0.006); T('sine', 588, 0, 0.08, 0.1, 0.06, 0.005); },
    shieldDown() { N('bandpass', 1450, 380, 2.5, 0.1, 0.26, 0, 0.006); T('triangle', 294, 185, 0.095, 0.26, 0, 0.006); },
    mirrorReady() { V.rv = 1; T('triangle', 659, 0, 0.15, 0.28, 0, 0.005); T('triangle', 988, 0, 0.32, 0.3, 0.1, 0.005); FM(1976, 1.41, 2, 0.05, 0.42, 0.1, 0.1, 0.004); N('highpass', 7000, 0, 0.7, 0.22, 0.06, 0.1, 0.05); },
    mirrorEnd() { T('triangle', 988, 659, 0.23, 0.2, 0, 0.01); N('highpass', 6000, 3000, 1, 0.2, 0.07, 0, 0.01); },
    /* ---- cards ---- */
    cardHover() { N('bandpass', 3800, 4700, 4, 0.02, 0.3, 0, 0.002); T('sine', 1320, 0, 0.026, 0.16, 0, 0.003); },
    cardSelect() { N('bandpass', 2400, 5300, 2, 0.055, 0.3, 0, 0.003); T('triangle', 660, 990, 0.075, 0.3, 0.01, 0.004); },
    cardCancel() { N('bandpass', 4300, 1800, 2, 0.065, 0.26, 0, 0.003); T('triangle', 620, 415, 0.095, 0.28, 0.01, 0.004); },
    cardLoad() { N('highpass', 2500, 5000, 1, 0.065, 0.26, 0, 0.004); T('triangle', 440, 660, 0.065, 0.2, 0.03, 0.004); N('bandpass', 1500, 0, 6, 0.022, 0.42, 0.095, 0.001); T('sine', 262, 200, 0.045, 0.36, 0.095, 0.002); },
    cardDraw() { N('bandpass', 2000, 5300, 1.5, 0.085, 0.36, 0, 0.004); T('sine', 784, 1175, 0.085, 0.2, 0.04, 0.005); },
    cardReady() { V.rv = 1; T('triangle', 784, 0, 0.085, 0.24, 0, 0.004); T('triangle', 1175, 0, 0.16, 0.24, 0.08, 0.004); N('highpass', 6500, 0, 0.7, 0.1, 0.06, 0.08, 0.02); },
    cardBad() { T('sawtooth', 311, 207, 0.32, 0.2, 0, 0.012, { lp: 1400 }); T('sawtooth', 220, 147, 0.32, 0.2, 0, 0.012, { lp: 1400 }); N('lowpass', 900, 200, 1, 0.3, 0.2, 0, 0.02, { buf: 'p' }); },
    cardPlay() { V.rv = 1; [523, 659, 784, 1047].forEach((f, i) => T('triangle', f, 0, 0.17, 0.26, i * 0.05, 0.004)); N('highpass', 4000, 7000, 1, 0.2, 0.1, 0, 0.02); },
    surge() {      // one colour powers up: rising sweep and a run of sparks
      T('sawtooth', 110, 660, 0.43, 0.15, 0, 0.03, { lp: 2600 }); N('bandpass', 400, 5200, 2, 0.43, 0.28, 0, 0.06);
      for (let i = 0; i < 5; i++) FM(1047 * Math.pow(2, i * 2 / 12), 2.76, 1.5, 0.05, 0.16, 0.13, 0.2 + i * 0.045, 0.002);
    },
    shuffle() {    // riffle and tumble
      for (let i = 0; i < 10; i++) { const f = 1500 + rnd() * 2600; N('bandpass', f, f * 0.8, 5, 0.024, 0.34, i * 0.032, 0.001); }
      [0, 1, 2, 3].forEach(i => { const f = 392 * Math.pow(2, [0, 2, 4, 7, 9][rnd() * 5 | 0] / 12); T('triangle', f, f * 0.97, 0.055, 0.2, 0.05 + i * 0.075, 0.003); });
      T('sine', 240, 150, 0.06, 0.34, 0.35, 0.002); N('bandpass', 900, 0, 5, 0.025, 0.3, 0.35, 0.001);
    },
    wipeout() {    // everything drains away
      N('bandpass', 2600, 160, 1.5, 0.72, 0.5, 0, 0.02); T('sawtooth', 233, 49, 0.72, 0.17, 0, 0.02, { lp: 1800 });
      for (let i = 0; i < 6; i++) T('sine', 310 - i * 32, 90, 0.065, 0.3, 0.1 + i * 0.08, 0.003);
      T('sine', 90, 42, 0.2, 0.55, 0.62, 0.004);
    },
    superOn() {    // supercharge starts: a buzzing wind-up that snaps bright
      V.rv = 1; T('sawtooth', 147, 587, 0.36, 0.15, 0, 0.02, { lp: 3000 }); [294, 440, 587, 880].forEach((f, i) => T('square', f, 0, 0.13, 0.13, 0.06 * i, 0.004, { lp: 3200 }));
      N('highpass', 3000, 8000, 1, 0.42, 0.3, 0, 0.1, { buf: 'c' }); FM(1760, 1.5, 3, 0.05, 0.5, 0.12, 0.3, 0.004);
    },
    superTick(n) { // running out: n = seconds left, pitch creeps up as it gets close
      const k = cl(n === undefined ? 3 : n, 0, 5); V.rv = 1;
      T('square', 880 * (1 + (5 - k) * 0.06), 0, 0.055, 0.2, 0, 0.003, { lp: 3000 }); N('highpass', 3500, 0, 1, 0.035, 0.2, 0, 0.002, { buf: 'c' });
      if (k <= 1) T('square', 880 * (1 + (5 - k) * 0.06), 0, 0.055, 0.2, 0.09, 0.003, { lp: 3000 });
    },
    superOff() { T('sawtooth', 587, 110, 0.4, 0.15, 0, 0.01, { lp: 2400 }); N('bandpass', 4000, 300, 2, 0.4, 0.16, 0, 0.01); T('sine', 110, 70, 0.11, 0.36, 0.36, 0.004); },
    global() {     // a card turned out to hit the whole table
      T('sine', 72, 34, 0.95, 0.85, 0, 0.004, { sw: 0.6 }); N('lowpass', 320, 80, 0.8, 0.62, 0.55, 0, 0.003, { buf: 'p' });
      M(98, [1, 1.51, 2.27, 2.94, 4.07, 5.3], [1.4, 1.1, 0.9, 0.7, 0.5, 0.35], 0.3);
      T('sawtooth', 196, 784, 0.5, 0.11, 0.05, 0.12, { lp: 3000 }); T('sawtooth', 197.5, 790, 0.5, 0.11, 0.05, 0.12, { lp: 3000 }); N('highpass', 3000, 6000, 0.7, 1.0, 0.2, 0, 0.01);
    },
    /* ---- table & round ---- */
    button() { T('sine', 192, 120, 0.045, 0.5, 0, 0.001); T('triangle', 384, 240, 0.03, 0.3, 0, 0.001); N('bandpass', 2600, 0, 3, 0.012, 0.34, 0, 0.0008); T('sine', 1500, 1200, 0.016, 0.12, 0, 0.001); },
    botAdd() {     // a ball drops into a seat and settles
      T('sine', 920, 300, 0.125, 0.3, 0, 0.006); T('sine', 185, 70, 0.1, 0.6, 0.125, 0.002, { sw: 0.6 }); N('lowpass', 600, 180, 0.8, 0.06, 0.4, 0.125, 0.002, { buf: 'p' }); N('bandpass', 640, 400, 2.5, 0.04, 0.4, 0.125, 0.001);
      T('sine', 170, 80, 0.06, 0.26, 0.235, 0.002); T('sine', 160, 85, 0.04, 0.12, 0.3, 0.002);
    },
    botRemove() { T('sine', 220, 780, 0.085, 0.5, 0, 0.002); N('bandpass', 1500, 3600, 2, 0.032, 0.36, 0, 0.001); T('sine', 760, 1120, 0.065, 0.16, 0.08, 0.004); },
    count(n) { V.rv = 1; const k = n === undefined ? 5 : n; T('sine', k <= 0 ? 1568 : k <= 3 ? 1175 : 880, 0, k <= 0 ? 0.3 : 0.06, 0.32, 0, 0.003); T('triangle', k <= 3 ? 587 : 440, 0, 0.05, 0.14, 0, 0.003); N('highpass', 5000, 0, 0.7, 0.007, 0.16, 0, 0.0008); },
    start() { V.rv = 1; [392, 523, 784].forEach((f, i) => { T('triangle', f, 0, i === 2 ? 0.45 : 0.13, 0.3, i * 0.11, 0.004); T('sine', f * 2.76, 0, 0.06, 0.05, i * 0.11, 0.002); }); T('triangle', 1175, 0, 0.4, 0.16, 0.22, 0.006); N('bandpass', 500, 4200, 2, 0.32, 0.18, 0, 0.05); },
    win() {
      V.rv = 1; [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => { T('triangle', f, 0, 0.3, 0.26, 0.12 + i * 0.085, 0.004); T('sine', f * 2.76, 0, 0.08, 0.045, 0.12 + i * 0.085, 0.002); });
      [1047, 1319, 1568].forEach(f => T('triangle', f, 0, 0.8, 0.15, 0.66, 0.01)); FM(2093, 1.41, 2, 0.05, 0.8, 0.07, 0.66, 0.01); T('sine', 131, 0, 0.5, 0.3, 0.66, 0.01);
      N('highpass', 6000, 9000, 0.7, 0.7, 0.07, 0.66, 0.05);
    },
    lose() {
      V.rv = 1; [523, 466, 392, 311].forEach((f, i) => { T('triangle', f, f * 0.97, 0.3, 0.24, i * 0.14, 0.006); T('sawtooth', f * 0.5, f * 0.485, 0.3, 0.07, i * 0.14, 0.006, { lp: 900 }); });
      T('sawtooth', 156, 104, 0.5, 0.14, 0.56, 0.02, { lp: 800 }); T('sine', 78, 52, 0.5, 0.36, 0.56, 0.02);
    },
    quake() { T('sine', 62, 36, 0.72, 0.75, 0, 0.02); N('bandpass', 420, 170, 1.2, 0.62, 0.5, 0, 0.03, { buf: 'p' }); T('triangle', 124, 72, 0.6, 0.3, 0, 0.02); N('lowpass', 230, 70, 1, 0.62, 0.6, 0, 0.02, { buf: 'p' }); for (let i = 0; i < 6; i++) T('sine', 240 + rnd() * 160, 120, 0.05, 0.16, 0.08 + i * 0.07 + rnd() * 0.03, 0.003); },
  };
  // other names the tables or older code may use
  const ALIAS = { knock: 'hitKnock', hitPiece: 'hitSplit', recolor: 'hitSwap', hitRecolor: 'hitSwap', backfire: 'hitBackfire', abduct: 'hitAbduct', blocked: 'block', mirrored: 'mirror', supercharge: 'superOn', superStart: 'superOn', superEnd: 'superOff', superWarn: 'superTick', split: 'splitCrack', cardCancelled: 'cardCancel', cardSpinning: 'cardSpin', roundStart: 'start', countdown: 'count', click: 'button', drawReady: 'cardReady', mirrorCharged: 'mirrorReady', puff: 'full', hitDud: 'dud', globalCard: 'global', cardGlobal: 'global', superchargeEnd: 'superOff', botDrop: 'botAdd', botPop: 'botRemove', disarm: 'fizzle' };
  // loudness trim per sound (dB), set from measurement so that classes of sound sit where they should
  const TRIM = {"lock":2.1, "pop":5.4, "rattle":1.3, "lost":5, "note":3, "ammoIn":1.6, "thunk":2.4, "land":8.4, "full":-4.9, "retract":-1.7, "tick":9.5, "dry":9.4, "thump": 4.5, "heavyThump":4.3, "cardToss":14, "cardSpin":7.1, "incoming":3.3, "clink":8.9, "bloop":-0.4, "scatter":4.9, "clank":6.5, "hitKnock":8.1, "hitHeavy": 1.2, "hitSplit":8.9, "splitCrack":8, "hitSwap":12.2, "hitBackfire":6.6, "hitAbduct":5, "block":8.8, "mirror":2.6, "dud":7, "ping":-6, "shieldUp":6.7, "shieldDown":9.6, "mirrorReady":-1.9, "mirrorEnd":3.1, "cardHover":9, "cardSelect":7.7, "cardCancel":7.5, "cardLoad":3.4, "cardDraw":9.3, "cardReady":3.8, "cardBad":8, "cardPlay":0, "surge":2.3, "shuffle":4.9, "wipeout":5.7, "superOn":1.9, "superTick":4, "superOff":3.6, "global":3.1, "button":4, "botAdd":-1.3, "botRemove":6, "count":3, "start":1.2, "win":0.9, "lose":8.1, "fizzle": 4, "quake":2};
  const GAP = { cardHover: 0.05, land: 0.05, clink: 0.045, bloop: 0.045, scatter: 0.045, clank: 0.045, lock: 0.04 }; // min seconds between repeats

  function play(name, vol, pan, n, opt) {
    try {
      if (!live() || muted) return;
      name = S[name] ? name : ALIAS[name]; const fn = S[name]; if (!fn) return;
      vol = vol === undefined || vol === null ? 1 : +vol; if (!(vol > 0.003)) return;
      const t = ctx.currentTime, lp = last[name]; if (lp !== undefined && t - lp < (GAP[name] || 0.02) && t >= lp) return; last[name] = t;
      while (voices.filter(v => !v.stolen).length >= MAXV) steal();
      const o = opt || {}, short = o.mine === false || (o.mine === undefined && vol < 0.5);
      const tr = TRIM[name]; const lv = Math.min(1.3, vol) * (tr ? Math.pow(10, tr / 20) : 1) * (0.92 + rnd() * 0.16);
      V = begin(name, lv, name === 'global' ? 0 : pan, short);
      const v = V; fn(n, o); V = null;
      if (v.n) { voices.push(v); if (voices.length > maxSeen) maxSeen = voices.length; } else { try { v.g.disconnect(); if (v.p) v.p.disconnect(); } catch (e) { } }
    } catch (e) { V = null; }
  }

  /* ---------- the vacuum: one continuous voice steered by live parameters ---------- */
  function mkVac() {
    const loop = b => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.start(0, rnd()); return s; };
    const bq = (type, f, q) => { const x = ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
    const gn = v => { const x = ctx.createGain(); x.gain.value = v; return x; };
    const osc = (type, f) => { const x = ctx.createOscillator(); x.type = type; x.frequency.value = f; x.start(); return x; };
    const z = { nz: loop(bufP), nz2: loop(bufW), ck: loop(bufC) };
    z.bp = bq('bandpass', 340, 1.1); z.gA = gn(1);                       // the whoosh itself
    z.hs = bq('bandpass', 2400, 1.4); z.gH = gn(0.1);                    // airy hiss above it
    z.wh = bq('bandpass', 700, 14); z.gW = gn(0);                        // thin whistle when it has a firm hold
    z.m1 = osc('sawtooth', 62); z.m2 = osc('sawtooth', 62.9); z.mlp = bq('lowpass', 420, 0.7); z.gM = gn(0.05); // motor strain
    z.cbp = bq('bandpass', 2100, 0.9); z.gC = gn(0);                     // crackle of a tug of war
    z.trem = gn(1); z.out = gn(0); z.pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    z.l1 = osc('sine', 9); z.d1 = gn(0); z.f1 = gn(0);                    // tremble
    z.l2 = osc('triangle', 24); z.d2 = gn(0);                             // judder when contested
    z.nz.connect(z.bp); z.bp.connect(z.gA); z.gA.connect(z.trem);
    z.nz2.connect(z.hs); z.hs.connect(z.gH); z.gH.connect(z.trem);
    z.nz2.connect(z.wh); z.wh.connect(z.gW); z.gW.connect(z.trem);
    z.m1.connect(z.mlp); z.m2.connect(z.mlp); z.mlp.connect(z.gM); z.gM.connect(z.trem);
    z.ck.connect(z.cbp); z.cbp.connect(z.gC); z.gC.connect(z.trem);
    z.l1.connect(z.d1); z.d1.connect(z.trem.gain); z.l1.connect(z.f1); z.f1.connect(z.bp.frequency);
    z.l2.connect(z.d2); z.d2.connect(z.trem.gain);
    z.trem.connect(z.out); if (z.pan) { z.out.connect(z.pan); z.tail = z.pan; } else z.tail = z.out;
    z.on = false; z.idle = 0; z.te = 0; z.co = 0; z.lk = 0; z.am = 0;
    return z;
  }
  function vacuum(p) {
    try {
      if (!ctx) return; if (!vac) vac = mkVac();
      const z = vac, t = ctx.currentTime, set = (prm, v, tc) => prm.setTargetAtTime(v, t, tc);
      const am = muted || !live() ? 0 : cl(+p.amount || 0, 0, 1);
      const te = z.te = p.tension === undefined ? z.te : cl(+p.tension || 0, 0, 1);
      const co = z.co = p.contested === undefined ? z.co : cl(+p.contested || 0, 0, 1);
      const lk = z.lk = p.locked === undefined ? z.lk : (p.locked ? 1 : 0);
      if (am > 0 && !z.on) { z.tail.connect(bus); z.on = true; }
      if (z.on && am === 0 && z.am === 0) { if (t - z.idle > 0.8) { z.tail.disconnect(); z.on = false; } } else z.idle = t;   // park the whole graph when quiet
      z.am = am; if (!z.on) return;
      const e = Math.pow(te, 1.5), f = (330 + 2250 * e) * (1 + 0.16 * co);
      set(z.out.gain, Math.pow(am, 0.6) * (0.42 + 0.42 * te + 0.12 * co), am > 0 ? 0.05 : 0.07);
      set(z.bp.frequency, f, 0.06); set(z.bp.Q, 1.1 + 3.2 * e + 0.8 * lk, 0.08);
      set(z.hs.frequency, 2200 + 3800 * e, 0.07); set(z.gH.gain, 0.08 + 0.22 * te, 0.07);
      set(z.wh.frequency, f * 1.52, 0.06); set(z.gW.gain, lk * (0.35 + 1.1 * te), 0.09);
      const mf = (60 + 78 * e) * (1 - 0.2 * co);                             // motor climbs with strain, bogs down in a fight
      set(z.m1.frequency, mf, 0.09); set(z.m2.frequency, mf * 1.013 + 0.6, 0.09);
      set(z.mlp.frequency, 380 + 700 * te + 500 * co, 0.09); set(z.gM.gain, 0.045 + 0.06 * te + 0.1 * co, 0.09);
      set(z.cbp.frequency, 1700 + 1400 * te, 0.08); set(z.gC.gain, co * (0.9 + 0.7 * te), 0.06);
      set(z.l1.frequency, 8 + 9 * te + 4 * co, 0.1); set(z.d1.gain, 0.04 + 0.3 * e + 0.08 * co, 0.1); set(z.f1.gain, f * (0.02 + 0.07 * te), 0.1);
      set(z.l2.frequency, 22 + 9 * te, 0.1); set(z.d2.gain, 0.3 * co, 0.07);
      if (z.pan && p.pan !== undefined) set(z.pan.pan, cl(+p.pan || 0, -1, 1) * 0.6, 0.08);
    } catch (e) { }
  }
  function vacuumOthers(amount, tension) {
    try {
      if (!ctx) return; const t = ctx.currentTime;
      if (!oth) {
        const s = ctx.createBufferSource(); s.buffer = bufP; s.loop = true; s.start(0, 1);
        const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 0.8;
        const g = ctx.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); oth = { f, g, on: false, idle: 0, am: 0 };
      }
      const am = muted || !live() ? 0 : cl(+amount || 0, 0, 1), te = cl(+tension || 0, 0, 1);
      if (am > 0 && !oth.on) { oth.g.connect(bus); oth.on = true; }
      if (oth.on && am === 0 && oth.am === 0) { if (t - oth.idle > 0.8) { oth.g.disconnect(); oth.on = false; } } else oth.idle = t;
      oth.am = am; if (!oth.on) return;
      oth.g.gain.setTargetAtTime(am * 0.16, t, 0.1); oth.f.frequency.setTargetAtTime(420 + 900 * te, t, 0.12);
    } catch (e) { }
  }

  /* ---------- the plunger: a creak that follows the pull, with ratchet teeth ---------- */
  function plunger(pull) {
    try {
      if (!ctx) return; const t = ctx.currentTime; pull = cl(+pull || 0, 0, 1);
      if (!plg) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 20; o.start();
        const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.Q.value = 9; f1.frequency.value = 600;
        const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.Q.value = 7; f2.frequency.value = 1000;
        const g = ctx.createGain(); g.gain.value = 0; o.connect(f1); o.connect(f2); f1.connect(g); f2.connect(g);
        plg = { o, f1, f2, g, on: false, pull: 0, t: t, tooth: 0, idle: t, sp: 0 };
      }
      const z = plg, dt = Math.max(0.004, t - z.t), sp = Math.min(6, Math.abs(pull - z.pull) / dt);
      z.sp += (sp - z.sp) * 0.5;
      const lv = muted || !live() ? 0 : cl(z.sp * 0.55, 0, 1) * (pull > z.pull ? 1 : 0.45);
      if (lv > 0 && !z.on) { z.g.connect(bus); z.on = true; }
      if (lv > 0.001) z.idle = t; else if (z.on && t - z.idle > 1) { z.g.disconnect(); z.on = false; }
      if (z.on) {
        z.o.frequency.setTargetAtTime(17 + 62 * pull * pull, t, 0.04);                    // stick-slip rate: tightens as it winds
        z.f1.frequency.setTargetAtTime(520 + 1500 * pull, t, 0.04); z.f2.frequency.setTargetAtTime(910 + 2500 * pull, t, 0.04);
        z.g.gain.cancelScheduledValues(t); z.g.gain.setTargetAtTime(lv * (0.9 + 0.9 * pull), t, 0.025); z.g.gain.setTargetAtTime(0, t + 0.07, 0.06); // dies away if the calls stop
      }
      const tooth = Math.floor(pull * 13 + 0.0001);
      if (tooth !== z.tooth && live() && !muted && pull > 0) {
        const up = tooth > z.tooth, k = Math.min(2, Math.abs(tooth - z.tooth));
        for (let i = 0; i < k; i++) play(up ? '_tooth' : '_toothBack', 0.75, 0, pull, { when: i * 0.014, mine: true });
      }
      z.tooth = tooth; z.pull = pull; z.t = t;
    } catch (e) { }
  }
  S._tooth = (n, o) => { const p = n || 0, w = o.when || 0; N('bandpass', 1300 + 2100 * p, 0, 5, 0.014, 0.5, w, 0.0008); T('triangle', 420 + 760 * p, 380 + 600 * p, 0.022, 0.3, w, 0.001); T('sine', 150 + 60 * p, 110, 0.03, 0.2, w, 0.002); };
  S._toothBack = (n, o) => { const p = n || 0, w = o.when || 0; N('bandpass', 900 + 1200 * p, 0, 4, 0.012, 0.25, w, 0.001); T('triangle', 300 + 400 * p, 0, 0.018, 0.14, w, 0.001); };
  GAP._tooth = GAP._toothBack = 0;

  /* ---------- sim events -> sounds ---------- */
  function event(e, me, panOf) {
    try {
      if (!e || !live() || muted) return;
      const pn = id => (panOf && id >= 0 && id !== me ? cl(+panOf(id) || 0, -1, 1) : 0);
      const who = e.player !== undefined ? e.player : e.target !== undefined ? e.target : e.from;
      const mine = who === me, lv = mine ? 1 : OTHER, p = pn(who);
      switch (e.type) {
        case 'pop': play('pop', lv, p, 0, { contested: e.contested, chain: e.chain, snap: e.snap }); break;
        case 'deal': if (mine) play('cardDraw', 0.8); break;
        case 'lost': if (mine) play('lost', 0.8); break;
        case 'lock': if (mine) play('lock', 0.8); break;
        case 'full': if (mine) play('full', 1); break;
        case 'retract': play('retract', mine ? 0.9 : 0.12, p); break;
        case 'deposit': play(e.ammo ? 'ammoIn' : 'note', lv, p, e.count, { kind: e.kind }); break;
        case 'land': play('land', 0.16, 0); break;
        case 'dry': if (mine) play('dry', 0.8); break;
        case 'fire': {
          const m = e.from === me; play(e.card ? 'cardToss' : e.kind === 'heavy' ? 'heavyThump' : 'thump', m ? 1 : OTHER, pn(e.from), e.card ? 0.6 : e.pull);
          if (e.to === me && !m && e.kind !== 'split') play('incoming', 0.7, pn(e.from), e.card || e.kind === 'heavy' ? 2 : 1);
          break;
        }
        case 'split': { const hitsMe = e.targets && e.targets.indexOf(me) >= 0; play('splitCrack', e.from === me || hitsMe ? 0.9 : 0.3, pn(e.from)); if (hitsMe) play('incoming', 0.7, 0, 1); break; }
        case 'hit': {
          const m = e.target === me, l = m ? 1 : e.from === me ? 0.55 : OTHER, q = pn(e.target);
          if (e.dud) play('dud', l, q);
          else if (e.card) play(e.card === 'abduct' ? 'hitAbduct' : e.card === 'backfire' ? 'hitBackfire' : (e.impact || 'hitKnock'), l, q, e.n, { mine: m });
          else play(e.piece ? 'hitSplit' : e.kind === 'heavy' ? 'hitHeavy' : e.kind === 'recolor' ? 'hitSwap' : (e.impact || 'hitKnock'), l, q, e.n, { from: e.color, to: e.toColor, mine: m });
          break;
        }
        case 'block': play('block', mine ? 1 : e.from === me ? 0.55 : OTHER, p, 0, { mine }); break;
        case 'mirror': play('mirror', mine ? 1 : e.from === me ? 0.7 : OTHER, p, 0, { mine: mine || e.from === me }); break;
        case 'mirrorReady': if (mine) play('mirrorReady', 0.9); break;
        case 'mirrorEnd': if (mine) play('mirrorEnd', 0.7); break;
        case 'arm': play(FORM[e.kind] || e.sound || 'clink', e.player === me ? 0.7 : e.player >= 0 ? 0.2 : 0.45, e.pan || 0); break;
        case 'disarm': play('fizzle', 0.25, e.pan || 0); break;
        case 'load': play('cardLoad', mine ? 0.9 : 0.2, p); break;
        case 'unload': if (mine) play('cardCancel', 0.8); break;
        case 'draw': if (mine) play(e.bad ? 'cardBad' : 'cardDraw', 0.9); else if (e.bad) play('cardBad', OTHER, p); break;
        case 'drawReady': if (mine) play('cardReady', 0.8); break;
        case 'card': if (e.global) play('global', 1, 0); else play('cardPlay', mine ? 0.8 : 0.3, p); break;
        case 'surge': play('surge', mine ? 0.9 : 0.5, p, 0, { mine: true }); break;
        case 'shuffle': play('shuffle', mine || e.global ? 0.9 : 0.35, e.global ? 0 : p, 0, { mine: mine || !!e.global }); break;
        case 'wipeout': play('wipeout', mine || e.global ? 1 : 0.4, e.global ? 0 : p, 0, { mine: mine || !!e.global }); break;
        case 'supercharge': play('superOn', mine || e.global ? 0.9 : 0.3, e.global ? 0 : p, 0, { mine: mine || !!e.global }); break;
        case 'superEnd': if (mine) play('superOff', 0.8); break;
        case 'quake': play('quake', 0.8, 0); break;
        case 'cash': play('mirrorReady', mine ? 1 : 0.35, p); if (mine) play('hitBackfire', 0.5, 0, 4); break;
        case 'win': play(mine || me < 0 ? 'win' : 'lose', 1, 0); break;   // watchers hear the fanfare
      }
    } catch (x) { }
  }

  return {
    unlock,
    get muted() { return muted; },
    get volume() { return volume; },
    get ready() { return !!live(); },
    get names() { return Object.keys(S).filter(k => k[0] !== '_'); },
    setMute(m) { muted = !!m; try { if (master) master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.02); if (muted) { if (vac) vacuum({ amount: 0 }); if (oth) vacuumOthers(0, 0); } } catch (e) { } },
    setVolume(v) { volume = cl(+v || 0, 0, 1); try { if (master && !muted) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.03); } catch (e) { } },
    play,
    sfx(name, o) { o = o || {}; play(name, o.vol !== undefined ? o.vol : o.mine === false ? OTHER : 1, o.pan, o.n, o); },
    event,
    vacuum,
    /* amount 0..1 = how hard we are pulling, give 0..1 = how close the ball is to popping (pitch rises) */
    whoosh(amount, give) { vacuum({ amount, tension: give }); },
    vacuumOthers,
    plunger,
    suspend, resume,
    has(name) { return !!(S[name] || ALIAS[name]) && name[0] !== '_'; },
    stats() { return { voices: voices.length, maxVoices: maxSeen, stolen, state: ctx ? ctx.state : 'none', vacuum: !!(vac && vac.on), plunger: !!(plg && plg.on) }; },
    _attach(ac) { build(ac, true); },   // tests: render through an OfflineAudioContext
    _trim: TRIM,
  };
})();
