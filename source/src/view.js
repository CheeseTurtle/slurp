/* ============================================================
   7. VIEW — draws a viewFor() snapshot with PixiJS. Reads the sim, never writes it.
   viewer = a player index (that player sits at the bottom) or -1 for a spectator (whole table, evenly framed).
   Sprites are pooled and re-placed every frame ("immediate mode"), lines go through a few Graphics layers.
   ============================================================ */
const VIEW = (() => {
  let app = null, T = null, L = null, V = null, ui = null;
  const lay = {}, texts = {}, INKN = 0x2c2637, FONT = 'ui-rounded, "SF Pro Rounded", "Nunito", "Segoe UI", system-ui, sans-serif';
  const st = { me: -1, hand: 'R', aimZ: 0, poolZ: 0, time: 0, vp: [], wisps: [], parts: [], floats: [], hits: [], banners: [], minis: [], held: [], release: [], amp: null, border: null, fx: {},
    bv: [], win: null, prevState: [], prevCol: [], fromTube: {}, reduced: false, haptics: true, othersQuiet: false, hint: '', cannonLabelT: 0, lastLoadedKey: '', seenShots: {}, watching: false, fps: 60 };
  const COLN = ['red', 'blue', 'yellow'];
  const colName = c => BALL_COLS[c] ? BALL_COLS[c].name : '';
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  function powerText(kind, color, to, which) {
    const pw = POWERS[kind]; if (!pw) return '';
    return cap((pw[which] || '').replace(/\{c\}/g, colName(color)).replace(/\{to\}/g, colName(to)));
  }

  function init(canvas) {
    app = new PIXI.Application({ view: canvas, resizeTo: window, antialias: true, backgroundColor: 0xeee0c4,
      resolution: Math.min(window.devicePixelRatio || 1, 2), autoDensity: true, powerPreference: 'high-performance' });
    for (const k in CARDS) if (!CARD_ICONS[CARDS[k].icon]) CARD_ICONS[CARDS[k].icon] = CARD_ICONS.deck;   // art not delivered yet: fall back
    T = bakeAll(PIXI);
    for (const name of ['s0', 'cad', 's1', 'g1', 'rope', 's2', 'g2', 's3', 'g3', 'top', 'tx']) {
      const c = name[0] === 'g' ? new PIXI.Graphics() : new PIXI.Container();
      c.pool = []; c.n = 0; lay[name] = c; app.stage.addChild(c);
    }
    try { st.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { }
    return app;
  }
  function spr(layer, tex, x, y, sx, sy, rot, alpha, tint) {
    let s = layer.pool[layer.n];
    if (!s) { s = new PIXI.Sprite(tex); layer.addChild(s); layer.pool.push(s); }
    layer.n++; if (s.texture !== tex) s.texture = tex;
    s.anchor.set(tex.ax === undefined ? 0.5 : tex.ax, tex.ay === undefined ? 0.5 : tex.ay);
    s.visible = true; s.position.set(x, y); s.scale.set(sx, sy === undefined ? sx : sy);
    s.rotation = rot || 0; s.alpha = alpha === undefined ? 1 : alpha; s.tint = tint === undefined ? 0xffffff : tint;
    return s;
  }
  function txt(key, str, x, y, size, o) {
    o = o || {}; let t = texts[key];
    const fill = o.color === undefined ? INKN : o.color, weight = o.bold === false ? '600' : '800';
    if (!t) {
      t = texts[key] = new PIXI.Text(str, { fontFamily: FONT, fontSize: 32, fill, fontWeight: weight, stroke: 0xfffaf0, strokeThickness: o.stroke ? 9 : 0, lineJoin: 'round' });
      t.resolution = 2; lay.tx.addChild(t);
    }
    if (t.text !== str) t.text = str;
    if (t.style.fontWeight !== weight) t.style.fontWeight = weight;
    if (t.style.fill !== fill) t.style.fill = fill;
    t.used = true; t.visible = true; t.anchor.set(o.ax === undefined ? 0.5 : o.ax, o.ay === undefined ? 0.5 : o.ay);
    t.scale.set(size / 32); t.position.set(x, y); t.alpha = o.alpha === undefined ? 1 : o.alpha; t.rotation = o.rot || 0;
    return t;
  }
  function beginFrame() { for (const k in lay) { const l = lay[k]; if (l.clear) l.clear(); else l.n = 0; } for (const k in texts) texts[k].used = false; for (const r of ropes) if (r) r.visible = false; for (const c of caddies) c.visible = false; if (stripSpr) stripSpr.visible = false; }
  /* pooled special objects: ribbed hoses (ropes), nine-slice caddies, the global edge strip */
  const ropes = [], caddies = []; let stripSpr = null, cadN = 0;
  function hose(i, pts, width, tint) {
    if (!T.hose || !PIXI.SimpleRope) return false;
    let r = ropes[i];
    if (!r) { const P = []; for (let k = 0; k < pts.length / 2; k++) P.push(new PIXI.Point(0, 0)); r = ropes[i] = new PIXI.SimpleRope(T.hoseTint || T.hose, P, 1); r.pts = P; lay.rope.addChild(r); }
    for (let k = 0; k < r.pts.length; k++) r.pts[k].set(pts[k * 2], pts[k * 2 + 1]);
    r.geometry.textureScale = width / 16; r.tint = tint; r.visible = true; return true;
  }
  function caddy(x, y, w, h, s, tint) { // rounded corners stay round at any size
    if (!PIXI.NineSlicePlane) { spr(lay.s0, T.caddy, x, y, w / 118, h / 118, 0, 1, tint); return; }
    let c = caddies[cadN]; if (!c) { c = caddies[cadN] = new PIXI.NineSlicePlane(T.caddy, 30, 30, 34, 34); lay.cad.addChild(c); }
    cadN++; const k = Math.max(0.3, s * 0.85); c.scale.set(k); c.width = w / k; c.height = h / k; c.position.set(x - w / 2, y - h / 2); c.tint = tint; c.visible = true;
  }
  function endFrame() {
    for (const k in lay) { const l = lay[k]; if (!l.clear) for (let i = l.n; i < l.pool.length; i++) l.pool[i].visible = false; }
    for (const k in texts) if (!texts[k].used) texts[k].visible = false;
  }

  function reset(view, me) {
    st.me = me; st.vp = []; st.wisps.length = 0; st.parts.length = 0; st.floats.length = 0; st.hits.length = 0; st.banners.length = 0; st.minis.length = 0; st.held = []; st.release = []; st.amp = null; if (app) { app.stage.position.set(0, 0); app.stage.scale.set(1); } st.border = null; st.fx = {};
    st.aimZ = 0; st.poolZ = 0; st.win = null; st.prevState = []; st.prevCol = []; st.fromTube = {}; st.seenShots = {}; st.cannonLabelT = 0; st.lastLoadedKey = '';
    for (let i = 0; i < view.n; i++) st.vp.push({ inten: [0, 0, 0].map(() => CONFIG.tubeIntensity[0]), kick: [null, null, null], akick: null, recoil: 0, flinch: 0, gulp: 0,
      jolt: null, cang: null, nx: 0, ny: 0, ndx: 0, ndy: -1, wash: null, soot: 0, tip: null, near: 0 });
  }

  /* ---------------- layout ---------------- */
  function insets() {
    const e = document.getElementById('safe'); if (!e) return { t: 0, r: 0, b: 0, l: 0 };
    const c = getComputedStyle(e); return { t: parseFloat(c.paddingTop) || 0, r: parseFloat(c.paddingRight) || 0, b: parseFloat(c.paddingBottom) || 0, l: parseFloat(c.paddingLeft) || 0 };
  }
  function layout() {
    const W = app.screen.width, H = app.screen.height, ins = insets(), n = V.n, me = st.me;
    const k = lerp(0.5, 1, (n - 2) / Math.max(1, CONFIG.maxPlayers - 2)), az = st.aimZ, pz = st.poolZ, portrait = H >= W;
    const o = L = { W, H, ins, n, me, portrait, P: [], hs: st.hand === 'R' ? 1 : -1 };
    if (me < 0) { // spectator: whole table, nobody emphasised
      const so = clamp(Math.min(W, H) / (portrait ? 760 : 900) * (n > 5 ? 0.9 : 1.05), 0.34, 0.8);
      o.cx = W / 2; o.cy = H / 2 + 6;
      const rx = W / 2 - ins.l - ins.r - 62 * so, ry = H / 2 - Math.max(ins.t, ins.b) - 118 * so;
      o.R = clamp(Math.min(rx - 80 * so, ry - 120 * so), 40, 220); o.theta = Math.PI / 2;
      for (let i = 0; i < n; i++) { const a = seatAngle(V, i) + Math.PI / 2; o.P.push({ x: o.cx + rx * Math.cos(a), y: o.cy + ry * Math.sin(a), s: so, me: false }); }
      o.u = so;
    } else {
      const u = o.u = clamp(Math.min(W / 390, H / (portrait ? 780 : 400)), 0.7, 1.45);
      const sideW = 110 * u, sMe0 = u * (portrait ? 1 : 0.76);
      const poolMul = 1 + CONFIG.zoomPool * k * pz - CONFIG.zoomAim * k * az;
      const oppMul = 1 + 0.75 * CONFIG.zoomAim * k * az - 0.5 * CONFIG.zoomPool * k * pz;
      const meMul = 1 - 0.5 * CONFIG.zoomAim * k * az;   // my tubes keep their size while I vacuum: that is when I need them
      const sMe = sMe0 * meMul;
      /* A phone on its side is too short to stack opponents, pool and my rack. There the opponents sit in one row along
         the top, the pool takes the main-thumb side at full height, and my rack stands beside it. */
      const land = o.land = !portrait && H < 560;
      let ax = portrait ? (o.hs > 0 ? ins.l + sideW + (W - ins.l - ins.r - sideW) / 2 - 10 * u : W - ins.r - sideW - (W - ins.l - ins.r - sideW) / 2 + 10 * u) : W / 2 + 14 * u * o.hs;
      const ay = H - ins.b - (portrait ? 46 : land ? 30 : 38) * u;
      const top0 = ay - 150 * sMe0;
      o.cx = W / 2;
      let cy0 = ins.t + (top0 - ins.t) * (portrait ? 0.635 : 0.66), R0 = portrait ? Math.min(W * 0.35, (top0 - ins.t) * 0.25) : Math.min(W * 0.2, (top0 - ins.t) * 0.33);
      // opponents on the front half-ellipse
      let ecy = cy0 + R0 * (portrait ? 0.35 : 0.75); const rx = (W - ins.l - ins.r) / 2 - (portrait ? 36 : land ? 126 : 150) * u;
      let so0 = (portrait ? (CONFIG.bigOpp && n <= 3 ? 0.92 : 0.66) : land ? 0.5 : 0.46) * u, ry = 0;   // bigOpp: at a small table the opponents can be nearly my size
      const cx2 = phi => land && n > 2 ? clamp((1 - 2 * phi / Math.PI) * n / (n - 2), -1, 1) : Math.cos(phi);   // a phone on its side spaces the row evenly
      for (let it = 0; it < 3; it++) { // biggest opponent size at which neighbours on the arc do not overlap
        ry = land ? 8 * u : ecy - ins.t - 124 * so0 - 4; let fit = 9;
        for (let q = 1; q < n - 1; q++) { const p1 = Math.PI * (1 - q / n), p2 = Math.PI * (1 - (q + 1) / n); fit = Math.min(fit, Math.max(Math.abs(rx * (cx2(p1) - cx2(p2))) / 122, Math.abs(ry * (Math.sin(p1) - Math.sin(p2))) / 214)); }
        so0 = clamp(Math.min(so0, fit), 0.26, 0.8);
      }
      if (land) { // the row's height is now known: the pool gets everything below it
        ecy = ins.t + 124 * so0 + 4 + ry; const rowB = ins.t + 230 * so0 + ry + 12 * u;
        R0 = Math.min((H - ins.b - 6 - rowB) / 2, 150 * u); cy0 = rowB + R0;
        o.cx = o.hs > 0 ? W - ins.r - 16 * u - R0 : ins.l + 16 * u + R0; ax = o.cx - o.hs * (R0 + 12 * u + 129 * sMe0);
      }
      o.R = R0 * poolMul; o.cy = land ? cy0 : cy0 + R0 * 0.14 * pz * k - R0 * 0.08 * az * k;
      o.R = Math.max(R0 * 0.55, Math.min(o.R, land ? R0 * 1.04 : (ay - 150 * sMe - 4) - o.cy + R0 * 0.1, W / 2 - 6));
      o.theta = Math.PI / 2 - seatAngle(V, me);
      ry *= 1 - 0.04 * az;
      if (!portrait && !land) { const need = ins.t + 212 * so0 + 2; if (cy0 - R0 < need) { const r1 = Math.max(cy0 - need, R0 * 0.62); o.R *= r1 / R0; R0 = r1; } }   // short screens: keep the pool clear of whoever sits top-centre
      if (n >= 4 && !land) { const pl = Math.PI / n, yl = ecy - ry * Math.sin(pl) + 106 * so0; if (yl > cy0 - R0 * 0.7) { const lim = rx * Math.cos(pl) - 64 * so0 - 8, r1 = Math.min(R0, Math.max(lim, R0 * 0.72)); o.R *= r1 / R0; R0 = r1; } }
      let so = so0 * oppMul, ecyA = ecy, ryA = ry, rxA = rx * (1 - 0.05 * az * k);
      if (az > 0.001 && n > 2) { // aiming: the arc opens downward into the room the shrinking pool frees, and nobody grows past the size where neighbours would touch
        const drop = land ? 0 : (portrait ? 0.9 : 0.35) * R0 * az * k; ecyA = ecy + drop; ryA = ry + drop; rxA = rx;
        let fit = 9; for (let q = 1; q < n - 1; q++) { const p1 = Math.PI * (1 - q / n), p2 = Math.PI * (1 - (q + 1) / n); fit = Math.min(fit, Math.max(Math.abs(rxA * (cx2(p1) - cx2(p2))) / 126, Math.abs(ryA * (Math.sin(p1) - Math.sin(p2))) / 218)); }
        so = Math.max(so0, Math.min(so, fit));
      }
      o.ecx = land ? W / 2 - 20 * u : o.cx; o.ecy = ecyA; o.rx = rxA; o.ry = ryA;
      for (let i = 0; i < n; i++) {
        if (i === me) { o.P.push({ x: ax, y: ay, s: sMe, me: true }); continue; }
        const phi = frontAngle(n, me, i);
        o.P.push({ x: o.ecx + o.rx * cx2(phi), y: o.ecy - o.ry * Math.sin(phi) + (so - so0) * 96, s: so * (ui && ui.pulling && ui.aim === i ? 1.06 : 1), me: false, phi });
      }
      o.body = { x: ax, y: ay - 72 * sMe }; o.shieldR = 126 * sMe;
      // side-thumb controls
      const bx = o.hs > 0 ? ins.l : W - ins.r, d = o.hs;
      o.keys = !!(ui && !ui.touch);   // mouse and keyboard: Space and Shift do the work, so the two big thumb buttons shrink to keycaps
      o.suck = o.keys ? { x: bx + d * 40 * u, y: H - ins.b - 40 * u, r: 28 * u } : { x: bx + d * 60 * u, y: H - ins.b - 62 * u, r: 47 * u };
      o.shield = o.keys ? { x: bx + d * 40 * u, y: H - ins.b - 108 * u, r: 26 * u } : { x: bx + d * 48 * u, y: H - ins.b - 164 * u, r: 37 * u };
      if (CONFIG.oneFinger) { o.shield = o.keys ? o.suck : { x: bx + d * 58 * u, y: H - ins.b - 66 * u, r: 47 * u }; o.suck = { x: -999, y: -999, r: 0 }; }   // no SUCK button: SHIELD gets the big corner
      o.fan = [];
    }
    o.sc = o.R / V.poolR;
    for (let i = 0; i < n; i++) {
      const p = o.P[i], vp = st.vp[i]; let dx = o.cx - p.x, dy = o.cy - p.y; const m = Math.hypot(dx, dy) || 1; p.dx = dx / m; p.dy = dy / m;
      if (vp && vp.jolt) { const j = vp.jolt, e = Math.exp(-4 * j.t / CONFIG.joltTime) * Math.sin(j.t / CONFIG.joltTime * Math.PI * j.f) * j.amp * (p.me ? 1 : 0.5) * (st.reduced ? 0.3 : 1); p.x += j.dx * e; p.y += j.dy * e; }
    }
    return o;
  }
  function w2s(x, y) { const c = Math.cos(L.theta), s = Math.sin(L.theta); return { x: L.cx + L.sc * (x * c - y * s), y: L.cy + L.sc * (x * s + y * c) }; }
  function s2w(x, y) { const c = Math.cos(L.theta), s = Math.sin(L.theta), dx = (x - L.cx) / L.sc, dy = (y - L.cy) / L.sc; return { x: dx * c + dy * s, y: -dx * s + dy * c }; }
  const TUBE_X_ME = [-78, -45, -12], TUBE_X_OP = [-33, 0, 33];
  function tubeBottom(i, c) { const p = L.P[i]; return p.me ? { x: p.x + TUBE_X_ME[c] * p.s * L.hs, y: p.y } : { x: p.x + TUBE_X_OP[c] * p.s, y: p.y + 80 * p.s }; }
  function slot(i, c, k) { const b = tubeBottom(i, c), s = L.P[i].s, st2 = 110 / CONFIG.tubeCap; return { x: b.x, y: b.y - (2 + st2 / 2 + st2 * k) * s, r: Math.min(11.5, st2 * 0.455) * s }; }   // the tube is the same height whatever it holds: fewer slots, bigger balls
  function ammoSlot(i, k) { // k = 0 is next to fire (nearest the cannon)
    const p = L.P[i]; return p.me ? { x: p.x + 30 * p.s * L.hs, y: p.y - (75 - 22 * k) * p.s, r: 10 * p.s } : { x: p.x + 47 * p.s, y: p.y - (84 - 11 * k) * p.s, r: 4.6 * p.s };
  }
  function cannonAt(i) { const p = L.P[i]; return p.me ? { x: p.x + 30 * p.s * L.hs, y: p.y - 112 * p.s, s: p.s } : { x: p.x + 20 * p.s, y: p.y - 70 * p.s, s: p.s * 0.62 }; }
  function dockAt(i) { const p = L.P[i]; return p.me ? { x: p.x + 92 * p.s * L.hs, y: p.y - 30 * p.s } : { x: p.x + (clamp(p.dx * 140, -64, 64) + (Math.abs(p.dy) > 0.7 ? 26 : 0)) * p.s, y: p.y + clamp(p.dy * 240, -118, 112 + (CONFIG.tubesToWin > 1 ? 26 : 0)) * p.s }; }
  function bodyAt(i) { const p = L.P[i]; return p.me ? L.body : { x: p.x, y: p.y }; }
  /* shield angles: phi (sim, 0..PI) <-> psi (screen direction from my body to where that opponent sits) */
  function psiOf(phi) { return phi; }   // my front arc is drawn 1:1, so 30% of the arc looks like 30%
  function phiOfPsi(psi) { return clamp(psi, 0, Math.PI); }
  function nozzleView(i) { // sim nozzle -> screen. Blends from the on-screen dock to the pool as it leaves the (sim) dock.
    const p = V.players[i], d = dockPos(V, i), dk = dockAt(i);
    const w = clamp(Math.hypot(p.noz.x - d.x, p.noz.y - d.y) / 26, 0, 1), e = w * w * (3 - 2 * w), q = w2s(p.noz.x, p.noz.y);
    return { x: lerp(dk.x, q.x, e), y: lerp(dk.y, q.y, e), out: e };
  }
  function hosePoint(i, u, out) { // u: 0 = dock, 1 = nozzle tail
    const vp = st.vp[i], dk = dockAt(i), tx = vp.nx - vp.ndx * vp.nl, ty = vp.ny - vp.ndy * vp.nl;
    const mx = (dk.x + tx) / 2, my = (dk.y + ty) / 2, len = Math.hypot(tx - dk.x, ty - dk.y);
    const cxp = mx + (ty - dk.y) / (len || 1) * len * 0.16 * (L.P[i].me ? L.hs : 1), cyp = my + len * 0.1 + Math.sin(st.time * 5 + i) * 2;
    const a = 1 - u; out.x = a * a * dk.x + 2 * a * u * cxp + u * u * tx; out.y = a * a * dk.y + 2 * a * u * cyp + u * u * ty; return out;
  }
  function shotPos(sh, out) {
    let a = cannonAt(sh.from); if (sh.piece && sh.o1 >= 0) { const p1 = cannonAt(sh.o1), p2 = bodyAt(sh.o2); a = { x: lerp(p1.x, p2.x, sh.oU), y: lerp(p1.y, p2.y, sh.oU) }; } else if (sh.refl) a = bodyAt(sh.from);
    const b = bodyAt(sh.to), t = clamp(sh.t, 0, 1), e = t;
    out.x = lerp(a.x, b.x, e); out.y = lerp(a.y, b.y, e) - Math.sin(t * Math.PI) * 26 * L.u; out.k = 1 + Math.sin(t * Math.PI) * 0.4 + (sh.to === st.me ? t * 0.5 : 0);
    const Tp = V.players[sh.to];
    if (Tp && Tp.shield && (Tp.mirror > 0 || Math.abs(frontAngle(V.n, sh.to, sh.from) - Tp.shieldAim) <= CONFIG.shieldArc * Math.PI / 2)) { // it meets the shield; it does not fly through it
      const rr = (sh.to === st.me ? L.shieldR : 68 * L.P[sh.to].s) + 8 * L.u, dx = out.x - b.x, dy = out.y - b.y, d = Math.hypot(dx, dy) || 1; if (d < rr) { out.x = b.x + dx / d * rr; out.y = b.y + dy / d * rr; }
    }
    out.ang = Math.atan2(b.y - a.y, b.x - a.x); out.sx = a.x; out.sy = a.y; return out;
  }

  /* ---------------- effects ---------------- */
  function burst(x, y, n, col, sp, life, size) { if (st.reduced) n = Math.ceil(n / 3); for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = sp * (0.4 + Math.random() * 0.8); st.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: life * (0.6 + Math.random() * 0.6), size: size * (0.6 + Math.random() * 0.8), col, ring: false }); } }
  function chunk(tex, x, y, vx, vy, size, life, o) { if (st.parts.length > 220) return; o = o || {}; st.parts.push({ tex, x, y, vx, vy, t: 0, life, size, rot: o.rot || 0, vr: o.vr || 0, grav: o.grav || 0, grow: o.grow || 0, a: o.a || 1, col: o.col }); }
  function ring(x, y, col, size, life) { st.parts.push({ x, y, vx: 0, vy: 0, t: 0, life: life || 0.3, size, col, ring: true }); }
  function float(x, y, str, col, size) { st.floats.push({ x, y, str, col: col === undefined ? INKN : col, size: size || 13, t: 0, id: (float.n = (float.n || 0) + 1) % 24 }); }
  /* quietText: a power's description is shown the first three times it is met, after that only its name */
  function fresh(kind, id) { const m = st.met || (st.met = {}), r = m[kind] || (m[kind] = { n: 0, last: null }); if (r.last !== id) { r.last = id; r.n++; } return r.n <= 3; }
  function hitText(main, sub) { // stacked near my tubes; merges repeats
    const h = st.hits.find(h => h.main === main && h.sub === sub && h.t < 0.5); if (h) { h.n++; h.t = 0; return; }
    st.hits.push({ main, sub, t: 0, n: 1 }); if (st.hits.length > (CONFIG.quietText ? 1 : 3)) st.hits.shift();   // new feel: one message at a time
  }
  function jolt(i, amp, dx, dy, f) { const vp = st.vp[i]; if (vp) vp.jolt = { t: 0, amp, dx, dy, f: f || 2.2 }; }
  function buzz(ms) { if (st.haptics && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) { } } }
  function pan(x) { return clamp((x / L.W - 0.5) * 1.4, -1, 1); }
  let eventAudio = false;   // true while AUDIO.event() is voicing sim events, so nothing plays twice
  function sfx(name, vol, x, n, fallback) {
    if (eventAudio) return;
    const nm = (AUDIO.has ? AUDIO.has(name) : !fallback) ? name : (fallback || name); AUDIO.play(nm, vol, x === undefined ? 0 : pan(x), n);
  }
  /* a played card gets the big banner only when it is mine or hits the whole table; other people's stay a small tag on their own station */
  function banner(card, who, global) {
    if (!global && who !== st.me) { const old = st.minis.findIndex(m => m.who === who); if (old >= 0) st.minis.splice(old, 1); if (card === 'surge' && st.minis.length < 2) st.minis.push({ card, who, t: 0 }); return; }   // one tag per player
    if (global) st.banners = st.banners.filter(b => b.global);   // a global card never waits behind an ordinary one
    st.banners.push({ card, who, global, small: false, t: 0 }); if (st.banners.length > 2 && !global) st.banners.pop();
  }
  function say(str, x, y) { if (!L || st.me < 0) return; const c = cannonAt(st.me); const f = st.floats.find(f => f.str === str); if (f) { f.t = 0; return; } float(x === undefined ? c.x : x, y === undefined ? c.y - 52 * c.s : y, str, 0x6a6272, 12.5); }
  function tap(x, y) { if (L) ring(x, y, INKN, 13 * L.u, 0.22); }
  const nameOf = i => (V.players[i] ? V.players[i].name : '?');

  function handleEvents() {
    const me = st.me;
    const panOf = id => (L.P[id] ? pan(L.P[id].x) : 0);
    let popBy = null; for (const e of V.events) if (e.type === 'pop') (popBy || (popBy = {}))[e.ball] = e.player;
    const rel = st.release; st.release = [];
    for (const e of rel.length ? rel.concat(V.events) : V.events) {
      if (e.global && !e.held) { // going global: the card lands first, then everything it does goes off together with the burst
        if (e.type === 'card' || e.type === 'draw') { banner(e.card, e.player, true); try { AUDIO.play('cardPlay', 1, 0); } catch (err) { } }
        st.held.push(Object.assign({}, e, { held: true })); continue;
      }
      /* several phones in one room: each plays its own player's sounds and the big table-wide moments, not everyone's (st.othersQuiet) */
      const mineEv = me >= 0 && (e.type === 'arm' ? e.player === me : e.type === 'recolor' ? e.target === me : e.type === 'split' ? e.from === me || e.targets.indexOf(me) >= 0 : e.player === me || e.target === me || e.from === me || e.to === me);
      const hush = st.othersQuiet && !(mineEv || e.global || e.type === 'quake' || e.type === 'win');
      eventAudio = hush; if (!hush && AUDIO.event) { try { AUDIO.event(e, me, panOf); eventAudio = true; } catch (err) { eventAudio = false; } }
      const mine = e.player === me || e.target === me, vol = mine ? 1 : 0.22;
      switch (e.type) {
        case 'pop': { const vp = st.vp[e.player]; vp.gulp = 1; if (e.player === me) { const ch = Math.min(e.chain || 0, 5); ring(vp.nx, vp.ny, BALL_COLS[e.color].hex, (26 + 3 * ch + (e.snap ? 8 : 0)) * L.u, 0.22); burst(vp.nx, vp.ny, e.snap ? 10 : 6, 0xffffff, e.snap ? 130 : 90, 0.25, 4); if (e.snap) ring(vp.nx, vp.ny, 0xffffff, 16 * L.u, 0.14); st.chain = { n: e.chain || 0, t: 0 }; } else ring(vp.nx, vp.ny, BALL_COLS[e.color].hex, 15 * L.u, 0.18);
          sfx('pop', e.player === me ? 1 : 0.2, vp.nx); if (e.player === me) buzz(10); break; }
        case 'superEnd': if (e.player === me) sfx('superOff', 0.7); break;
        case 'mirrorEnd': if (e.player === me) sfx('mirrorEnd', 0.7); break;
        case 'disarm': { const q = st.bv[e.ball]; if (q) burst(q.x, q.y, 3, 0xe8eef5, 40, 0.3, 5); break; }
        case 'lost': if (e.player === me) sfx('lost', 0.8); if (e.player === me) float(st.vp[me].nx, st.vp[me].ny - 24 * L.u, popBy && popBy[e.ball] !== undefined ? nameOf(popBy[e.ball]) + ' snatched it!' : 'snatched!', 0x8a3a2a, 13); break;
        case 'deposit': { const vp = st.vp[e.player];
          if (e.ammo) { vp.akick = { t: 0, amp: CONFIG.tubeKick }; sfx('ammoIn', vol, L.P[e.player].x, e.count); }
          else { vp.kick[e.color] = { t: 0, amp: e.count === CONFIG.tubeCap - 1 ? CONFIG.tubeKickFourth : CONFIG.tubeKick }; sfx('note', e.player === me ? 1 : 0.16, L.P[e.player].x, e.count); }
          break; }
        case 'full': sfx('full', e.player === me ? 1 : 0.12, st.vp[e.player].nx); if (e.player === me) float(st.vp[me].nx, st.vp[me].ny - 30 * L.u, e.ammo ? 'Ammo tube is full' : cap(colName(e.color)) + ' tube is full', 0x6a6272, 12.5); break;
        case 'retract': sfx('retract', e.player === me ? 0.9 : 0.1, L.P[e.player].x); if (e.player === me) buzz(6); break;
        case 'lock': if (e.player === me) { sfx('lock', 1); buzz(5); } break;
        case 'dry': if (e.player === me) { sfx('dry', 1); const c = cannonAt(me); burst(c.x, c.y - 44 * c.s, 4, 0xcfc6b4, 34, 0.4, 7); float(c.x, c.y - 52 * c.s, e.why === 'empty' ? 'Nothing loaded' : e.why === 'cool' ? 'Still reloading' : 'No target', 0x6a6272, 12.5); } break;
        case 'fire': { st.vp[e.from].recoil = 1; const c = cannonAt(e.from);
          sfx(e.card ? 'cardToss' : e.kind === 'heavy' ? 'heavyThump' : 'thump', e.from === me ? 1 : 0.3, c.x); if (e.from === me || e.to === me) burst(c.x, c.y - 30 * c.s, 5, 0xfff6e0, 70, 0.25, 5);
          if (e.to === me) { sfx('incoming', 1); buzz(20); } if (e.from === me) buzz(14); break; }
        case 'split': { const a = cannonAt(e.from), b = bodyAt(e.to), x = lerp(a.x, b.x, e.u), y = lerp(a.y, b.y, e.u) - 24 * L.u;
          sfx('splitCrack', e.from === me ? 0.9 : 0.3, x); chunk('burst', x, y, 0, 0, 0.3 * L.u, 0.2, { grow: 1.3, a: 0.9 });
          if (!st.reduced) for (let k = 0; k < 3; k++) { const a2 = -Math.PI / 2 + (k - 1) * 2.1 + (Math.random() - 0.5) * 0.4; chunk('shell_prongs', x, y, Math.cos(a2) * 95 * L.u, Math.sin(a2) * 95 * L.u - 20 * L.u, 0.4 * L.u, 0.5, { rot: a2 + Math.PI / 2, vr: (k - 1) * 9 + 3, grav: 300 * L.u }); }   // the shell springs open and falls away
          if (e.targets.indexOf(me) >= 0) sfx('incoming', 0.8); break; }
        case 'hit': onHit(e); break;
        case 'block': { const b = bodyAt(e.player), a = bodyAt(e.from), d = Math.atan2(a.y - b.y, a.x - b.x), r = e.player === me ? L.shieldR : 66 * L.P[e.player].s;
          const x = b.x + Math.cos(d) * r, y = b.y + Math.sin(d) * r; burst(x, y, 8, 0xdff5ea, 130, 0.25, 4); ring(x, y, 0xffffff, 20 * L.u, 0.2);
          sfx('block', e.player === me ? 1 : e.from === me ? 0.6 : 0.2, x); jolt(e.player, 3, -Math.cos(d), -Math.sin(d), 2);
          if (e.player === me) { hitText('Blocked!', 'from ' + nameOf(e.from)); buzz(12); } else if (e.from === me) float(x, y - 14, 'blocked', 0x4a6a5a); break; }
        case 'mirror': { const b = bodyAt(e.player); ring(b.x, b.y, 0xffffff, (e.player === me ? L.shieldR : 66 * L.P[e.player].s) * 1.1, 0.35); sfx('mirror', e.player === me || e.from === me ? 1 : 0.25, b.x);
          if (e.player === me) hitText('Mirrored!', 'back at ' + nameOf(e.from)); else if (e.from === me) { hitText('Mirrored!', nameOf(e.player) + ' sent it back'); buzz(30); } break; }
        case 'mirrorReady': if (e.player === me) { sfx('mirrorReady', 1); float(L.shield.x, L.shield.y - 54 * L.u, 'MIRROR ready', 0x5a6f8a, 13); } break;
        case 'arm': { const b = V.balls[e.ball]; let x, y, v = 0.5;
          if (e.player >= 0) { x = st.vp[e.player].nx; y = st.vp[e.player].ny; v = e.player === me ? 0.8 : 0.15; } else { const q = st.bv[e.ball] || w2s(b.x, b.y); x = q.x; y = q.y; }
          sfx(POWERS[e.kind].sound, v, x); ring(x, y, POWERS[e.kind].tint, 22 * L.u, 0.3); break; }
        case 'land': sfx('land', 0.4, L.cx); break;
        case 'load': sfx('cardLoad', e.player === me ? 1 : 0.3, L.P[e.player].x); break;
        case 'unload': sfx('cardDraw', e.player === me ? 0.7 : 0.15, L.P[e.player].x); break;
        case 'card': if (!e.held) banner(e.card, e.player, e.global); sfx(e.global ? 'globalCard' : 'cardPlay', 1, L.cx, 0, 'cardPlay'); if (CARDS[e.card].sound) sfx(CARDS[e.card].sound, e.global ? 1 : 0.7, L.cx); break;
        case 'draw': if (e.bad) { if (!e.held) banner(e.card, e.player, e.global); sfx('wipeout', e.player === me || e.global ? 1 : 0.4, L.cx); if (e.player === me) { jolt(me, CONFIG.joltHeavy, 0, 1, 3); buzz([30, 40, 60]); } }
          else { sfx('cardDraw', e.player === me ? 1 : 0.15, L.P[e.player].x); if (e.player === me && e.card) float(L.shield.x + 20 * L.hs * L.u, L.shield.y - 96 * L.u, 'Drew ' + CARDS[e.card].name, INKN, 13); }
          break;
        case 'wipeout': for (const p of V.players) if (e.global || p.id === e.player) { const b = bodyAt(p.id); burst(b.x, b.y, 14, 0xb9b1c2, 110, 0.5, 9); st.vp[p.id].soot = 0.6; } break;
        case 'shuffle': for (const p of V.players) if (e.global || p.id === e.player) { for (let c = 0; c < 3; c++) st.vp[p.id].kick[c] = { t: -c * 0.05, amp: CONFIG.tubeKickFourth }; jolt(p.id, 4, 1, 0, 4); } break;
        case 'supercharge': for (const p of V.players) if (e.global || p.id === e.player) ring(st.vp[p.id].nx, st.vp[p.id].ny, POWERS[e.kind].tint, 34 * L.u, 0.4); break;
        case 'surge': ring(L.cx, L.cy, BALL_COLS[e.color].hex, L.R, 0.5); break;
        case 'backfire': { const vp = st.vp[e.target], s = L.P[e.target].s, b = tubeBottom(e.target, e.color); st.fx.backfire = e;   // the tube tips over and pours itself into the ammo tube
          vp.soot = 1.3; vp.tip = { c: e.color, t: 0, n: e.n, m: Math.min(e.n, V.players[e.target].ammo.length) };
          for (let k = 0; k < (st.reduced ? 2 : 5); k++) chunk('puff', b.x + (Math.random() - 0.5) * 20 * s, b.y - (70 + Math.random() * 50) * s, (Math.random() - 0.5) * 30 * s, -(20 + Math.random() * 30) * s, (0.5 + Math.random() * 0.4) * s, 0.7 + Math.random() * 0.3, { col: 0x5a4f58, grow: 0.8, a: 0.75 });
          break; }
        case 'abduct': { st.fx.abduct = e; const a = tubeBottom(e.target, e.color), b = e.steal ? cannonAt(e.to) : { x: L.cx, y: L.cy }; st.vp[e.target].kick[e.color] = { t: 0, amp: CONFIG.tubeKickFourth }; st.parts.push({ x: a.x, y: a.y - 50 * L.P[e.target].s, x2: b.x, y2: b.y, t: 0, life: e.steal ? 0.4 : 0.62, claw: true, scoop: !e.steal, col: 0x9a7be0, size: 0 }); break; }
        case 'recolor': { st.vp[e.target].wash = { t: 0, c: e.color }; if (e.count > 0) st.vp[e.target].kick[e.color] = { t: 0, amp: CONFIG.tubeKick }; const b = slot(e.target, e.color, Math.max(0, e.count - 1)); ring(b.x, b.y, BALL_COLS[e.color].hex, 24 * L.P[e.target].s, 0.35); break; }
        case 'cash': { // a full tube: it scores a star, then pours back into the pool
          const vq = st.vp[e.player]; vq.starT = 0; jolt(e.player, 8, 0, 1, 4); sfx('mirrorReady', e.player === me ? 1 : 0.35, L.P[e.player].x);
          if (e.player === me) { sfx('hitBackfire', 0.5); hitText('Tube filled! Star ' + e.count, e.count === CONFIG.tubesToWin - 1 ? 'one more wins it' : (CONFIG.tubesToWin - e.count) + ' more to win'); buzz([25, 30, 50]); }
          break; }
        case 'quake': sfx('quake', 0.8); for (let i = 0; i < V.n; i++) jolt(i, 6, 0, 1, 4); float(L.cx, L.cy - L.R - 12, 'Tremor!', INKN, 15); break;
        case 'win': { let wc = 0; V.players[e.player].tubes.forEach((t, c) => { if (t.length >= CONFIG.tubeCap) wc = c; }); st.win = { who: e.player, t: 0, color: wc }; st.vp[e.player].kick[wc] = { t: 0, amp: CONFIG.tubeKickFourth }; if (e.player === me) buzz([20, 40, 20, 40, 60]); break; }
        case 'drawReady': if (e.player === me) sfx('tick', 0.8); break;
        case 'deal': if (e.player === me) { sfx('cardDraw', 0.8, L.shield.x); float(L.shield.x + 30 * L.hs * L.u, L.shield.y - 100 * L.u, e.n === 1 ? 'Cards are in play' : 'New card', INKN, 13); } break;
      }
    }
    eventAudio = false;
  }
  function onHit(e) {
    const me = st.me, T2 = e.target, b = bodyAt(T2), a = bodyAt(e.from), d = Math.atan2(b.y - a.y, b.x - a.x), s = L.P[T2].s, mine = T2 === me, vol = mine ? 1 : e.from === me ? 0.55 : 0.18;
    const col = e.color >= 0 ? BALL_COLS[e.color].hex : CARDS[e.card].tint, cn = colName(e.color), from = 'from ' + nameOf(e.from);
    let main, snd, fb;
    const loud = mine || e.from === me, pn = loud ? 1 : 0.4;   // other people's hits stay small
    let sub = from;
    if (e.dud) { main = 'Dud'; snd = 'hitDud'; fb = 'thunk'; burst(b.x, b.y, loud ? 7 : 3, 0xb5ad9e, 60, 0.4, 8); jolt(T2, 2, Math.cos(d), Math.sin(d), 1.5); sub = from + (cn ? ' · you had no ' + cn : ' · nothing to take'); }
    else if (e.card === 'backfire') { const f = st.fx.backfire, c2 = f ? colName(f.color) : ''; main = 'Backfire!'; sub = from + (c2 ? ' · ' + c2 + ' tube → ammo' : ''); snd = 'hitBackfire'; fb = 'thunk'; jolt(T2, CONFIG.jolt, 0, 1, 3); }
    else if (e.card === 'abduct') { const f = st.fx.abduct, c2 = f ? colName(f.color) : ''; main = f && !f.steal ? cap(c2) + ' tube emptied' : 'Abducted! −1' + (c2 ? ' ' + c2 : ''); sub = f && !f.steal ? 'by ' + nameOf(e.from) + ' · −' + f.n + ' back to the pool' : nameOf(e.from) + ' took it'; snd = 'hitAbduct'; fb = 'ping'; jolt(T2, CONFIG.jolt, -Math.cos(d), -Math.sin(d), 2); }
    else if (e.kind === 'recolor') { main = cap(cn) + ' → ' + colName(e.toColor); snd = 'hitSwap'; fb = 'bloop'; jolt(T2, CONFIG.jolt * 0.6, Math.cos(d), Math.sin(d), 2); }
    else if (e.kind === 'heavy') { main = 'Heavy! −' + e.n + ' ' + cn; if (e.gain) sub = nameOf(e.from) + ' took ' + (e.gain > 1 ? 'them' : 'it'); snd = 'hitHeavy'; fb = 'clank'; jolt(T2, CONFIG.joltHeavy, 0, 1, 1.6); burst(b.x, b.y, Math.ceil(10 * pn), col, 150, 0.35, 5); }
    else if (e.piece) { main = 'Split! −1 ' + cn; if (e.gain) sub = nameOf(e.from) + ' took it'; snd = 'hitSplit'; fb = 'ping'; jolt(T2, CONFIG.jolt * 0.6, 1, 0, 5); burst(b.x, b.y, Math.ceil(5 * pn), col, 110, 0.25, 4); }
    else { main = 'Knock! −1 ' + cn; if (e.gain) sub = nameOf(e.from) + ' took it'; snd = 'hitKnock'; fb = 'ping'; jolt(T2, CONFIG.jolt, Math.cos(d), Math.sin(d), 2.2); burst(b.x, b.y, Math.ceil(8 * pn), col, 140, 0.3, 4); }
    if (!e.dud) { let hx = b.x, hy = b.y;
      if (!e.card && e.color >= 0) { const k = V.players[T2].tubes[e.color].length, q = slot(T2, e.color, k); hx = q.x; hy = q.y; st.vp[T2].kick[e.color] = { t: 0, amp: CONFIG.tubeKick }; st.vp[T2].gap = { c: e.color, k, n: e.kind === 'recolor' ? 1 : Math.max(1, e.n || 1), t: 0 }; }   // the slot the ball left
      if (loud) chunk('burst', hx, hy, 0, 0, (mine ? 0.42 : 0.3) * L.u, 0.2, { grow: 1.1, a: 0.85 }); ring(hx, hy, col, (mine ? 36 : loud ? 28 : 22) * Math.max(s, 0.5), 0.32); }
    st.vp[T2].flinch = 1; sfx(snd, vol, b.x, 0, fb);
    if (mine) { hitText(main, sub); buzz(e.dud ? 8 : e.kind === 'heavy' ? [40, 30, 40] : 30); }
    else if (e.from === me && e.gain) hitText('+' + e.gain + ' ' + cn, 'knocked from ' + nameOf(T2));
    else if (e.from === me) float(b.x, b.y - 122 * s, e.dud ? (cn ? 'dud: no ' + cn : 'dud') : main, e.dud ? 0x7a7468 : INKN, 13);
  }

  /* ---------------- drawing helpers ---------------- */
  function ballAt(layer, color, kind, to, x, y, r, shellT, rot, stretch, alpha, face) {
    const k = r / 18, tex = r < 7 && T['ballS' + color] ? T['ballS' + color] : T['ball' + color];   // tiny balls use the bolder, simpler drawing
    spr(layer, tex, x, y, k * (1 + (stretch || 0) * 0.34), k * (1 - (stretch || 0) * 0.17), rot || 0, alpha);
    if (kind && kind !== 'plain') {
      const pw = POWERS[kind], sk = pw.toColor ? 'swap_' + color + '_' + to : (T['shell_' + pw.shell] ? pw.shell : 'segments'), e = shellT === undefined ? 1 : shellT;
      const tex2 = e < 1 && T.shellFrame ? T.shellFrame(sk, e) : T['shell_' + sk];   // the shell assembles in a few baked stages, then settles
      const r2 = pw.split ? (face === undefined ? -0.5 : face + Math.PI / 2) : (pw.toColor ? 0 : rot || 0), pop = e < 1 ? 1 + Math.sin(e * Math.PI) * 0.12 : 1;
      if (tex2) spr(layer, tex2, x, y, k * pop, k * pop, r2, alpha);
    }
  }
  function line3(g, pts, w, mid, a) { // a solid-looking tube: dark edge, body, highlight
    const pass = (width, color, alpha, oy) => { g.lineStyle({ width, color, alpha, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND }); g.moveTo(pts[0], pts[1] + oy); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1] + oy); };
    pass(w, INKN, a, 0); pass(w * 0.68, mid, a, 0); pass(w * 0.2, 0xffffff, a * 0.55, -w * 0.17);
  }
  function arc3(g, cx, cy, r, a0, a1, w, color, alpha) {
    const seg = (width, col, al, rr2) => { g.lineStyle({ width, color: col, alpha: al, cap: PIXI.LINE_CAP.ROUND }); g.moveTo(cx + Math.cos(a0) * rr2, cy + Math.sin(a0) * rr2); g.arc(cx, cy, rr2, a0, a1); };
    seg(w + 3, INKN, alpha * 0.8, r); seg(w, color, alpha, r); seg(w * 0.28, 0xffffff, alpha * 0.8, r - w * 0.2); g.lineStyle(0);
  }
  function panel(g, x, y, w, h, alpha) { g.lineStyle({ width: 1.2, color: INKN, alpha: 0.28 * alpha }); g.beginFill(0xfffaf0, 0.74 * alpha); g.drawRoundedRect(x, y, w, h, Math.min(12, h / 2)); g.endFill(); g.lineStyle(0); }
  function springCurve(k) { if (!k || k.t < 0) return 0; const u = k.t / CONFIG.tubeKickTime; return u > 2.2 ? 0 : Math.exp(-3.2 * u) * Math.sin(u * Math.PI * 1.5) * k.amp; }

  function drawTube(i, c, s) {
    const p = V.players[i], vp = st.vp[i], b = tubeBottom(i, c), n = p.tubes[c].length, small = !L.P[i].me;
    const kk = springCurve(vp.kick[c]) * (small ? 0.5 : 1) * (s / Math.max(0.5, L.u)) * L.u, sq = 1 - (kk / (CONFIG.tubeKickFourth || 1)) * CONFIG.tubeSquash;
    const inten = vp.inten[c], C = BALL_COLS[c];
    const tint = mixInt(mixInt(0xf2ead8, C.hex, 0.14), C.deep, inten);   // pale and muted when empty, rich when nearly full; same hue throughout
    const ty = b.y - 62 * s + kk;
    let ang = 0, tx = b.x, tcy = ty + 2 * s;
    if (vp.tip && vp.tip.c === c) { // Backfire: this tube tips towards the ammo tube, pours, and rocks back
      const u = vp.tip.t / TIP_T, dir = ammoSlot(i, 0).x > b.x ? 1 : -1, e = u < 0.22 ? Math.sin(u / 0.22 * Math.PI / 2) : u < 0.62 ? 1 : Math.max(0, 1 - (u - 0.62) / 0.38); ang = dir * (small ? 0.75 : 0.95) * e * e * (3 - 2 * e) + Math.sin(u * 40) * 0.03 * e;
      tx = b.x + 60 * s * Math.sin(ang); tcy = b.y - 60 * s * Math.cos(ang);
      const mx = b.x + 118 * s * Math.sin(ang), my = b.y - 118 * s * Math.cos(ang);
      for (let k = 0; k < vp.tip.m; k++) { const uk = (vp.tip.t - 0.2 - k * 0.07) / 0.36; if (uk <= 0 || uk >= 1) continue; const d = ammoSlot(i, Math.min(CONFIG.ammoCap - 1, p.ammo.length - vp.tip.m + k)), ee = uk * uk * (3 - 2 * uk);
        ballAt(lay.s3, c, 'knock', -1, lerp(mx, d.x, ee), lerp(my, d.y, ee) - Math.sin(uk * Math.PI) * 20 * s, lerp(10 * s, d.r, ee), uk, uk * 5, 0, 1); }
    }
    spr(lay.s1, T.tubeBack, tx, tcy, s, s * sq, ang, 1, tint);
    spr(lay.s1, T['base' + c], b.x, b.y + 5 * s + kk * 0.5, s);
    for (let k = 0; k < n; k++) { const q = slot(i, c, k); ballAt(lay.s1, c, 'plain', -1, q.x, q.y + kk * (1 + 0.25 * k), q.r); }
    spr(lay.s2, T.tubeGlass, tx, tcy, s, s * sq, ang);

    if (vp.gap && vp.gap.c === c) { const a = 1 - vp.gap.t / 0.7; if (a > 0) for (let k = 0; k < vp.gap.n; k++) { const q = slot(i, c, vp.gap.k + k); lay.g2.lineStyle({ width: Math.max(1.4, 2 * s), color: 0xffffff, alpha: a }); lay.g2.drawCircle(q.x, q.y, q.r * (1 + (1 - a) * 0.4)); lay.g2.lineStyle(0); } }   // a ghost of the ball that just left
    if (vp.wash && vp.wash.c === c) { const a = 1 - vp.wash.t / 0.45; if (a > 0) spr(lay.s2, T.tubeBack, b.x, ty + 2 * s, s, s, 0, a * 0.55, C.hex); }
  }
  const TIP_T = 0.95;
  /* ammo that Backfire is still pouring across is not shown in the ammo tube until it lands */
  function ammoHidden(i, k) { const tp = st.vp[i].tip; if (!tp) return false; const j = k - (V.players[i].ammo.length - tp.m); return j >= 0 && tp.t < 0.2 + j * 0.07 + 0.36; }
  function loadedKey(Ld) { return Ld ? (Ld.card ? 'card:' + Ld.card : Ld.kind + Ld.color + '_' + Ld.to) : ''; }
  function drawCannon(i) {
    const p = V.players[i], vp = st.vp[i], c = cannonAt(i), Ld = loadedShot(V, p), me = L.P[i].me;
    let ta = me ? -Math.PI / 2 : Math.atan2(L.cy - c.y, L.cx - c.x);
    if (p.aim >= 0 && p.aim < V.n && (p.pull > 0 || vp.recoil > 0.2 || (me && ui && ui.pulling))) { const t = bodyAt(me && ui && ui.pulling ? ui.aim : p.aim); if (t) ta = Math.atan2(t.y - c.y, t.x - c.x); }
    if (vp.cang === null) vp.cang = ta; let da = ta - vp.cang; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU; vp.cang += da * 0.25;
    const a = vp.cang, rc = vp.recoil * 7 * c.s, x = c.x - Math.cos(a) * rc, y = c.y - Math.sin(a) * rc;
    let skin = 'empty', ca = 0, cb = 0;
    if (Ld) { if (Ld.card) skin = CARDS[Ld.card].skin || 'empty'; else { const pw = POWERS[Ld.kind]; skin = pw.shell; ca = Ld.color; cb = Ld.to; if (pw.toColor) skin = 'swap'; } }
    const heavyDip = skin === 'bands' ? 3 * c.s : 0;
    spr(lay.s2, T.cannon(skin, ca, cb), x, y + heavyDip, c.s * (1 + vp.recoil * 0.06), c.s * (1 - vp.recoil * 0.08), a + Math.PI / 2);
    if (Ld && !Ld.card && !ammoHidden(i, 0)) ballAt(lay.s2, Ld.color, Ld.kind, Ld.to, x, y + heavyDip, 13 * c.s, V.balls[Ld.ball].shell, 0, 0, 1, a);
    if (Ld && Ld.card) { // the card itself sticks out of the muzzle, plus a card badge on the chamber
      const mx = x + Math.cos(a) * 58 * c.s, my = y + Math.sin(a) * 58 * c.s;
      spr(lay.s2, T['card_' + Ld.card], mx, my, c.s * 0.62, c.s * 0.62, a + Math.PI / 2 + 0.12);
      if (T.cardBadge) spr(lay.s2, T.cardBadge(Ld.card), x - Math.sin(a) * 24 * c.s, y + Math.cos(a) * 24 * c.s - 6 * c.s, c.s * 1.1, c.s * 1.1, 0.1); else spr(lay.s2, T['card_' + Ld.card], x, y, c.s * 0.42, c.s * 0.42, 0.1);
    }
    return { x, y, a };
  }
  /* tube stars: filled for each full tube; the newest one pops in */
  function stars(g, i, cx, cy, r, gap) {
    const p = V.players[i], vp = st.vp[i], N = CONFIG.tubesToWin, on = p.stars || 0;
    for (let k = 0; k < N; k++) {
      const nw = k === on - 1 && vp.starT < 0.6, f = nw && !st.reduced ? 1 + 1.4 * Math.exp(-7 * vp.starT) : 1, R = r * f, x = cx + (k - (N - 1) / 2) * gap, q = [];
      for (let j = 0; j < 10; j++) { const a = -Math.PI / 2 + j * Math.PI / 5, rr = j % 2 ? R * 0.5 : R; q.push(x + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
      g.lineStyle({ width: Math.max(1.2, r * 0.22), color: INKN, alpha: k < on ? 1 : 0.35, join: PIXI.LINE_JOIN.ROUND }); g.beginFill(k < on ? 0xf7c535 : 0xfffaf0, k < on ? 1 : 0.55); g.drawPolygon(q); g.endFill(); g.lineStyle(0);
    }
  }
  function nearWin(p) { if (p.stars < CONFIG.tubesToWin - 1) return false; for (const t of p.tubes) if (t.length === CONFIG.tubeCap - 1) return true; return false; }
  function drawUnit(i) { // an opponent (or anyone, for spectators)
    const P = L.P[i], p = V.players[i], s = P.s, vp = st.vp[i], aimed = ui && ui.pulling && ui.aim === i;
    caddy(P.x + 2 * s, P.y + 16 * s, 116 * s, 160 * s, s, mixInt(0xffffff, hexInt(PLAYER_HUES[i % PLAYER_HUES.length]), aimed ? 0.75 : 0.45));
    for (let c = 0; c < CONFIG.colors; c++) drawTube(i, c, s);
    const fl = vp.flinch;
    spr(lay.s2, T.avatar(i, p.ctrl === 'bot'), P.x - 30 * s + (Math.random() - 0.5) * fl * 4, P.y - 72 * s, s * (1.05 + fl * 0.12), s * (1.05 - fl * 0.12));
    for (let k = 0; k < p.ammo.length; k++) { if (ammoHidden(i, k)) continue; const q = ammoSlot(i, k), b = V.balls[p.ammo[k]]; ballAt(lay.s2, b.color, b.kind, b.to, q.x, q.y, q.r, b.shell, 0, 0, 1, -Math.PI / 2); }
    for (let k = p.ammo.length; k < CONFIG.ammoCap; k++) { const q = ammoSlot(i, k); lay.g1.beginFill(INKN, 0.16); lay.g1.drawCircle(q.x, q.y, q.r * 0.8); lay.g1.endFill(); }
    for (let k = 0; k < p.cardCount; k++) spr(lay.s2, T.cardBack, P.x - 50 * s + k * 9 * s, P.y + 101 * s, s * 0.95, s * 0.95, -0.1 + k * 0.04);
    if (vp.soot > 0 && T.soot) { const a = Math.min(1, vp.soot * 1.6); spr(lay.s3, T.soot, P.x - 4 * s, P.y + 20 * s, s * 1.5, s * 1.9, 0.4, a); spr(lay.s3, T.soot, P.x + 34 * s, P.y - 60 * s, s * 0.9, s * 0.9, 2, a); }
    const fs = clamp(15 * s * (aimed ? 1.25 : 1), 9.5, 17);
    if (!st.minis.some(m => m.who === i)) txt('nm' + i, p.name, P.x, P.y - 100 * s - fs * 0.45, fs, { stroke: true });
    if (p.mirror > 0 && !p.shield) { lay.g1.lineStyle({ width: 2, color: 0x8ea2bd, alpha: 0.9 }); lay.g1.drawCircle(P.x - 30 * s, P.y - 72 * s, 20 * s); lay.g1.lineStyle(0); }
  }
  function drawMe(i) {
    const P = L.P[i], p = V.players[i], s = P.s, vp = st.vp[i], hs = L.hs, g = lay.g1;
    caddy(P.x + 11 * s * hs, P.y - 58 * s, 236 * s, 166 * s, s, mixInt(0xffffff, hexInt(PLAYER_HUES[i % PLAYER_HUES.length]), 0.3));
    for (let c = 0; c < CONFIG.colors; c++) drawTube(i, c, s);
    // ammo tube (full size for the local player), FIFO: top ball is next
    const ax = P.x + 30 * s * hs, ak = springCurve(vp.akick);
    spr(lay.s1, T.atubeBack, ax, P.y - 44 * s + ak, s, s, 0, 1, 0xb9b3c6);
    for (let k = 0; k < p.ammo.length; k++) { const q = ammoSlot(i, k), b = V.balls[p.ammo[k]]; if (k === 0 || ammoHidden(i, k)) continue; ballAt(lay.s1, b.color, b.kind, b.to, q.x, q.y + ak, q.r, b.shell, 0, 0, 1, -Math.PI / 2); }
    spr(lay.s2, T.atubeGlass, ax, P.y - 44 * s + ak, s, s);
    // plunger
    const pull = ui && ui.pulling ? ui.pull : p.pull, ky = P.y + (16 + pull * 26) * s;
    line3(g, [ax, P.y - 6 * s, ax, ky], 7 * s, 0xc9c0d2, 1);
    spr(lay.s2, T.knob, ax, ky, s, s);
    if (vp.soot > 0 && T.soot) { const a = Math.min(1, vp.soot * 1.6); spr(lay.s3, T.soot, P.x - 45 * s * hs, P.y - 60 * s, s * 2.2, s * 2.6, 0.4, a); spr(lay.s3, T.soot, ax, P.y - 70 * s, s * 1.2, s * 1.2, 2, a); }
    if (!st.minis.some(m => m.who === i)) txt('myname', p.name, P.x - 45 * s * hs, P.y + 27 * s, clamp(12 * s, 9.5, 14), { stroke: true });
  }

  /* ---------------- frame ---------------- */
  const tmp = { x: 0, y: 0 }, tmp2 = { x: 0, y: 0, k: 1 };
  function render(view, uiState, dt) {
    V = view; ui = uiState; st.time += dt; st.fps += (1 / Math.max(dt, 1e-3) - st.fps) * 0.05;
    if (st.vp.length !== V.n) reset(V, st.me);
    const me = st.me, rate = Math.min(1, dt * CONFIG.zoomRate);
    st.aimZ += ((ui && ui.pulling && st.me >= 0 && loadedShot(V, V.players[st.me]) ? ui.pull : 0) - st.aimZ) * rate;   // an empty cannon just creaks back: no zoom, no aim line
    st.poolZ += ((ui && ui.nozzle ? 1 : 0) - st.poolZ) * rate;
    layout();
    beginFrame(); cadN = 0;
    const g1 = lay.g1, g2 = lay.g2, g3 = lay.g3, W = L.W, H = L.H;
    // per-player animation state
    for (let i = 0; i < V.n; i++) {
      const p = V.players[i], vp = st.vp[i];
      for (let c = 0; c < CONFIG.colors; c++) { vp.inten[c] += (CONFIG.tubeIntensity[Math.round(Math.min(p.tubes[c].length, CONFIG.tubeCap) * 5 / CONFIG.tubeCap)] - vp.inten[c]) * Math.min(1, dt * CONFIG.tubeEase); if (vp.kick[c]) vp.kick[c].t += dt; }
      if (vp.akick) vp.akick.t += dt; if (vp.jolt) { vp.jolt.t += dt; if (vp.jolt.t > CONFIG.joltTime * 2.5) vp.jolt = null; }
      if (vp.wash) { vp.wash.t += dt; if (vp.wash.t > 0.5) vp.wash = null; }
      if (vp.tip) { vp.tip.t += dt; if (vp.tip.t > TIP_T) vp.tip = null; }
      { const nw = nearWin(p); if ((vp.starT = (vp.starT === undefined ? 9 : vp.starT + dt), nw) && !vp.wasNear && V.phase === 'play' && st.minis.length < 4 && !st.minis.some(m => m.who === i)) st.minis.push({ who: i, t: 0, text: '1 to go!' }); vp.wasNear = nw; }   // said once, when it happens; no standing marker
      if (vp.gap) { vp.gap.t += dt; if (vp.gap.t > 0.7) vp.gap = null; }
      vp.recoil = Math.max(0, vp.recoil - dt * 5); vp.flinch = Math.max(0, vp.flinch - dt * 3.5); vp.gulp = Math.max(0, vp.gulp - dt * 6); vp.soot = Math.max(0, vp.soot - dt);
      const nv = nozzleView(i), dk = dockAt(i); let dx = nv.x - dk.x, dy = nv.y - dk.y; const m = Math.hypot(dx, dy);
      if (m > 8) { dx /= m; dy /= m; } else if (L.P[i].me) { dx = 0; dy = -1; } else { dx = L.P[i].dx; dy = L.P[i].dy; }
      vp.ndx += (dx - vp.ndx) * 0.35; vp.ndy += (dy - vp.ndy) * 0.35; const nm = Math.hypot(vp.ndx, vp.ndy) || 1; vp.ndx /= nm; vp.ndy /= nm;
      vp.nx = nv.x; vp.ny = nv.y; vp.out = nv.out; vp.ns = L.P[i].me ? L.P[i].s * (1 + 0.12 * st.poolZ) : L.P[i].s * 0.72; vp.back = L.P[i].me ? (30 * vp.ns + CONFIG.ballR * L.sc * 0.9) * nv.out : 0; vp.nl = 46 * vp.ns + vp.back;   // my funnel rests beside the ball, not on it
    }
    for (const b of V.balls) { const ps = st.prevState[b.id]; if ((b.state === RET || (b.state === HOSE && b.air)) && ps === TUBE && b.src >= 0) { const c0 = st.prevCol[b.id] === undefined ? b.color : st.prevCol[b.id]; st.fromTube[b.id] = { c: c0, k: V.players[b.src].tubes[c0].length }; } else if (b.state !== RET && !(b.state === HOSE && b.air)) delete st.fromTube[b.id]; st.prevState[b.id] = b.state; st.prevCol[b.id] = b.color; }
    if (st.win) st.win.t += dt;
    handleEvents();

    // table + pool
    spr(lay.s0, T.table, W / 2, H / 2, W / 64 * 1.02, H / 64 * 1.02); if (T.tableShade) spr(lay.s0, T.tableShade, W / 2, H / 2, W / 128 * 1.02, H / 128 * 1.02);
    spr(lay.s0, T.dish, L.cx, L.cy, L.R / 138 * 1.02);
    // pool balls (with the slight magnifier under my nozzle)
    const mag = me >= 0 ? CONFIG.lensMag * st.poolZ * st.vp[me].out : 0, lx = me >= 0 ? st.vp[me].nx : 0, ly = me >= 0 ? st.vp[me].ny : 0, sig = 62 * L.u;
    const br = CONFIG.ballR * L.sc;
    for (const b of V.balls) {
      if (b.state !== POOL) continue;
      const q = w2s(b.x, b.y); let x = q.x, y = q.y, r = br;
      if (mag > 0) { const dx = x - lx, dy = y - ly, f = 1 + mag * Math.exp(-(dx * dx + dy * dy) / (sig * sig)); x = lx + dx * f; y = ly + dy * f; r *= f; }
      let rot = 0, stretch = 0;
      if (b.strain > 0 && b.puller >= 0) { // hesitating: tremble and stretch towards whoever pulls hardest
        const vp = st.vp[b.puller], dx = vp.nx - x, dy = vp.ny - y, d = Math.hypot(dx, dy) || 1, tr = (0.5 + 2.2 * b.strain + (b.nPull > 1 ? 1.5 : 0)) * (st.reduced ? 0.3 : 1) * L.u;
        rot = Math.atan2(dy, dx); stretch = b.strain;
        x += dx / d * b.strain * b.strain * r * 0.55 + (Math.random() - 0.5) * tr; y += dy / d * b.strain * b.strain * r * 0.55 + (Math.random() - 0.5) * tr;
      }
      const bump = b.bump > 0 ? Math.sin((1 - b.bump) * Math.PI) : 0;
      spr(lay.s0, T.shadow, x + r * 0.12, y + r * 0.62, r / 18 * (1 - bump * 0.25), r / 18, 0, 0.9 - bump * 0.4);
      const bvp = st.bv[b.id] || (st.bv[b.id] = { x: 0, y: 0, r: 0 }); bvp.x = x; bvp.y = y - bump * r * 0.5; bvp.r = r;
      ballAt(lay.s1, b.color, b.kind, b.to, x, bvp.y, r * (1 + bump * 0.12), b.shell, rot, stretch, 1);
    }
    // stations
    for (let i = 0; i < V.n; i++) { if (L.P[i].me) drawMe(i); else drawUnit(i); }

    // vacuum: beams, wisps, hoses, nozzles
    for (let i = 0; i < V.n; i++) {
      const p = V.players[i], vp = st.vp[i], mineN = i === me, hue = hexInt(PLAYER_HUES[i % PLAYER_HUES.length]);
      const tb = p.target >= 0 ? V.balls[p.target] : null, fb = p.fullTarget >= 0 && p.puff > 0 ? V.balls[p.fullTarget] : null;
      if (tb && tb.state === POOL && st.bv[tb.id]) {
        const q = st.bv[tb.id], C = BALL_COLS[tb.color], pr = (tb.prog && tb.prog[i]) || 0, cont = tb.nPull > 1;
        const dx = q.x - vp.nx, dy = q.y - vp.ny, d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d, amp = (1 + 3 * pr + (cont ? 3 : 0)) * L.u * (st.reduced ? 0.4 : 1);
        for (let j = -1; j <= 1; j++) { // trembling field between nozzle and ball
          g1.lineStyle({ width: (mineN ? 2.2 : 1.6) * L.u, color: j === 0 ? 0xffffff : mixInt(C.hex, 0xffffff, 0.45), alpha: (0.3 + 0.45 * pr) * (j === 0 ? 0.8 : 1), cap: PIXI.LINE_CAP.ROUND });
          g1.moveTo(vp.nx, vp.ny);
          for (let k = 1; k <= 7; k++) { const u = k / 7, w = Math.sin(u * Math.PI) * (j * (3 + q.r * 0.5 * u) + Math.sin(st.time * 38 + k * 1.7 + j * 2 + i) * amp); g1.lineTo(vp.nx + dx * u + nx * w, vp.ny + dy * u + ny * w); }
        }
        if (cont) { g1.lineStyle({ width: 1.4 * L.u, color: 0xffffff, alpha: 0.9 }); for (let k = 0; k < 3; k++) { const a = Math.random() * TAU, r1 = q.r * 1.1, r2 = q.r * (1.5 + Math.random() * 0.5); g1.moveTo(q.x + Math.cos(a) * r1, q.y + Math.sin(a) * r1); g1.lineTo(q.x + Math.cos(a + 0.25) * (r1 + r2) / 2, q.y + Math.sin(a + 0.25) * (r1 + r2) / 2); g1.lineTo(q.x + Math.cos(a) * r2, q.y + Math.sin(a) * r2); } }
        if (p.locked) { g1.lineStyle({ width: 2 * L.u, color: 0xffffff, alpha: 0.95, cap: PIXI.LINE_CAP.ROUND }); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.5; g1.moveTo(q.x + Math.cos(a) * q.r * 1.35, q.y + Math.sin(a) * q.r * 1.35); g1.arc(q.x, q.y, q.r * 1.35, a, a + 0.55); } }
        g1.lineStyle(0);
        const rate = (mineN ? 60 : 4) * (0.5 + p.suckF * 0.5) * (st.reduced ? 0.4 : 1);
        for (let k = Math.random() < (rate * dt) % 1 ? Math.floor(rate * dt) + 1 : Math.floor(rate * dt); k > 0; k--) { const a = Math.random() * TAU, r0 = q.r * (0.6 + Math.random() * 2.2); st.wisps.push({ i, sx: q.x + Math.cos(a) * r0, sy: q.y + Math.sin(a) * r0, t: 0, life: 0.22 + Math.random() * 0.2, col: mixInt(C.hex, 0xffffff, 0.35 + Math.random() * 0.4), sw: (Math.random() - 0.5) * 1.6, weak: false }); }
      } else if (fb && st.bv[fb.id]) { // tube full: a weak puff that fades and pulls nothing
        const q = st.bv[fb.id], rate = 22 * (p.puff / CONFIG.puffTime);
        if (Math.random() < rate * dt) { const a = Math.random() * TAU; st.wisps.push({ i, sx: q.x + Math.cos(a) * q.r * 1.6, sy: q.y + Math.sin(a) * q.r * 1.6, t: 0, life: 0.4, col: 0xd8d2c4, sw: (Math.random() - 0.5), weak: true }); }
      }
      if (vp.out > 0.02 || !p.noz.docked) {
        const pts = []; for (let k = 0; k <= 12; k++) { hosePoint(i, k / 12, tmp); pts.push(tmp.x, tmp.y); }
        if (ropes[i]) ropes[i].alpha = mineN ? 1 : 0.6;
        if (!hose(i, pts, (mineN ? 12 : 10) * vp.ns, mixInt(hue, 0xffffff, mineN ? 0.25 : 0.08))) line3(g1, pts, (mineN ? 11 : 8) * vp.ns, mixInt(hue, 0xffffff, 0.35), 1);
      }
      if (mineN) spr(lay.s1, T.dock, dockAt(i).x, dockAt(i).y + 6 * vp.ns, vp.ns);
      const gs = 1 + vp.gulp * 0.22, rest = (1 - vp.out) * (mineN ? 30 : 12) * vp.ns;   // docked: it sits in its cradle
      spr(lay.s2, T.nozzle, vp.nx + vp.ndx * (rest - vp.back), vp.ny + vp.ndy * (rest - vp.back), vp.ns * gs, vp.ns * (2 - gs), Math.atan2(vp.ndy, vp.ndx) + Math.PI / 2, 1, mixInt(0xffffff, hue, 0.4));
      if (p.superT > 0 && p.superKind) { // Supercharge: trim in the power's look + a timer ring that empties
        const tx = vp.nx - vp.ndx * 30 * vp.ns, ty = vp.ny - vp.ndy * 30 * vp.ns, col = POWERS[p.superKind].tint;
        g2.lineStyle({ width: 3 * vp.ns, color: INKN, alpha: 0.35 }); g2.drawCircle(tx, ty, 15 * vp.ns);
        g2.lineStyle({ width: 3 * vp.ns, color: col, alpha: 1, cap: PIXI.LINE_CAP.ROUND }); g2.moveTo(tx, ty - 15 * vp.ns); g2.arc(tx, ty, 15 * vp.ns, -Math.PI / 2, -Math.PI / 2 + TAU * p.superT / CONFIG.superTime); g2.lineStyle(0);
        const tex = T['shell_' + POWERS[p.superKind].shell] || T.shell_cage; if (tex) spr(lay.s2, tex, tx, ty, vp.ns * 0.42);
      }
    }
    if (me >= 0 && CONFIG.yank && V.players[me].target >= 0) { // ready to snap: once the ball is giving way a bright ring closes round it
      const b = V.balls[V.players[me].target], q = st.bv[b.id], pr = b.prog && b.prog[me] || 0;
      if (q && b.state === POOL) { const k = clamp(pr / CONFIG.yankAt, 0, 1), ripe = pr >= CONFIG.yankAt, rr = q.r * (1.95 - 0.6 * k) + (ripe ? Math.sin(st.time * 26) * 1.2 * L.u : 0);
        g2.lineStyle({ width: (ripe ? 3 : 1.6) * L.u, color: ripe ? 0xffffff : BALL_COLS[b.color].hex, alpha: ripe ? 1 : 0.35 + 0.4 * k, cap: PIXI.LINE_CAP.ROUND }); g2.moveTo(q.x + rr, q.y); g2.arc(q.x, q.y, rr, 0, TAU * (ripe ? 1 : k)); g2.lineStyle(0); }
    }
    if (CONFIG.tubesToWin > 1) for (let i = 0; i < V.n; i++) { const P = L.P[i], g = lay.g3; if (i !== me) stars(g, i, P.x + 2 * P.s, P.y + 108 * P.s, Math.max(5.5, 10 * P.s), Math.max(13, 26 * P.s)); else if (!L.portrait) stars(g, i, P.x + (L.hs > 0 ? 89 : -67) * P.s, P.y - 122 * P.s, 7.5 * P.s, 20 * P.s); }
    if (me >= 0 && CONFIG.nozzleGauge && V.phase === 'play' && L.portrait) { // my tubes again as rows of big dots, on the side my playing hand never covers. A phone on its side already has the rack beside the pool.
      const p = V.players[me], u = L.u, cap = CONFIG.tubeCap, g = lay.g3, r = 8 * u, stp = 19 * u, pad = 7 * u, w = cap * stp + pad * 2 - (stp - 2 * r), sh = CONFIG.tubesToWin > 1 ? 21 * u : 0, h = CONFIG.colors * stp + pad * 2 - (stp - 2 * r) + sh;
      const x0 = L.hs > 0 ? L.ins.l + 8 * u : L.W - L.ins.r - 8 * u - w, y0 = Math.min(L.cy + L.R * 0.92, L.shield.y - L.shield.r - 10 * u - h);   // in the corner under the pool's rim, a glance away from the balls
      panel(g, x0, y0, w, h, 1); if (sh) stars(g, me, x0 + w / 2, y0 + 15 * u, 8.5 * u, 22 * u);
      for (let c = 0; c < CONFIG.colors; c++) { const n = Math.min(cap, p.tubes[c].length), y = y0 + sh + pad + r + c * stp;
        if (n === cap - 1) { g.beginFill(BALL_COLS[c].hex, 0.22); g.drawRoundedRect(x0 + 2 * u, y - r - 1.5 * u, w - 4 * u, 2 * r + 3 * u, r); g.endFill(); }   // one to go: the whole row lights
        for (let k = 0; k < cap; k++) { const x = x0 + pad + r + k * stp;
          if (k < n) { g.beginFill(INKN, 1); g.drawCircle(x, y, r); g.endFill(); g.beginFill(BALL_COLS[c].hex, 1); g.drawCircle(x, y, r - 1.6 * u); g.endFill(); }
          else { g.beginFill(k ? INKN : BALL_COLS[c].hex, k ? 0.13 : 0.5); g.drawCircle(x, y, r * 0.62); g.endFill(); } } }   // the first empty dot is tinted, so an empty row still says which colour it is
    }
    if (me >= 0 && ui && ui.nozzle && st.vp[me].out > 0.6) { // the ball my nozzle would take: a thin ring, grey when that tube is full
      const p = V.players[me]; let cb = p.target >= 0 ? V.balls[p.target] : null;
      if (!cb) { let bs = 1e9; for (const b of V.balls) { if (b.state !== POOL) continue; const d = Math.hypot(b.x - p.noz.x, b.y - p.noz.y); if (d > CONFIG.suckRange) continue; const s2 = d + (canTake(p, b) ? 0 : CONFIG.fullPenalty); if (s2 < bs) { bs = s2; cb = b; } } }
      if (cb && st.bv[cb.id] && !isAmmo(cb) && !CONFIG.nozzleGauge) { // five pips over the ball: how full my tube of this colour is
        const q = st.bv[cb.id], u = L.u, n = p.tubes[cb.color].length, cap5 = CONFIG.tubeCap || 5, w = (cap5 * 10 + 8) * u, x0 = clamp(q.x - w / 2, 4, L.W - w - 4), y0 = q.y - q.r * 1.35 - 19 * u, g = lay.g3;
        panel(g, x0, y0, w, 15 * u, 1);
        for (let k = 0; k < cap5; k++) { const x = x0 + (9 + k * 10) * u, y = y0 + 7.5 * u; g.beginFill(INKN, k < n ? 1 : 0.22); g.drawCircle(x, y, 4.3 * u); g.endFill(); if (k < n) { g.beginFill(BALL_COLS[cb.color].hex, 1); g.drawCircle(x, y, 3.2 * u); g.endFill(); } }
      }
      if (cb && st.bv[cb.id] && !p.locked) { const q = st.bv[cb.id], ok = canTake(p, cb), rr = q.r * 1.22; g2.lineStyle({ width: 3.2 * L.u, color: INKN, alpha: 0.5 }); g2.drawCircle(q.x, q.y, rr); g2.lineStyle({ width: 1.7 * L.u, color: ok ? 0xffffff : 0xb9b1a4, alpha: 1 }); g2.drawCircle(q.x, q.y, rr); g2.lineStyle(0); }
    }
    // airflow wisps
    for (let k = st.wisps.length - 1; k >= 0; k--) {
      const w = st.wisps[k]; w.t += dt / w.life; if (w.t >= 1) { st.wisps[k] = st.wisps[st.wisps.length - 1]; st.wisps.pop(); continue; }
      const vp = st.vp[w.i]; if (!vp) continue;
      const pos = (t, o) => { const e = w.weak ? t * 0.45 : t * t * (3 - 2 * t), a = (1 - e) * w.sw, dx = w.sx - vp.nx, dy = w.sy - vp.ny, c = Math.cos(a), s = Math.sin(a); o.x = vp.nx + (dx * c - dy * s) * (1 - e); o.y = vp.ny + (dx * s + dy * c) * (1 - e); };
      pos(w.t, tmp); pos(Math.min(1, w.t + 0.16), tmp2);
      const wa = Math.sin(w.t * Math.PI) * (w.weak ? 0.4 * (1 - w.t) : 0.85), wl = Math.hypot(tmp2.x - tmp.x, tmp2.y - tmp.y);
      if (T.wisp) spr(lay.s2, w.sw > 0.5 && T.wispCurl ? T.wispCurl : T.wisp, (tmp.x + tmp2.x) / 2, (tmp.y + tmp2.y) / 2, Math.max(0.12, wl / 40), (w.weak ? 0.5 : 0.75) * L.u * (1 - w.t * 0.4), Math.atan2(tmp2.y - tmp.y, tmp2.x - tmp.x), wa, w.col);
      else { g1.lineStyle({ width: (w.weak ? 1.2 : 1.7) * L.u * (1 - w.t * 0.5), color: w.col, alpha: wa, cap: PIXI.LINE_CAP.ROUND }); g1.moveTo(tmp.x, tmp.y); g1.lineTo(tmp2.x, tmp2.y); }
    }
    g1.lineStyle(0);
    // cannons
    const myCannon = []; for (let i = 0; i < V.n; i++) { const c = drawCannon(i); if (i === me) myCannon.push(c); }

    // balls in transit
    for (const b of V.balls) {
      if (b.state === HOSE) {
        const o = b.owner, P = L.P[o], t = b.t; let x, y, r, sh = b.shell;
        const isA = isAmmo(b), n = isA ? V.players[o].ammo.length : V.players[o].tubes[b.color].length, dst = isA ? ammoSlot(o, Math.min(n, CONFIG.ammoCap - 1)) : slot(o, b.color, Math.min(n, CONFIG.tubeCap - 1));
        if (b.air) { const ft = st.fromTube[b.id], a = ft ? slot(b.src, ft.c, Math.min(ft.k, CONFIG.tubeCap - 1)) : b.src >= 0 ? bodyAt(b.src) : w2s(b.px, b.py), e = t * t * (3 - 2 * t); x = lerp(a.x, dst.x, e); y = lerp(a.y, dst.y, e) - Math.sin(t * Math.PI) * 40 * L.u; r = lerp(br, dst.r, e) * (1 + Math.sin(t * Math.PI) * 0.3); }
        else if (t < 0.16) { const a = w2s(b.px, b.py), e = t / 0.16, vp = st.vp[o]; x = lerp(a.x, vp.nx, e * e); y = lerp(a.y, vp.ny, e * e); r = br * (1 - e * 0.25); }
        else if (t < 0.78) { const e = (t - 0.16) / 0.62; hosePoint(o, 1 - e, tmp); if (e < 0.12) { const vp = st.vp[o], f = e / 0.12; tmp.x = lerp(vp.nx, tmp.x, f); tmp.y = lerp(vp.ny, tmp.y, f); } x = tmp.x; y = tmp.y; r = Math.min(br * 0.75, 6.2 * (P.me ? P.s * 1.15 : P.s)); }
        else { const e = (t - 0.78) / 0.22, dk = dockAt(o); x = lerp(dk.x, dst.x, e); y = lerp(dk.y, dst.y, e * e) - Math.sin(e * Math.PI) * 16 * P.s; r = lerp(6.2 * P.s, dst.r, e); }
        ballAt(lay.s3, b.color, b.kind, b.to, x, y, r, sh, 0, 0, 1, -Math.PI / 2);
      } else if (b.state === RET) {
        const ft = st.fromTube[b.id], a0 = ft ? slot(b.src, ft.c, Math.min(ft.k, CONFIG.tubeCap - 1)) : b.src >= 0 ? bodyAt(b.src) : { x: L.cx, y: L.cy }, a1 = ft ? a0 : b.src2 >= 0 ? bodyAt(b.src2) : a0, sx = lerp(a0.x, a1.x, b.srcU), sy = lerp(a0.y, a1.y, b.srcU);
        const d = w2s(b.lx, b.ly), t = b.t, e = 1 - (1 - t) * (1 - t);
        ballAt(lay.s3, b.color, 'plain', -1, lerp(sx, d.x, e), lerp(sy, d.y, e) - Math.sin(t * Math.PI) * 22 * L.u, lerp(10 * L.P[b.src >= 0 ? b.src : 0].s, br, e) * (1 + Math.sin(t * Math.PI) * 0.35));
      }
    }
    // shots in flight (balls lead with their front; cards spin; anything aimed at me grows as it nears)
    for (const sh of V.shots) {
      shotPos(sh, tmp2); const toMe = sh.to === me, r = (toMe ? 11 : 9) * L.u * tmp2.k * (sh.piece ? 0.7 : 1);
      spr(lay.s2, T.shadow, tmp2.x, tmp2.y + 26 * L.u * Math.sin(sh.t * Math.PI) + r, r / 18, r / 18, 0, 0.5);
      if (sh.card) spr(lay.s3, T['card_' + sh.card], tmp2.x, tmp2.y, 0.5 * L.u * tmp2.k, 0.5 * L.u * tmp2.k * Math.cos(st.time * 9), st.time * 7 + sh.id);
      else ballAt(lay.s3, sh.color, sh.piece ? 'plain' : sh.kind, sh.toColor, tmp2.x, tmp2.y, r, 1, st.time * 6, 0, 1, tmp2.ang);
      if (sh.split) { const e = clamp((sh.t / CONFIG.splitAt - 0.5) / 0.5, 0, 1); if (e > 0) { const k = r / 18 * (1 + 0.5 * e * e); spr(lay.s3, T.shell_prongs, tmp2.x, tmp2.y, k, k, tmp2.ang + Math.PI / 2 + Math.sin(st.time * 46) * 0.14 * e, 0.85); } }   // prongs straining apart just before it bursts
      if (sh.refl) { g2.lineStyle({ width: 2 * L.u, color: 0xffffff, alpha: 0.8 }); g2.drawCircle(tmp2.x, tmp2.y, r * 1.4); g2.lineStyle(0); }
    }
    // shields
    for (let i = 0; i < V.n; i++) {
      const p = V.players[i]; if (!p.shield) continue;
      const b = bodyAt(i), half = CONFIG.shieldArc * Math.PI / 2, mir = p.mirror > 0;
      if (i === me) {
        const a0 = mir ? psiOf(0.02) : psiOf(clamp(p.shieldAim - half, 0, Math.PI)), a1 = mir ? psiOf(Math.PI - 0.02) : psiOf(clamp(p.shieldAim + half, 0, Math.PI));
        arc3(g2, b.x, b.y, L.shieldR, -a1, -a0, (mir ? 9 : 8) * L.u, mir ? 0xeaf1fb : 0x7fd6b0, 0.95);
        if (mir) for (let k = 0; k < 4; k++) { const a = -a1 + ((st.time * 0.9 + k / 4) % 1) * (a1 - a0); g2.lineStyle({ width: 3 * L.u, color: 0xffffff, alpha: 0.9, cap: PIXI.LINE_CAP.ROUND }); g2.moveTo(b.x + Math.cos(a) * L.shieldR, b.y + Math.sin(a) * L.shieldR); g2.arc(b.x, b.y, L.shieldR, a, a + 0.12); g2.lineStyle(0); }
      } else {
        const base = Math.atan2(L.P[i].dy, L.P[i].dx), r = 68 * L.P[i].s, c = base + (p.shieldAim - Math.PI / 2) * 0.9, w = mir ? Math.PI / 2 : half;
        if (T.shieldArc) { if (mir) for (const o of [-0.94, 0, 0.94]) spr(lay.s3, T.shieldMirror, b.x, b.y, r / 46, r / 46, base + o + Math.PI / 2); else spr(lay.s3, T.shieldArc, b.x, b.y, r / 46, r / 46, c + Math.PI / 2); }
        else arc3(g2, b.x, b.y, r, (mir ? base : c) - w, (mir ? base : c) + w, 5 * L.u, mir ? 0xeaf1fb : 0x7fd6b0, 0.95);
      }
    }
    // particles, floating words
    for (let k = st.parts.length - 1; k >= 0; k--) {
      const q = st.parts[k]; q.t += dt; const u = q.t / q.life; if (u >= 1) { st.parts[k] = st.parts[st.parts.length - 1]; st.parts.pop(); continue; }
      if (q.claw && q.scoop) { // Abduct: the claw drops onto the tube, shuts on the whole stack and swings it out over the pool
        const d = u < 0.28 ? u / 0.28 : (u - 0.28) / 0.72, e = d * d * (3 - 2 * d), x = u < 0.28 ? q.x : lerp(q.x, q.x2, e), y = u < 0.28 ? lerp(q.y - 70 * L.u, q.y, e) : lerp(q.y, q.y2, e) - Math.sin(e * Math.PI) * 30 * L.u;
        line3(g2, [x, y - 26 * L.u, x, y - 8 * L.u], 4 * L.u, q.col, 0.9 * (1 - Math.max(0, u - 0.8) * 5)); if (T.claw) spr(lay.s3, u < 0.28 ? T.claw : T.clawShut, x, y, L.u * 0.9, L.u * 0.9, 0, 1 - Math.max(0, u - 0.8) * 5); continue; }
      if (q.claw) { const e = u < 0.5 ? u * 2 : 2 - u * 2, x = lerp(q.x2, q.x, e), y = lerp(q.y2, q.y, e); line3(g2, [q.x2, q.y2, x, y], 4 * L.u, q.col, 0.9); if (T.claw) spr(lay.s3, u < 0.5 ? T.claw : T.clawShut, x, y, L.u * 0.8, L.u * 0.8, Math.atan2(q.y - q.y2, q.x - q.x2) + Math.PI / 2); continue; }
      if (q.tex) { q.x += q.vx * dt; q.y += q.vy * dt; q.vy += (q.grav || 0) * dt; q.rot += (q.vr || 0) * dt; const k = q.size * (1 + (q.grow || 0) * u); if (T[q.tex]) spr(lay.s3, T[q.tex], q.x, q.y, k, k, q.rot, (1 - u * u) * (q.a || 1), q.col); continue; }
      if (q.ring) spr(lay.s3, T.ring, q.x, q.y, q.size / 27 * (0.4 + u * 0.7), undefined, 0, (1 - u) * 0.8, q.col);
      else { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.92; q.vy *= 0.92; spr(lay.s3, T.soft, q.x, q.y, q.size / 16 * (1 - u * 0.5), undefined, 0, (1 - u) * 0.9, q.col); }
    }
    for (let k = st.floats.length - 1; k >= 0; k--) { const f = st.floats[k]; f.t += dt; if (f.t > 1.4) { st.floats.splice(k, 1); continue; } txt('fl' + f.id, f.str, clamp(f.x, Math.min(W / 2, f.str.length * 3.6 * L.u + 6), Math.max(W / 2, W - f.str.length * 3.6 * L.u - 6)), Math.max(L.ins.t + 12 * L.u, f.y - f.t * 18), f.size * L.u, { color: f.col, stroke: true, alpha: Math.min(1, (1.4 - f.t) * 3) }); }

    if (me >= 0) drawHud(dt, myCannon[0]);
    else { panel(g3, W / 2 - 48, L.ins.t + 8, 96, 24, 1); txt('watching', 'Watching', W / 2, L.ins.t + 20, 13); }
    drawMinis(dt); drawBanners(dt);
    if (st.win && L.P[st.win.who]) { // the winner is framed where they sit, and a solid little plaque says it with five balls
      const wn = st.win, wp = L.P[wn.who], s = wp.s, u = L.u, e = Math.min(1, wn.t / 0.3), ease = 1 - (1 - e) * (1 - e), isMe = wn.who === me;
      g3.beginFill(0xeee0c4, 0.3 * ease); g3.drawRect(0, 0, W, H); g3.endFill();
      const fr = isMe ? [wp.x + 11 * s * L.hs - 122 * s, wp.y - 146 * s, 244 * s, 196 * s, 26 * s] : [wp.x - 62 * s, wp.y - 98 * s, 124 * s, 200 * s, 24 * s], gr = (1 - ease) * 14 * u;
      g3.lineStyle({ width: 4 * u, color: INKN, alpha: 0.9 * ease }); g3.drawRoundedRect(fr[0] - gr, fr[1] - gr, fr[2] + 2 * gr, fr[3] + 2 * gr, fr[4] + gr); g3.lineStyle(0);
      const pw = Math.min(W - 24, 250 * u), ph = 92 * u, px = clamp(L.cx - pw / 2, 8, W - pw - 8), py = clamp(L.cy - ph / 2, L.ins.t + 4, H - ph - 4), pc = px + pw / 2;
      g3.beginFill(INKN, 0.22 * ease); g3.drawRoundedRect(px + 2 * u, py + 5 * u, pw, ph, 18 * u); g3.endFill();
      g3.lineStyle({ width: 2.5 * u, color: INKN, alpha: ease }); g3.beginFill(0xfffaf0, ease); g3.drawRoundedRect(px, py, pw, ph, 18 * u); g3.endFill(); g3.lineStyle(0);
      txt('wint', isMe ? 'You win!' : nameOf(wn.who) + ' wins!', pc, py + 25 * u, 22 * u * (1 + (1 - ease) * 0.3), { alpha: ease });
      for (let k = 0; k < CONFIG.tubeCap; k++) { const bt = clamp((wn.t - 0.18 - k * 0.09) / 0.16, 0, 1); if (bt <= 0) continue; const pop = 1 + Math.sin(bt * Math.PI) * 0.35; ballAt(lay.top, wn.color, 'plain', -1, pc + (k - (CONFIG.tubeCap - 1) / 2) * 30 * u, py + 61 * u - Math.sin(bt * Math.PI) * 8 * u, 12 * u * pop); }
    }
    endFrame();
  }

  /* ---------------- local player's controls, labels, warnings ---------------- */
  function drawHud(dt, mc) {
    const me = st.me, p = V.players[me], u = L.u, g2 = lay.g2, g3 = lay.g3, W = L.W, H = L.H, hs = L.hs;
    // aiming line
    if (ui.pulling && !loadedShot(V, p)) { const c = cannonAt(me), tw = 84 * u; panel(lay.g3, c.x - tw / 2, c.y - 78 * c.s - 11 * u, tw, 22 * u, 0.9); txt('aimtag', 'Nothing loaded', c.x, c.y - 78 * c.s, 10.5 * u, { alpha: 0.7 }); }
    else if (ui.pulling && ui.aim >= 0 && ui.aim !== me && L.P[ui.aim]) {
      const t = bodyAt(ui.aim), c = cannonAt(me), n = 12;
      for (let k = 1; k <= n; k++) { const e = (k - (st.time * 2) % 1) / n; if (e <= 0) continue; g2.beginFill(INKN, 0.5 * (1 - e * 0.5)); g2.drawCircle(lerp(c.x, t.x, e), lerp(c.y, t.y, e) - Math.sin(e * Math.PI) * 20 * u, 3.3 * u); g2.endFill(); }
      { const ps = L.P[ui.aim].s; g2.lineStyle({ width: 3 * u, color: INKN, alpha: 0.75 }); g2.drawRoundedRect(t.x - 60 * ps, t.y - 96 * ps, 120 * ps, 196 * ps, 24 * ps); g2.lineStyle(0);
        // what this shot would do to them: ring the ball(s) that would go, and say it on the frame's lower edge
        const Ls = loadedShot(V, p), tp = V.players[ui.aim]; let tag = '', dudT = false;
        const mark = (c2, k2) => { const q = slot(ui.aim, c2, k2), w = Math.max(2, 2.6 * ps); g2.lineStyle({ width: w + 2, color: INKN, alpha: 0.8 }); g2.drawCircle(q.x, q.y, q.r * 1.28); g2.lineStyle({ width: w, color: 0xffffff, alpha: 1 }); g2.drawCircle(q.x, q.y, q.r * 1.28); g2.lineStyle(0); };
        if (Ls.card) { let bc = -1, bn = 0; tp.tubes.forEach((tt, c2) => { if (tt.length > bn) { bn = tt.length; bc = c2; } }); if (bc < 0) { tag = 'nothing to take'; dudT = true; } else if (Ls.card === 'abduct' && CARDS.abduct.effect === 'abductSteal') { mark(bc, bn - 1); tag = 'steal 1 ' + colName(bc); } else if (Ls.card === 'abduct') { for (let k2 = 0; k2 < bn; k2++) mark(bc, k2); tag = 'empties ' + colName(bc) + ', −' + bn; } else { for (let k2 = 0; k2 < bn; k2++) mark(bc, k2); tag = bn + ' ' + colName(bc) + ' → their ammo'; } }
        else if (POWERS[Ls.kind].split) tag = '3 random players';
        else { const have = tp.tubes[Ls.color].length, hits = Math.min(have, POWERS[Ls.kind].hits); if (!have) { tag = 'no ' + colName(Ls.color) + ' here'; dudT = true; } else { for (let k2 = 0; k2 < hits; k2++) mark(Ls.color, have - 1 - k2); const room = Math.max(0, Math.min(hits, CONFIG.tubeCap - p.tubes[Ls.color].length - p.inc[Ls.color])); tag = POWERS[Ls.kind].toColor ? colName(Ls.color) + ' → ' + colName(Ls.to) : '−' + hits + ' ' + colName(Ls.color) + (room ? ' · +' + room + ' for you' : ' · your tube is full'); } }
        if (tag) { const tw = (tag.length * 6.2 + 18) * u, tx2 = clamp(t.x, tw / 2 + 4, W - tw / 2 - 4), ty2 = t.y + 100 * ps; panel(lay.g3, tx2 - tw / 2, ty2 - 10 * u, tw, 20 * u, dudT ? 0.85 : 1); txt('aimtag', tag, tx2, ty2, 11 * u, { alpha: dudT ? 0.6 : 1 }); }
      }
    }
    // incoming warnings: an arrow from the sender's side, on the shield ring
    let slotN = 0;
    for (const sh of V.shots) {
      if (sh.to !== me) continue; shotPos(sh, tmp2);
      const b = L.body, d = -frontAngle(V.n, me, sh.from), r = L.shieldR + 22 * u, x = b.x + Math.cos(d) * r, y = b.y + Math.sin(d) * r;
      const col = sh.card ? CARDS[sh.card].tint : BALL_COLS[sh.color].hex, k = 0.75 + 0.5 * sh.t;
      spr(lay.s3, T.arrow, x, y, u * k, u * k, d - Math.PI / 2, 1, mixInt(col, 0xffffff, 0.25));
      g2.lineStyle({ width: 3 * u, color: col, alpha: 0.9, cap: PIXI.LINE_CAP.ROUND }); g2.moveTo(x + 19 * u * k, y); g2.arc(x, y, 19 * u * k, 0, TAU * (1 - sh.t)); g2.lineStyle(0);
      if (slotN < 3) txt('inc' + slotN++, nameOf(sh.from), clamp(x + Math.cos(d) * 30 * u, 30, W - 30), y + Math.sin(d) * 28 * u, 11 * u, { stroke: true });
    }
    // what just happened to me, stacked beside my tubes (never over the pool centre)
    const hx = L.land ? L.P[me].x - (107 * L.P[me].s + 78 * u) * hs : L.P[me].x - 62 * L.P[me].s * hs, hy0 = L.land ? L.P[me].y - 6 * u : L.P[me].y - 172 * L.P[me].s;
    for (let k = st.hits.length - 1, row = 0; k >= 0; k--, row++) {
      const h = st.hits[k]; h.t += dt; if (h.t > CONFIG.hitTextTime) { st.hits.splice(k, 1); row--; continue; }
      const a = Math.min(1, (CONFIG.hitTextTime - h.t) * 4), pop = 1 + Math.max(0, 0.15 - h.t) * 2, y = hy0 - row * 34 * u;
      panel(g3, clamp(hx - 88 * u, 4, W - 180 * u), y - 15 * u, 176 * u, 31 * u, a);
      txt('hitm' + row, h.main + (h.n > 1 ? ' ×' + h.n : ''), clamp(hx, 92 * u, W - 92 * u), y - 5 * u, 13.5 * u * pop, { alpha: a }); txt('hits' + row, h.sub, clamp(hx, 92 * u, W - 92 * u), y + 8.5 * u, 10 * u, { alpha: a, bold: false });
    }
    // labels for powered balls: on the ball I am pulling / hovering, and on my cannon
    const tb = p.target >= 0 ? V.balls[p.target] : null;
    let lb = tb, faint = false;
    if (!lb && ui.nozzle && !ui.suck) { let bd = 26 * u; for (const b of V.balls) if (b.state === POOL && isAmmo(b) && st.bv[b.id]) { const q = st.bv[b.id], d = Math.hypot(q.x - st.vp[me].nx, q.y - st.vp[me].ny); if (d < bd) { bd = d; lb = b; faint = true; } } }
    if (lb && isAmmo(lb) && lb.state === POOL && st.bv[lb.id] && !CONFIG.onlyKnock) {   // with only plain knocks there is nothing to name
      const q = st.bv[lb.id], nm = powerText(lb.kind, lb.color, lb.to, 'name'), full = p.locked && !faint && !(CONFIG.quietText && !fresh('b' + lb.kind, lb.id)), w = (full ? 150 : 96) * u, h = (full ? 34 : 20) * u;
      const x = clamp(q.x, w / 2 + 4, W - w / 2 - 4), y = Math.max(L.ins.t + h / 2 + 4, q.y - q.r - 16 * u - h / 2 - (ui.touch ? 34 * u : 0));
      panel(g3, x - w / 2, y - h / 2, w, h, faint ? 0.6 : 1);
      txt('lbn', nm, x, full ? y - 7 * u : y, 12.5 * u, { alpha: faint ? 0.75 : 1 }); if (full) txt('lbd', powerText(lb.kind, lb.color, lb.to, 'desc'), x, y + 8 * u, 9.5 * u, { bold: false });
    }
    if (p.superT > 0 && p.superT <= 5 && Math.ceil(p.superT) !== st.superSec) { st.superSec = Math.ceil(p.superT); AUDIO.play('superTick', 0.7, 0, st.superSec); } else if (p.superT > 5) st.superSec = 0;
    const Ld = loadedShot(V, p), key = loadedKey(Ld);
    if (key !== st.lastLoadedKey) { st.lastLoadedKey = key; st.cannonLabelT = CONFIG.quietText && Ld && !fresh('c' + (Ld.card || Ld.kind), key) ? 0 : CONFIG.cannonDescTime; }
    if (ui.pulling && !(CONFIG.quietText && Ld && !Ld.card && Ld.kind === 'knock')) st.cannonLabelT = Math.max(st.cannonLabelT, 0.5); else st.cannonLabelT = Math.max(0, st.cannonLabelT - dt);
    if (Ld && mc && !p.shield && !(CONFIG.onlyKnock && !Ld.card)) {   // with only plain knocks the loaded ball's colour says it all
      const nm = Ld.card ? CARDS[Ld.card].name : powerText(Ld.kind, Ld.color, Ld.to, 'name'), ds = Ld.card ? CARDS[Ld.card].desc : powerText(Ld.kind, Ld.color, Ld.to, 'desc');
      const da = clamp(st.cannonLabelT * 3, 0, 1), s = L.P[me].s, w = lerp(88, Ld.card ? 196 : 158, da) * u, h = lerp(19, 33, da) * u;
      const x = clamp(mc.x + 46 * s * hs + (hs > 0 ? w / 2 : -w / 2), w / 2 + 4, W - w / 2 - 4), y = mc.y - 58 * s;
      panel(g3, x - w / 2, y - h / 2, w, h, 0.95);
      txt('cln', nm, x, y - 7 * u * da, 12 * u); if (da > 0.05) txt('cld', ds, x, y + 8 * u, 9.2 * u, { bold: false, alpha: da });
    }
    // side-thumb buttons. Meters live on the thing they belong to.
    const B = (b, down, tint, ico, label, key) => { spr(lay.s3, down ? T.btnDown : T.btnUp, b.x, b.y + 2 * u, b.r / 48, b.r / 48, 0, 1, tint); spr(lay.s3, ico, b.x, b.y + (down ? 2 : -3) * u - 4 * u, b.r / 48 * 0.95); txt(key, label, b.x, b.y + b.r * 0.52 + (down ? 4 : 0) * u, (L.keys ? 8 : 9.5) * u); };
    const picking = ui.pick && ui.pick.active;
    if (L.suck.r > 0) B(L.suck, ui.suck, 0x9fe0d0, T.icoSuck, L.keys ? 'SPACE' : 'SUCK', 'bs');
    const mir = p.mirror > 0;
    if (picking) B(L.shield, false, 0xf2b8a8, T.icoX, 'CANCEL', 'bsh'); else B(L.shield, ui.shield, mir ? 0xeaf1fb : 0xf3dc9a, T.icoShield, L.keys ? 'SHIFT' : mir ? 'MIRROR' : 'SHIELD', 'bsh');
    const mr = L.shield.r + 5 * u, frac = mir ? p.mirror / CONFIG.mirrorTime : p.meter;   // mirror charge: a ring round the shield button
    if (CONFIG.meterPerShot > 0) { g3.lineStyle({ width: 4 * u, color: INKN, alpha: 0.18 }); g3.drawCircle(L.shield.x, L.shield.y, mr); }
    if (frac > 0.001) { g3.lineStyle({ width: 4 * u, color: mir ? 0x7f9cc4 : 0xc9a23a, alpha: 1, cap: PIXI.LINE_CAP.ROUND }); g3.moveTo(L.shield.x, L.shield.y - mr); g3.arc(L.shield.x, L.shield.y, mr, -Math.PI / 2, -Math.PI / 2 + TAU * frac); }
    g3.lineStyle(0);
    // card fan: draw pile first (fills as you earn the next draw), then the loaded card, then the hand
    const items = L.fan; items.length = 0;
    if (CONFIG.cardsOn) items.push({ kind: 'draw', tex: T.cardDeck, ready: p.draws > 0 && p.cards.length < CONFIG.maxHand });
    if (p.loaded) items.push({ kind: 'loaded', card: p.loaded, tex: T['card_' + p.loaded] });
    p.cards.forEach((c, idx) => items.push({ kind: 'card', card: c, idx, tex: T['card_' + c] }));
    const fr = 82 * u, a0 = -100, stepA = Math.min(24, 118 / Math.max(1, items.length - 1));
    items.forEach((it, j) => {
      const a = (a0 + j * stepA) * Math.PI / 180; it.x = L.shield.x + Math.cos(a) * fr * hs; it.y = L.shield.y + Math.sin(a) * fr;
      const sel = ui.pick && ui.pick.active && ui.pick.sel === j, k = (sel ? 0.98 : 0.66) * u;
      const lift = sel ? 10 * u : it.kind === 'loaded' ? 5 * u : 0;
      const al = it.kind === 'draw' && !it.ready ? 0.55 : 1;
      spr(lay.s3, it.tex, it.x, it.y - lift, k, k, (a + Math.PI / 2) * 0.35 * hs, al);
      if (it.kind === 'draw') {
        const f = it.ready ? 1 : p.credit / CONFIG.cardEarn, w = 26 * u, x0 = it.x - w / 2, y0 = it.y + 13 * u - lift;
        g3.beginFill(INKN, 0.25); g3.drawRoundedRect(x0, y0, w, 4.5 * u, 2 * u); g3.endFill(); if (f > 0) { g3.beginFill(it.ready ? 0x2f9e7a : 0x8a7fa0, 1); g3.drawRoundedRect(x0, y0, w * f, 4.5 * u, 2 * u); g3.endFill(); }
        if (it.ready) txt('drawlbl', p.draws > 1 ? 'Draw ×' + p.draws : 'Draw', it.x, it.y - 24 * u - lift, 10 * u, { stroke: true });
      }
      if (it.kind === 'loaded') txt('ldlbl', 'loaded', it.x, it.y - 26 * u - lift, 9 * u, { stroke: true });
      if (ui.keys && it.kind === 'card') txt('ck' + j, String(it.idx + 1), it.x + 12 * u, it.y + 16 * u, 9 * u, { stroke: true });
    });
    if (picking) { // the name of the highlighted card on a see-through panel, above the fan
      const it = items[ui.pick.sel], w = Math.min(W - 8, 246 * u), h = 50 * u, x = clamp(L.shield.x + (hs > 0 ? -34 * u : 34 * u - w), 4, W - w - 4), y = Math.max(L.ins.t + 4, L.shield.y - fr - 34 * u - h - 12 * u);
      panel(g3, x, y, w, h, 1);
      if (!it) { txt('pkn', 'Let go to cancel', x + w / 2, y + h / 2, 13 * u, { alpha: 0.7 }); }
      else if (it.kind === 'draw') { txt('pkn', it.ready ? 'Draw a card' : 'No draw yet', x + w / 2, y + 17 * u, 16 * u); txt('pkd', it.ready ? 'Blind. Could be a Wipeout…' : 'Fire or block ' + (CONFIG.cardEarn - p.credit) + ' more shots', x + w / 2, y + 36 * u, 10 * u, { bold: false }); }
      else { const c = CARDS[it.card]; spr(lay.s3, c.tossed ? T.mkTossed : T.mkInstant, x + 18 * u, y + 17 * u, u * 1.15);
        txt('pkn', c.name, x + 32 * u, y + 17 * u, 16 * u, { ax: 0 }); txt('pkd', it.kind === 'loaded' ? 'In the cannon — let go to take it back' : c.desc + (c.tossed ? ' · fire it' : ''), x + w / 2, y + 36 * u, 9.6 * u, { bold: false }); }
    }
    if (st.hint && CONFIG.nozzleGauge && L.portrait) { // new feel: beside the dot counter, never over it, and never at the same time as a hit message
      if (!st.hits.length) { const gw = 104 * u, w = Math.min(W - gw - 8, (st.hint.length * 6.4 + 26) * u), x0 = hs > 0 ? gw : 8, x = x0 + (W - gw - 8 - w) / 2, y = Math.min(L.cy + L.R + 4 * u, L.P[me].y - 172 * L.P[me].s - 30 * u); panel(g3, x, y, w, 24 * u, 0.95); txt('hint', st.hint, x + w / 2, y + 12 * u, Math.min(11.5 * u, (w - 14 * u) / (st.hint.length * 0.53))); }
    } else if (st.hint && !L.land && !L.portrait && W / 2 - 160 * L.P[me].s > 230 * u) { // a wide screen has empty table beside my tray: say it there, not over the balls
      const q = Math.min(u, (W / 2 - 160 * L.P[me].s) / (st.hint.length * 6.6 + 30)), w = (st.hint.length * 6.6 + 30) * q, x = clamp(hs > 0 ? L.P[me].x + 140 * L.P[me].s : L.P[me].x - 140 * L.P[me].s - w, 8, W - w - 8), y = L.P[me].y - 70 * L.P[me].s; panel(g3, x, y, w, 24 * q, 0.95); txt('hint', st.hint, x + w / 2, y + 12 * q, 11.5 * q);
    } else if (st.hint) { const w = Math.min(W - 16, (st.hint.length * 6.6 + 30) * u), x = L.land ? clamp(L.P[me].x - 40 * u * hs - w / 2, 8, W - w - 8) : clamp(Math.min(L.cx - w / 2, mc && Ld ? mc.x - 14 * u - w : 1e9), 8, W - w - 8), y = L.land ? L.P[me].y - 150 * L.P[me].s - 34 * u : Math.min(L.cy + L.R - 16 * u, L.P[me].y - 172 * L.P[me].s - 48 * u); panel(g3, x, y, w, 24 * u, 0.95); txt('hint', st.hint, x + w / 2, y + 12 * u, 11.5 * u); }
  }

  /* played cards get their moment: the card lands off-centre with who played it; a global one swells the border once */
  function drawBanners(dt) {
    const b = st.banners[0], g3 = lay.g3, W = L.W, H = L.H, u = L.u; amplify(dt); if (!b) { globalStrip(); return; }
    b.t += dt; const C = CONFIG, dur = b.global ? C.globalStay : C.cardStay; if (b.t > dur) { st.banners.shift(); return; }
    const c = CARDS[b.card], e = Math.min(1, b.t / C.cardLand), ease = 1 - (1 - e) * (1 - e), out = clamp((dur - b.t) / 0.28, 0, 1);
    const boomAt = C.cardLand + C.globalWindup, wind = b.global ? clamp((b.t - C.cardLand) / C.globalWindup, 0, 1) : 0, after = b.global ? Math.max(0, b.t - boomAt) : 0;
    const tx = clamp(L.cx - 16 * u, 104 * u, W - 136 * u), ty = L.cy - L.R + 30 * u;
    if (b.global && !b.boom && b.t >= boomAt) { b.boom = true; st.release = st.held; st.held = []; if (!st.win) { st.amp = { t: 0, mine: b.who === st.me, col: c.tint, x: tx - 78 * u, y: ty }; if (b.who === st.me || st.me >= 0) buzz(b.who === st.me ? [50, 40, 110] : [40]); } }
    // big = how far the amplified size has sprung out: overshoots a little, then settles
    const big = b.boom ? (st.reduced ? 1 : 1 - Math.exp(-9 * after) * Math.cos(after * 17)) : 0, tr = wind > 0 && !b.boom && !st.reduced ? wind * 2.4 * u : 0;
    const sx = lerp(L.P[b.who] ? L.P[b.who].x : W / 2, tx - 78 * u, ease) + Math.sin(b.t * 95) * tr, sy = lerp(L.P[b.who] ? L.P[b.who].y : H, ty, ease) - Math.sin(e * Math.PI) * 40 * u + Math.cos(b.t * 83) * tr;
    const k = u * (1 + (1 - e) * 0.6) * (1 - wind * 0.12 * (b.boom ? 0 : 1) + big * 0.5);
    const pw = (232 + 22 * big) * u, ph = (44 + 16 * big) * u; panel(g3, tx - (100 + 11 * big) * u, ty - ph / 2, pw, ph, out * ease);
    if (after > 0 && after < 0.6 && !st.reduced) for (let q = 0; q < 2; q++) { const f = clamp((after - q * 0.1) / 0.5, 0, 1); if (f > 0 && f < 1) { g3.lineStyle((1 - f) * 9 * u, c.tint, (1 - f) * 0.9); g3.drawCircle(tx - 78 * u, ty, (20 + f * Math.max(W, H) * 0.55)); g3.lineStyle(0); } }   // its effect rolling out over the whole table
    spr(lay.top, T['card_' + b.card], sx - big * 10 * u, sy, k, k * (st.reduced ? 1 : Math.cos((1 - ease) * 6)), -0.2 + (1 - ease) * 3, out);
    if (b.boom) {
      const p = 1 + (st.reduced ? 0 : 0.35 * Math.exp(-7 * after));
      txt('bnm', c.name + ' goes GLOBAL!', tx + 38 * u, ty - 9 * u, Math.min(16, 158 / ((c.name.length + 13) * 0.6)) * u * p, { alpha: out, color: 0x9a3324 });
      txt('bns', c.globalDesc, tx + 38 * u, ty + 8 * u, 10 * u, { alpha: out }); txt('bnw', 'from ' + nameOf(b.who), tx + 38 * u, ty + 21 * u, 8.6 * u, { alpha: out * 0.85, bold: false });
    } else {
      txt('bnm', c.name + '!', tx + 22 * u, ty - 7 * u, 15 * u, { alpha: out * ease });
      txt('bns', 'from ' + nameOf(b.who), tx + 22 * u, ty + 10 * u, 9.6 * u, { alpha: out * ease, bold: false });
    }
    if (b.boom) { // one smooth swell and fade round the screen edge, in the card's own style
      const a = Math.sin(Math.pow(clamp(after / (dur - boomAt), 0, 1), 0.6) * Math.PI) * 0.9, w = 15 * u * (st.reduced ? 0.6 : 1), col = c.tint, sl = st.reduced ? 0 : b.t * 160;
      g3.beginFill(col, a * 0.5); g3.drawRect(0, 0, W, w); g3.drawRect(0, H - w, W, w); g3.drawRect(0, w, w, H - 2 * w); g3.drawRect(W - w, w, w, H - 2 * w); g3.endFill();
      g3.beginFill(0xffffff, a * 0.55);
      if (b.card === 'shuffle') for (let x = -80; x < W + 80; x += 80) { g3.drawRect(x + sl % 80, 0, 34, w); g3.drawRect(x + 80 - sl % 80, H - w, 34, w); }       // two bands sliding opposite ways
      else if (b.card === 'wipeout') { const d = (after / (dur - boomAt)) * W * 0.5; for (const s of [-1, 1]) { g3.drawRect(W / 2 + s * d - 20, 0, 40, w); g3.drawRect(W / 2 + s * d - 20, H - w, 40, w); } }  // dust sweeping outward
      else for (let x = -60; x < W + 60; x += 60) { g3.drawCircle(x + sl % 60, w / 2, w * 0.36); g3.drawCircle(x + 60 - sl % 60, H - w / 2, w * 0.36); }               // the power running round the edge
      g3.endFill();
    }
  }
  /* the burst when a card goes global: one flash that fades (never repeats) and a short shake with a small zoom kick; strongest for whoever played it */
  function amplify(dt) {
    const A = st.amp, C = CONFIG, S = app.stage; if (!A) return;
    A.t += dt; const f = clamp(A.t / 0.42, 0, 1), s = clamp(A.t / C.globalShakeTime, 0, 1);
    if (f < 1) { const a = C.globalFlash * (A.mine ? 1 : 0.7) * (st.reduced ? 0.35 : 1) * (1 - f) * (1 - f); lay.g3.beginFill(0xfffaf0, a); lay.g3.drawRect(-40, -40, L.W + 80, L.H + 80); lay.g3.endFill(); lay.g3.beginFill(A.col, a * 0.45); lay.g3.drawRect(-40, -40, L.W + 80, L.H + 80); lay.g3.endFill(); }
    if (s >= 1 || st.reduced) { S.position.set(0, 0); S.scale.set(1); if (f >= 1) st.amp = null; return; }
    const d = (1 - s) * (1 - s), amp = (A.mine ? C.globalShake : C.globalShakeOthers) * L.u * d, z = 1 + (A.mine ? 0.045 : 0.03) * d;   // the zoom also hides the table's edge while it shakes
    S.scale.set(z); S.position.set(L.W / 2 * (1 - z) + Math.sin(A.t * 71) * amp, L.H / 2 * (1 - z) + Math.cos(A.t * 57 + 0.6) * amp * 0.8);
  }
  function drawMinis(dt) { // someone else played a card: a small tag on their own station says what, and nothing else moves
    for (let k = st.minis.length - 1; k >= 0; k--) {
      const m = st.minis[k]; m.t += dt; if (m.t > 1.8 || !L.P[m.who]) { st.minis.splice(k, 1); continue; }
      const P = L.P[m.who], u = L.u, e = Math.min(1, m.t / 0.22), a = clamp((1.8 - m.t) / 0.3, 0, 1), nm = (P.me ? (m.text ? 'You: ' : '') : nameOf(m.who) + ' · ') + (m.text || CARDS[m.card].name), w0 = (nm.length * 6.4 + 34) * u, y = P.me ? P.y + 27 * P.s : Math.max(L.ins.t + 13 * u, P.y - 100 * P.s - 8 * u) + (1 - e) * 10 * u, x = P.me ? P.x - 45 * P.s * L.hs : clamp(P.x, w0 / 2 + 4, L.W - w0 / 2 - 4 - (y < L.ins.t + 54 * u ? 98 * u : 0));
      const w = (nm.length * 6.4 + (m.card ? 34 : 16)) * u; panel(lay.g3, x - w / 2, y - 11 * u, w, 22 * u, a * 0.95);
      if (m.card) spr(lay.s3, T['card_' + m.card], x - w / 2 + 12 * u, y, 0.36 * u * (1 + (1 - e) * 0.5), undefined, -0.1, a); txt('mini' + k, nm, x + (m.card ? 9 : 0) * u, y, 10.5 * u, { alpha: a, color: m.card ? INKN : 0x9a3324 });
    }
  }
  function globalStrip() { // while a global effect runs, a thin strip stays at the edge and shrinks with the time left
    let n = 0, t = 0, kind = null; for (const p of V.players) if (p.superT > 0) { n++; t = Math.max(t, p.superT); kind = p.superKind; }
    if (n < V.n || n < 2 || !kind) return;
    const w = L.W * t / CONFIG.superTime;
    if (T.strip && PIXI.TilingSprite) { if (!stripSpr) { stripSpr = new PIXI.TilingSprite(T.strip('supercharge'), 64, 32); stripSpr.tileScale.set(0.5); lay.top.addChild(stripSpr); } stripSpr.width = w; stripSpr.height = 16; stripSpr.position.set((L.W - w) / 2, 0); stripSpr.visible = true; return; }
    lay.g3.beginFill(POWERS[kind].tint, 0.9); lay.g3.drawRect((L.W - w) / 2, 0, w, 4 * L.u); lay.g3.endFill();
  }

  return { init, reset, render, say, tap, state: st, get L() { return L; }, s2w, w2s, phiOfPsi, psiOf, bodyAt, cannonAt, dockAt, get tex() { return T; }, get app() { return app; } };
})();
