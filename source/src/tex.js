/* ============================================================
   6. ART — every texture is baked once on a 2D canvas (soft gradients, one light from the top-left),
   then drawn as sprites, so there are no per-frame filters or blurs.
   Direction: "tin toys on a workbench" — warm cream table, enamel-painted toys, plum ink outlines,
   steel / iron / mint enamel for the three shell materials. Shadows always fall down-right.
   Conventions: anything with a direction points UP in its texture (cannon, nozzle, split shell, claw);
   the incoming arrow points DOWN. Every texture carries t.ax / t.ay (its anchor) and t.cv (its canvas).
   ============================================================ */
const INK = '#2c2637';
const BALL_COLS = [
  { hex: 0xee5a3a, base: '#ee5a3a', dark: '#a82f17', light: '#ffc7b0', deep: 0xc2401f, name: 'red',    sym: '#fff4e8', symEdge: '#8f2410' },
  { hex: 0x2f7ddb, base: '#2f7ddb', dark: '#164a96', light: '#acd4ff', deep: 0x1b5cb3, name: 'blue',   sym: '#f2f8ff', symEdge: '#113b7c' },
  { hex: 0xf7c535, base: '#f7c535', dark: '#b47e06', light: '#fff3bd', deep: 0xcf9512, name: 'yellow', sym: '#6e4700', symEdge: '#fff0a8' },
];
const PLAYER_HUES = ['#a98be8', '#6fcfa8', '#f29ac2', '#929bb0', '#b9d86a', '#b98b68', '#7ed0e0', '#f1e7d4'];
function shade(hex, f) { // f<0 darker, f>0 lighter
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255; const t = f < 0 ? 0 : 255, a = Math.abs(f);
  r = Math.round(r + (t - r) * a); g = Math.round(g + (t - g) * a); b = Math.round(b + (t - b) * a);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}
const hexInt = s => parseInt(s.slice(1), 16);
function mixInt(a, b, t) {
  const r = (a >> 16) + (((b >> 16) - (a >> 16)) * t), g = ((a >> 8) & 255) + ((((b >> 8) & 255) - ((a >> 8) & 255)) * t), bl = (a & 255) + (((b & 255) - (a & 255)) * t);
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl);
}
function rr(x, X, Y, w, h, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); }
function circ(x, cx, cy, r) { x.beginPath(); x.arc(cx, cy, r, 0, TAU); }
const inkA = a => 'rgba(44,38,55,' + a + ')';
const SHADOW = a => 'rgba(34,22,40,' + a + ')';
/* horizontal gradient for an upright cylinder lit from the top-left */
function cylGrad(x, x0, x1, body) {
  const g = x.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, shade(body, -0.32)); g.addColorStop(0.26, shade(body, 0.5)); g.addColorStop(0.58, body); g.addColorStop(1, shade(body, -0.46));
  return g;
}
/* several overlapping pieces drawn as ONE solid object: outline everything, then fill everything */
function solid(x, pieces, fill, lw, edge) {
  x.lineJoin = 'round'; x.lineCap = 'round'; x.lineWidth = (lw || 2) * 2; x.strokeStyle = edge || INK;
  for (const p of pieces) { p(); x.stroke(); }
  x.fillStyle = fill; for (const p of pieces) { p(); x.fill(); }
}

/* a shaded sphere: used for game balls, player balls in the lobby, and knobs */
function drawSphere(x, cx, cy, r, base, dark, light) {
  const g = x.createRadialGradient(cx - r * 0.36, cy - r * 0.4, r * 0.06, cx - r * 0.08, cy - r * 0.06, r * 1.1);
  g.addColorStop(0, light); g.addColorStop(0.4, base); g.addColorStop(1, dark);
  circ(x, cx, cy, r); x.fillStyle = g; x.fill();
  const s = x.createRadialGradient(cx - r * 0.3, cy - r * 0.34, r * 0.72, cx - r * 0.12, cy - r * 0.14, r * 1.2); // core shadow hugging the lower-right edge
  s.addColorStop(0, 'rgba(30,14,40,0)'); s.addColorStop(1, 'rgba(30,14,40,0.3)');
  x.fillStyle = s; x.fill();
  x.lineWidth = Math.max(1, r * 0.1); x.strokeStyle = 'rgba(44,38,55,0.86)'; x.stroke();
  const b = x.createRadialGradient(cx + r * 0.34, cy + r * 0.48, 0, cx + r * 0.34, cy + r * 0.48, r * 0.62); // bounced light underneath
  b.addColorStop(0, 'rgba(255,255,255,0.2)'); b.addColorStop(1, 'rgba(255,255,255,0)');
  circ(x, cx, cy, r * 0.93); x.fillStyle = b; x.fill();
}
function drawGloss(x, cx, cy, r) {
  x.save(); x.translate(cx - r * 0.42, cy - r * 0.48); x.rotate(-0.72); x.beginPath(); x.ellipse(0, 0, r * 0.25, r * 0.13, 0, 0, TAU);
  x.fillStyle = 'rgba(255,255,255,0.86)'; x.fill(); x.restore();
  circ(x, cx - r * 0.62, cy - r * 0.16, r * 0.055); x.fillStyle = 'rgba(255,255,255,0.6)'; x.fill();
}
/* colour-blind symbols: 0 = dot, 1 = bar, 2 = ring */
function drawSym(x, c, cx, cy, r, col) {
  x.fillStyle = col; x.strokeStyle = col;
  if (c === 0) { circ(x, cx, cy, r * 0.62); x.fill(); }
  else if (c === 1) { rr(x, cx - r * 1.05, cy - r * 0.34, r * 2.1, r * 0.68, r * 0.3); x.fill(); }
  else { circ(x, cx, cy, r * 0.7); x.lineWidth = r * 0.44; x.stroke(); }
}
/* the symbol as an inlay pressed into the ball: a soft edge underneath, then the mark */
function drawInlay(x, c, cx, cy, r) {
  const C = BALL_COLS[c];
  drawSym(x, c, cx + r * 0.1, cy + r * 0.13, r * 1.06, 'rgba(40,20,30,0.3)');
  drawSym(x, c, cx, cy, r, C.sym);
}
function metalBar(x, path, w, dark, mid, hi) { // a bar with real thickness: dark edge, body, highlight
  x.lineCap = 'round'; x.lineJoin = 'round';
  x.strokeStyle = dark; x.lineWidth = w; path(0, 0.5); x.stroke();
  x.strokeStyle = mid; x.lineWidth = w * 0.62; path(0, 0); x.stroke();
  x.strokeStyle = hi; x.lineWidth = w * 0.22; path(-w * 0.14, -w * 0.14); x.stroke();
}
function rivet(x, cx, cy, r, dark, hi) { circ(x, cx + r * 0.2, cy + r * 0.25, r * 1.15); x.fillStyle = dark; x.fill(); circ(x, cx, cy, r); x.fillStyle = hi; x.fill(); circ(x, cx - r * 0.3, cy - r * 0.3, r * 0.38); x.fillStyle = 'rgba(255,255,255,0.75)'; x.fill(); }

/* ---- shells. Each is an overlay on a ball of radius 18 centred in a 48 box; ball colour shows through. ---- */
const SHELLS = {
  cage(x) { // normal ammo: light, open, bright steel grate — a rim hoop and four evenly spaced bars
    const c = 24, r = 18.7, D = '#3f4858', M = '#e3e9f0', H = '#ffffff';
    const bars = [];
    for (const s of [-1, 1]) {
      bars.push((ox, oy) => { x.beginPath(); x.moveTo(c + s * 5.6 + ox, c - 17.6 + oy); x.quadraticCurveTo(c + s * 8.2 + ox, c + oy, c + s * 5.6 + ox, c + 17.6 + oy); });
      bars.push((ox, oy) => { x.beginPath(); x.moveTo(c - 17.6 + ox, c + s * 5.6 + oy); x.quadraticCurveTo(c + ox, c + s * 8.2 + oy, c + 17.6 + ox, c + s * 5.6 + oy); });
    }
    x.save(); circ(x, c, c, r - 0.6); x.clip();
    x.strokeStyle = 'rgba(30,16,40,0.3)'; x.lineWidth = 2.6; x.lineCap = 'round';            // the bars' shadow on the ball
    for (const b of bars) { b(1.3, 1.7); x.stroke(); }
    circ(x, c + 1, c + 1.4, r - 2.6); x.lineWidth = 2.4; x.stroke();
    for (const b of bars) metalBar(x, b, 3, D, M, H);
    x.restore();
    metalBar(x, (ox, oy) => { circ(x, c + ox * 0.4, c + oy * 0.4, r - 0.4); }, 3.6, D, M, H);
    for (const s of [-1, 1]) for (const t of [-1, 1]) { circ(x, c + s * 7, c + t * 7, 1.5); x.fillStyle = D; x.fill(); circ(x, c + s * 7 - 0.3, c + t * 7 - 0.3, 0.9); x.fillStyle = H; x.fill(); }
  },
  bands(x) { // heavy: a dark iron helmet — two thick riveted bands, closed except for a visor slot over the symbol
    const c = 24, r = 18.9;
    const slotTop = () => { x.moveTo(c - r - 2, c - 4.2); x.quadraticCurveTo(c, c - 10.4, c + r + 2, c - 4.2); };
    const slotBot = () => { x.moveTo(c + r + 2, c + 4.2); x.quadraticCurveTo(c, c + 10.4, c - r - 2, c + 4.2); };
    x.save(); circ(x, c, c, r); x.clip();
    const sh = x.createLinearGradient(0, c - 9, 0, c - 1); sh.addColorStop(0, 'rgba(20,10,30,0.5)'); sh.addColorStop(1, 'rgba(20,10,30,0)');   // upper band's shadow on the ball
    x.fillStyle = sh; x.fillRect(0, c - 10, 48, 10);
    const iron = x.createLinearGradient(8, 4, 40, 44); iron.addColorStop(0, '#8a93a3'); iron.addColorStop(0.3, '#555c69'); iron.addColorStop(0.7, '#383d47'); iron.addColorStop(1, '#1e2128');
    x.fillStyle = iron;
    x.beginPath(); slotTop(); x.lineTo(c + r + 2, 0); x.lineTo(c - r - 2, 0); x.closePath(); x.fill();
    x.beginPath(); slotBot(); x.lineTo(c - r - 2, 48); x.lineTo(c + r + 2, 48); x.closePath(); x.fill();
    x.lineCap = 'round';
    x.strokeStyle = '#15171c'; x.lineWidth = 1.5; x.beginPath(); slotTop(); x.stroke(); x.beginPath(); slotBot(); x.stroke();
    x.strokeStyle = 'rgba(190,200,215,0.75)'; x.lineWidth = 1; x.beginPath(); x.moveTo(c - r, c + 5.6); x.quadraticCurveTo(c, c + 11.8, c + r, c + 5.6); x.stroke();   // lit lip of the lower band
    x.strokeStyle = '#15171c'; x.lineWidth = 1.3;                                                                                   // seams: each cap is two plates
    x.beginPath(); x.moveTo(c - r, c - 11.5); x.quadraticCurveTo(c, c - 16.5, c + r, c - 11.5); x.stroke();
    x.beginPath(); x.moveTo(c - r, c + 11.5); x.quadraticCurveTo(c, c + 16.5, c + r, c + 11.5); x.stroke();
    x.strokeStyle = 'rgba(170,180,196,0.5)'; x.lineWidth = 0.8;
    x.beginPath(); x.moveTo(c - r, c - 10.4); x.quadraticCurveTo(c, c - 15.4, c + r, c - 10.4); x.stroke();
    x.beginPath(); x.moveTo(c - r, c + 12.6); x.quadraticCurveTo(c, c + 17.6, c + r, c + 12.6); x.stroke();
    for (const s of [-1, 1]) for (const dx of [-10.5, -3.6, 3.6, 10.5]) rivet(x, c + dx, c + s * (11.3 - Math.abs(dx) * 0.19), 1.35, '#121317', '#aab3c2');
    x.restore();
    circ(x, c, c, r - 1.5); x.lineWidth = 4.2; x.strokeStyle = '#2b3038'; x.stroke();                  // thick iron rim, all the way round
    x.beginPath(); x.arc(c, c, r - 1.5, Math.PI * 0.95, Math.PI * 1.65); x.lineWidth = 1.5; x.strokeStyle = 'rgba(175,186,202,0.85)'; x.stroke();
    circ(x, c, c, r + 0.5); x.lineWidth = 1.3; x.strokeStyle = '#121317'; x.stroke();
  },
  segments(x) { // split: front is UP. Solid cup at the back, opening at once into three gaps that widen to the front, between tapering prongs
    const c = 24, r = 18.8, body = '#cdeedd';
    const cup = () => { x.beginPath(); x.arc(c, c, r, 0.2, Math.PI - 0.2); x.quadraticCurveTo(c, c + 9, c + r * Math.cos(0.2), c + r * Math.sin(0.2)); x.closePath(); };
    const prong = (bx, wb, tx, ty, wt) => () => { x.beginPath(); x.moveTo(bx - wb, c + 9); x.lineTo(tx - wt, ty); x.arc(tx, ty, wt, Math.PI, 0); x.lineTo(bx + wb, c + 9); x.closePath(); };
    const hook = s => () => { x.beginPath(); x.arc(c, c, r, s > 0 ? 0.3 : Math.PI - 0.3, s > 0 ? -0.72 : Math.PI + 0.72, s > 0); x.quadraticCurveTo(c + s * 15.4, c - 4, c + s * 11.6, c + 6.5); x.closePath(); };
    const pieces = [cup, hook(1), hook(-1), prong(c - 6.6, 3.1, c - 9, c - 13.4, 1.25), prong(c + 6.6, 3.1, c + 9, c - 13.4, 1.25)];
    x.save(); x.translate(1.2, 1.8); x.globalAlpha = 0.28; x.fillStyle = '#20102c';                 // shadow on the ball
    x.save(); circ(x, c - 1.2, c - 1.8, 17.6); x.clip(); for (const p of pieces) { p(); x.fill(); } x.restore(); x.restore();
    const g = x.createLinearGradient(8, 6, 40, 44); g.addColorStop(0, '#ffffff'); g.addColorStop(0.3, body); g.addColorStop(0.75, '#8fcbb0'); g.addColorStop(1, '#4f9479');
    solid(x, pieces, g, 1.1, '#23423a');
    x.strokeStyle = 'rgba(255,255,255,0.9)'; x.lineWidth = 1; x.lineCap = 'round';
    for (const s of [-1, 1]) { x.beginPath(); x.moveTo(c + s * 7.1 - 1, c + 6); x.lineTo(c + s * 9 - 0.7, c - 12); x.stroke(); }
    x.beginPath(); x.arc(c, c, r - 2, Math.PI * 0.72, Math.PI * 0.98); x.stroke();
    x.strokeStyle = 'rgba(35,66,58,0.55)'; x.lineWidth = 1.1; x.beginPath(); x.arc(c, c, r - 3.4, 0.45, Math.PI - 0.45); x.stroke();   // a rolled lip round the cup
    rivet(x, c, c + 13.4, 1.6, '#23423a', '#eafff6');
  },
};
function drawSwapShell(x, from, to, p) { // colour change: FROM body, TO cap, raised arrow from one to the other, both symbols
  if (p === undefined) p = 1;
  const c = 24, r = 18, F = BALL_COLS[from], T = BALL_COLS[to];
  drawSphere(x, c, c, r, F.base, F.dark, F.light);                                   // re-draw the body so the centre symbol can move aside
  const seam = c + 20 - 21 * p;                                                          // the cap slides on from the right as the shell forms
  const edge = (o) => { x.moveTo(seam + 3 + o, c - 20); x.quadraticCurveTo(seam - 4.5 + o, c, seam + 3 + o, c + 20); };
  x.save(); circ(x, c, c, r - 0.9); x.clip();
  const sh = x.createLinearGradient(seam - 5, 0, seam + 1, 0); sh.addColorStop(0, 'rgba(30,14,40,0)'); sh.addColorStop(1, 'rgba(30,14,40,0.38)');
  x.fillStyle = sh; x.fillRect(seam - 6, 0, 8, 48);
  x.save(); x.beginPath(); edge(0); x.lineTo(48, 48); x.lineTo(48, 0); x.closePath(); x.clip();
  drawSphere(x, c, c, r + 0.4, T.base, T.dark, T.light); x.restore();
  x.lineCap = 'round'; x.strokeStyle = shade(T.dark, -0.45); x.lineWidth = 1.5; x.beginPath(); edge(0); x.stroke();
  x.strokeStyle = 'rgba(255,255,255,0.7)'; x.lineWidth = 1; x.beginPath(); edge(1.5); x.stroke();
  drawInlay(x, from, c - 9.6, c + 7, 4.5);
  if (p > 0.7) drawInlay(x, to, c + 10, c + 7, 4.5);
  x.restore();
  if (p > 0.7) {
    x.save(); x.translate(c, c - 6.5); x.shadowColor = 'rgba(30,14,40,0.6)'; x.shadowBlur = 2.2; x.shadowOffsetX = 1.1; x.shadowOffsetY = 1.6;
    x.beginPath(); x.moveTo(-11, -2.7); x.lineTo(2.5, -2.7); x.lineTo(2.5, -7.2); x.lineTo(12, 0); x.lineTo(2.5, 7.2); x.lineTo(2.5, 2.7); x.lineTo(-11, 2.7); x.closePath();
    const ag = x.createLinearGradient(0, -7, 0, 7); ag.addColorStop(0, '#ffffff'); ag.addColorStop(1, '#e6dcc8');
    x.fillStyle = ag; x.fill(); x.shadowColor = 'transparent'; x.lineWidth = 1.3; x.lineJoin = 'round'; x.strokeStyle = INK; x.stroke(); x.restore();
  }
  drawGloss(x, c, c, r);
  circ(x, c, c, r); x.lineWidth = 1.8; x.strokeStyle = 'rgba(44,38,55,0.86)'; x.stroke();
}
/* a shell part-way through forming: it closes in from the rim (p = 0..1) */
function drawShellStage(x, key, p) {
  if (key.indexOf('swap_') === 0) { const q = key.split('_'); return drawSwapShell(x, +q[1], +q[2], p); }
  if (p < 1) { x.beginPath(); x.rect(0, 0, 48, 48); x.arc(24, 24, 20 * (1 - p), 0, TAU, true); x.clip('evenodd'); }
  (SHELLS[key] || SHELLS.segments)(x);
}

/* ---- card icons (drawn in a ~30 box centred on 0,0), one silhouette each ---- */
function iconArrowHead(x, tx, ty, ang, s, fill) { x.save(); x.translate(tx, ty); x.rotate(ang); x.beginPath(); x.moveTo(s, 0); x.lineTo(-s * 0.7, -s * 0.95); x.lineTo(-s * 0.7, s * 0.95); x.closePath(); x.fillStyle = fill; x.fill(); x.lineWidth = 1.2; x.lineJoin = 'round'; x.strokeStyle = INK; x.stroke(); x.restore(); }
const CARD_ICONS = {
  backfire(x) { // a tube with an arrow curling back out of it
    const g = x.createLinearGradient(-12, 0, 0, 0); g.addColorStop(0, '#cfd6de'); g.addColorStop(0.35, '#ffffff'); g.addColorStop(1, '#b9c2cd');
    rr(x, -12.5, -5, 11.5, 19, 5.5); x.fillStyle = g; x.fill(); x.lineWidth = 2.2; x.strokeStyle = INK; x.stroke();
    x.lineCap = 'round'; x.beginPath(); x.moveTo(-6.7, 3); x.lineTo(-6.7, -3); x.bezierCurveTo(-6.7, -17, 9, -17, 8.2, -1.5);
    x.lineWidth = 6.2; x.strokeStyle = INK; x.stroke(); x.lineWidth = 3.8; x.strokeStyle = '#ee7a2e'; x.stroke();
    iconArrowHead(x, 8, 6.2, Math.PI / 2, 6.6, '#ee7a2e');
  },
  claw(x) { // a claw gripping a ball
    drawSphere(x, 0, 6.5, 6.6, '#b9a2f0', '#6a4fc0', '#efe8ff');
    x.lineCap = 'round'; x.lineJoin = 'round';
    const arms = () => { x.beginPath(); x.moveTo(0, -14.5); x.lineTo(0, -9); for (const s of [-1, 1]) { x.moveTo(0, -9); x.quadraticCurveTo(s * 14.5, -9.5, s * 11, 5); x.lineTo(s * 6.6, 10.5); } };
    arms(); x.lineWidth = 5.6; x.strokeStyle = INK; x.stroke(); arms(); x.lineWidth = 2.6; x.strokeStyle = '#d7dee8'; x.stroke();
    circ(x, 0, -9, 3); x.fillStyle = '#d7dee8'; x.fill(); x.lineWidth = 1.5; x.strokeStyle = INK; x.stroke();
  },
  rays(x) { // one ball with rays bursting outward
    x.lineCap = 'round';
    const rays = () => { x.beginPath(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + TAU / 16, l = i % 2 ? 13 : 15.5; x.moveTo(Math.cos(a) * 10.2, Math.sin(a) * 10.2); x.lineTo(Math.cos(a) * l, Math.sin(a) * l); } };
    rays(); x.lineWidth = 5; x.strokeStyle = INK; x.stroke(); rays(); x.lineWidth = 2.6; x.strokeStyle = '#3fc2a6'; x.stroke();
    drawSphere(x, 0, 0, 7, '#4fc9b0', '#1f8f78', '#e6fff8'); drawGloss(x, 0, 0, 7);
  },
  cross(x) { // two crossing arrows
    x.lineCap = 'round'; x.lineJoin = 'round';
    for (const s of [1, -1]) {
      const col = s > 0 ? '#8e8499' : '#eab92c';
      const path = () => { x.beginPath(); x.moveTo(-13, s * 7.5); x.bezierCurveTo(-3, s * 7.5, -1, -s * 7.5, 7, -s * 7.5); };
      path(); x.lineWidth = 6.2; x.strokeStyle = INK; x.stroke(); path(); x.lineWidth = 3.8; x.strokeStyle = col; x.stroke();
      iconArrowHead(x, 10, -s * 7.5, 0, 5.6, col);
    }
  },
  spark(x) { // supercharge: a nozzle with a spark at its mouth
    const g = x.createLinearGradient(-12, 0, 6, 0); g.addColorStop(0, '#c4c9d2'); g.addColorStop(0.35, '#ffffff'); g.addColorStop(1, '#aab1bd');
    x.beginPath(); x.moveTo(-14, -4); x.lineTo(4, -4); x.quadraticCurveTo(2.5, 4, -1.5, 7.5); x.lineTo(-1.5, 14); x.lineTo(-8.5, 14); x.lineTo(-8.5, 7.5); x.quadraticCurveTo(-12.5, 4, -14, -4); x.closePath();
    x.fillStyle = g; x.fill(); x.lineWidth = 2.2; x.lineJoin = 'round'; x.strokeStyle = INK; x.stroke();
    x.beginPath(); x.ellipse(-5, -4, 9, 2.6, 0, 0, TAU); x.fillStyle = '#3a3346'; x.fill(); x.stroke();
    x.save(); x.translate(8.5, -8.5); x.beginPath(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8 - Math.PI / 2, r = i % 2 ? 2.3 : 7.6; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.closePath();
    x.fillStyle = '#ffd23e'; x.fill(); x.lineWidth = 1.5; x.strokeStyle = INK; x.stroke(); x.restore();
  },
  dust(x) { // an empty tube with a puff of dust
    rr(x, -6.5, -3, 13, 18, 6.5); x.fillStyle = 'rgba(255,255,255,0.75)'; x.fill(); x.lineWidth = 2.2; x.strokeStyle = INK; x.stroke();
    rr(x, -3.6, 1.5, 2.2, 8, 1.1); x.fillStyle = 'rgba(44,38,55,0.22)'; x.fill();
    const blobs = [[-8.5, -8, 4.6], [8.5, -8, 4.6], [0, -11, 6], [-4, -6.5, 3.4], [4.5, -6.5, 3.4]];
    x.beginPath(); for (const [dx, dy, r] of blobs) { x.moveTo(dx + r, dy); x.arc(dx, dy, r, 0, TAU); } x.lineWidth = 3.2; x.strokeStyle = INK; x.stroke();
    x.fillStyle = '#c9c1d1'; for (const [dx, dy, r] of blobs) { circ(x, dx, dy, r); x.fill(); }
    x.fillStyle = 'rgba(255,255,255,0.7)'; circ(x, -1.5, -12.5, 2.3); x.fill(); circ(x, -9.5, -9.2, 1.5); x.fill();
  },
  deck(x) { x.font = '900 22px ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = INK; x.fillText('?', 0, 1); },
};
CARD_ICONS.supercharge = CARD_ICONS.nozzle = CARD_ICONS.plus = CARD_ICONS.spark;   // whichever name the card table uses
/* marker: does this card go on the cannon (tossed) or act at once (instant)? Different shapes, not just colours. */
function drawMarker(x, tossed, s) {
  x.save(); x.scale(s, s); x.fillStyle = INK; x.strokeStyle = INK;
  if (tossed) { x.save(); x.rotate(-0.35); rr(x, -5.5, -2.9, 10.5, 5.8, 1.6); x.fill(); rr(x, 3.6, -3.9, 3.4, 7.8, 1); x.fill(); x.restore(); circ(x, -2.6, 3.6, 3.3); x.fill(); circ(x, -2.6, 3.6, 1.2); x.fillStyle = '#fff'; x.fill(); }
  else { x.beginPath(); for (let i = 0; i < 12; i++) { const a = i * TAU / 12, r = i % 2 ? 2.7 : 6.6; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.closePath(); x.fill(); }
  x.restore();
}

/* ---- cannon skins. Canvas 64 x 96, pointing up, pivot (chamber centre) at 32,66. ---- */
function drawCannon(x, skin, a, b) {
  if (skin === 'prongs') skin = 'segments';   // POWERS.split.shell
  const cx = 32, cy = 66, bot = cy - 9;
  let body = '#d9ceb7', bw = 13, top = 13, flare = 0;
  if (skin === 'cage') body = '#c6ced8';
  if (skin === 'segments') body = '#c9ecd9';
  if (skin === 'bands') { body = '#565d6a'; bw = 16.5; top = 27; }
  if (skin === 'soot') { body = '#e2803c'; flare = 7; top = 15; }
  if (skin === 'claw') { body = '#9a7be0'; top = 25; }
  if (skin === 'swap') body = BALL_COLS[a].base;
  const barrel = () => { x.beginPath(); x.moveTo(cx - bw - flare, top); x.lineTo(cx + bw + flare, top); x.quadraticCurveTo(cx + bw + flare * 0.2, top + 9, cx + bw, top + 22); x.lineTo(cx + bw, bot); x.lineTo(cx - bw, bot); x.lineTo(cx - bw, top + 22); x.quadraticCurveTo(cx - bw - flare * 0.2, top + 9, cx - bw - flare, top); x.closePath(); };
  // prongs of the split muzzle: outer pair lean outward, inner pair taper to points
  const base = top + 25;
  const tine = (bx, wb, tx, wt) => () => { x.beginPath(); x.moveTo(bx - wb, base + 3); x.lineTo(tx - wt, top - 3); x.arc(tx, top - 3, wt, Math.PI, 0); x.lineTo(bx + wb, base + 3); x.closePath(); };
  const block = () => { rr(x, cx - bw, base, bw * 2, bot - base, 2); };
  const tines = [block, tine(cx - bw + 3, 3, cx - bw - 1.5, 1.7), tine(cx + bw - 3, 3, cx + bw + 1.5, 1.7), tine(cx - 4.4, 3, cx - 5.4, 1.5), tine(cx + 4.4, 3, cx + 5.4, 1.5)];
  const shape = skin === 'segments' ? () => { x.beginPath(); for (const t of tines) { t(); } } : barrel;
  // contact shadows
  x.fillStyle = SHADOW(0.2); x.beginPath(); x.ellipse(cx + 3.5, cy + 5.5, 24.5, 23, 0, 0, TAU); x.fill();
  x.save(); x.translate(3.5, 3.5); x.fillStyle = SHADOW(0.2); if (skin === 'segments') { for (const t of tines) { t(); x.fill(); } } else { barrel(); x.fill(); } x.restore();

  if (skin === 'segments') {
    solid(x, tines, cylGrad(x, cx - bw - 2, cx + bw + 2, body), 1.1);
    x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = 1; x.lineCap = 'round';
    for (const [bx, tx] of [[cx - bw + 3, cx - bw - 1.5], [cx - 4.4, cx - 5.4], [cx + 4.4, cx + 5.4], [cx + bw - 3, cx + bw + 1.5]]) { x.beginPath(); x.moveTo(bx - 1.2, base); x.lineTo(tx - 0.5, top); x.stroke(); }
    x.strokeStyle = 'rgba(35,66,58,0.5)'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(cx - bw + 1.5, base + 5.5); x.lineTo(cx + bw - 1.5, base + 5.5); x.stroke();
  } else {
    barrel(); x.fillStyle = cylGrad(x, cx - bw, cx + bw, body); x.fill();
    x.save(); barrel(); x.clip();
    if (skin === 'swap') { // FROM colour at the breech, TO colour at the muzzle
      const mid = (top + bot) / 2 + 3;
      x.fillStyle = cylGrad(x, cx - bw, cx + bw, BALL_COLS[b].base); x.fillRect(0, 0, 64, mid);
      x.fillStyle = SHADOW(0.3); x.fillRect(0, mid, 64, 2.4);
    }
    if (skin === 'cage') { // an open grate: dark bore seen between bright bars
      const d = x.createLinearGradient(cx - bw, 0, cx + bw, 0); d.addColorStop(0, '#221c2b'); d.addColorStop(0.45, '#4c4459'); d.addColorStop(1, '#1b1622');
      x.fillStyle = d; x.fillRect(0, top + 5, 64, bot - top - 9);
      for (const k of [-0.5, 0, 0.5]) metalBar(x, (ox, oy) => { x.beginPath(); x.moveTo(cx + k * bw * 1.24 + ox, top + oy); x.lineTo(cx + k * bw * 1.24 + ox, bot + oy); }, 3.2, '#4b5565', '#e3e9f0', '#fff');
      for (let y = top + 13.5; y < bot - 6; y += 8.5) metalBar(x, (ox, oy) => { x.beginPath(); x.moveTo(cx - bw + ox, y + oy); x.quadraticCurveTo(cx + ox, y + 2.6 + oy, cx + bw + ox, y + oy); }, 3, '#4b5565', '#e3e9f0', '#fff');
    }
    if (skin === 'soot') { // scorched towards the muzzle
      const s = x.createLinearGradient(0, top, 0, top + 34); s.addColorStop(0, 'rgba(22,16,20,0.98)'); s.addColorStop(0.45, 'rgba(22,16,20,0.72)'); s.addColorStop(1, 'rgba(22,16,20,0)');
      x.fillStyle = s; x.fillRect(0, top, 64, 36);
      x.fillStyle = 'rgba(22,16,20,0.6)'; for (const [dx, dy, r] of [[-8, 30, 4.2], [5, 34, 5], [10, 27, 3], [-3, 38, 2.6], [-10, 22, 3], [1, 26, 3.4]]) { circ(x, cx + dx, top + dy, r); x.fill(); }
      x.strokeStyle = 'rgba(255,190,120,0.35)'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(cx - bw + 3.6, top + 24); x.lineTo(cx - bw + 3.6, bot - 3); x.stroke();
    }
    x.restore();
    barrel(); x.lineWidth = 2.2; x.strokeStyle = INK; x.lineJoin = 'round'; x.stroke();
  }
  // a band: a raised hoop round the barrel
  const hoop = (y, h, w, c1, rv) => {
    const g = x.createLinearGradient(cx - w, 0, cx + w, 0); g.addColorStop(0, shade(c1, -0.35)); g.addColorStop(0.26, shade(c1, 0.55)); g.addColorStop(0.6, c1); g.addColorStop(1, shade(c1, -0.5));
    x.fillStyle = SHADOW(0.22); rr(x, cx - w + 1.5, y + 2, w * 2, h, Math.min(3.2, h / 2)); x.fill();
    rr(x, cx - w, y, w * 2, h, Math.min(3.2, h / 2)); x.fillStyle = g; x.fill(); x.lineWidth = 1.9; x.strokeStyle = INK; x.stroke();
    if (rv) for (const dx of rv) rivet(x, cx + dx, y + h / 2, 1.6, '#121317', '#b4bdcb');
  };
  if (skin === 'bands') { hoop(top - 3, 11, bw + 3.5, '#4a505c', [-13, -4.4, 4.4, 13]); hoop(top + 14, 9, bw + 2.5, '#4a505c', [-12, 0, 12]); }
  else if (skin === 'soot') { hoop(top - 3.5, 7.5, bw + flare + 2.5, '#2b2228'); x.strokeStyle = 'rgba(255,170,90,0.5)'; x.lineWidth = 1; x.beginPath(); x.moveTo(cx - bw - flare + 2, top - 1.4); x.lineTo(cx - 6, top - 1.4); x.stroke(); }
  else if (skin === 'claw') {
    hoop(top - 3, 8, bw + 2.5, '#c9d1dc');
    const jaw = s => (ox, oy) => { x.beginPath(); x.moveTo(cx + s * 8 + ox, top - 3 + oy); x.bezierCurveTo(cx + s * 22 + ox, top - 9 + oy, cx + s * 19 + ox, top - 23 + oy, cx + s * 4.5 + ox, top - 21.5 + oy); };
    for (const s of [-1, 1]) { x.lineCap = 'round'; x.strokeStyle = SHADOW(0.2); x.lineWidth = 6; jaw(s)(3, 3); x.stroke(); }
    for (const s of [-1, 1]) { x.strokeStyle = INK; x.lineWidth = 7.4; jaw(s)(0, 0); x.stroke(); metalBar(x, jaw(s), 5, '#7d8797', '#dfe6ee', '#ffffff'); }
    for (const s of [-1, 1]) { circ(x, cx + s * 8, top - 3, 2.6); x.fillStyle = '#8b94a4'; x.fill(); x.lineWidth = 1.4; x.strokeStyle = INK; x.stroke(); }
  } else if (skin !== 'segments') {
    hoop(top - 3, 8, bw + 2.5, skin === 'swap' ? BALL_COLS[b].base : skin === 'cage' ? '#dfe5ec' : shade(body, -0.06));
  }
  if (skin === 'swap') { // raised arrow, breech to muzzle
    x.save(); x.translate(cx, (top + bot) / 2 + 3.5); x.shadowColor = SHADOW(0.55); x.shadowBlur = 2; x.shadowOffsetX = 1.1; x.shadowOffsetY = 1.5;
    x.beginPath(); x.moveTo(-3.2, 12); x.lineTo(-3.2, -1.5); x.lineTo(-8, -1.5); x.lineTo(0, -12.5); x.lineTo(8, -1.5); x.lineTo(3.2, -1.5); x.lineTo(3.2, 12); x.closePath();
    x.fillStyle = '#fffdf6'; x.fill(); x.shadowColor = 'transparent'; x.lineWidth = 1.3; x.lineJoin = 'round'; x.strokeStyle = INK; x.stroke(); x.restore();
  }
  // chamber: a fat ring with a window where the loaded ball sits
  const cb = skin === 'bands' ? '#4a505c' : skin === 'soot' ? '#d2702f' : body;
  drawSphere(x, cx, cy, 22, cb, shade(cb, -0.5), shade(cb, 0.6));
  if (skin === 'bands') for (let i = 0; i < 8; i++) { const an = i * TAU / 8 + 0.39; rivet(x, cx + Math.cos(an) * 18.4, cy + Math.sin(an) * 18.4, 1.5, '#121317', '#aab3c2'); }
  if (skin === 'cage') { x.beginPath(); x.arc(cx, cy, 18.4, 0, TAU); x.setLineDash([2.2, 5]); x.lineWidth = 2.2; x.lineCap = 'butt'; x.strokeStyle = 'rgba(75,85,101,0.75)'; x.stroke(); x.setLineDash([]); }
  if (skin === 'soot') { x.fillStyle = 'rgba(22,16,20,0.55)'; for (const [dx, dy, r] of [[-6, -17.5, 3], [5, -18, 3.6], [13, -13, 2.4], [-13, -12, 2]]) { circ(x, cx + dx, cy + dy, r); x.fill(); } }
  const wg = x.createRadialGradient(cx + 3, cy + 4, 2, cx, cy, 15); wg.addColorStop(0, '#463e54'); wg.addColorStop(1, '#17131d');
  circ(x, cx, cy, 14.5); x.fillStyle = wg; x.fill(); x.lineWidth = 2; x.strokeStyle = INK; x.stroke();
  x.beginPath(); x.arc(cx, cy, 15.7, 0.25, 2.1); x.lineWidth = 1.4; x.lineCap = 'round'; x.strokeStyle = 'rgba(255,255,255,0.55)'; x.stroke();
  drawGloss(x, cx, cy, 22);
}

/* ---- the eight player balls: one hue, one face, one marking each ---- */
function drawFace(x, i, bot) {
  const cx = 22, cy = 25, v = i % 8;
  const eye = (dx, dy, rx, ry, px) => { x.beginPath(); x.ellipse(cx + dx, cy + dy, rx, ry, 0, 0, TAU); x.fillStyle = '#fff'; x.fill(); x.lineWidth = 1; x.strokeStyle = INK; x.stroke(); circ(x, cx + dx + (px || 0.5), cy + dy + 0.7, Math.min(rx, ry) * 0.55); x.fillStyle = INK; x.fill(); circ(x, cx + dx + (px || 0.5) - 0.6, cy + dy, 0.55); x.fillStyle = '#fff'; x.fill(); };
  const dot = (dx, dy, r) => { circ(x, cx + dx, cy + dy, r); x.fillStyle = INK; x.fill(); };
  const line = (fn, w) => { x.beginPath(); fn(); x.lineWidth = w || 1.7; x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = INK; x.stroke(); };
  const blush = (dx, dy) => { for (const s of [-1, 1]) { x.beginPath(); x.ellipse(cx + s * dx, cy + dy, 2.6, 1.6, 0, 0, TAU); x.fillStyle = 'rgba(240,90,110,0.4)'; x.fill(); } };
  x.save(); circ(x, cx, cy, 15.2); x.clip(); x.fillStyle = 'rgba(255,255,255,0.34)';                        // marking
  if (v === 1) for (const [dx, dy, r] of [[-10, 8, 3], [9, 10, 2.4], [1, 13, 2]]) { circ(x, cx + dx, cy + dy, r); x.fill(); }
  if (v === 2) { x.beginPath(); x.moveTo(cx, cy - 16); x.quadraticCurveTo(cx + 7, cy - 8, cx, cy - 9.5); x.quadraticCurveTo(cx - 7, cy - 8, cx, cy - 16); x.fill(); }
  if (v === 4) { x.save(); x.rotate(-0.25); x.fillRect(-10, cy + 12, 70, 4); x.restore(); }
  if (v === 5) { x.beginPath(); x.ellipse(cx, cy + 7, 9, 7.5, 0, 0, TAU); x.fill(); }
  if (v === 6) { x.fillRect(0, cy + 8, 44, 3); x.fillRect(0, cy + 12.5, 44, 1.6); }
  if (v === 7) { x.fillStyle = 'rgba(200,150,110,0.4)'; for (const [dx, dy] of [[-11, -8], [11, -7], [-12, 6], [12, 7], [0, 13], [0, -13]]) { circ(x, cx + dx, cy + dy, 2.1); x.fill(); } }
  x.restore();
  if (bot) for (const sd of [-1, 1]) { rr(x, cx + sd * 15.4 - 2, cy - 2.6, 4, 6.4, 1.4); x.fillStyle = '#c9d1dc'; x.fill(); x.lineWidth = 1.2; x.strokeStyle = INK; x.stroke(); }   // bots: an antenna and two ear bolts; same face
  if (v === 0) { eye(-5.5, -3, 3.2, 4.1); eye(5.5, -3, 3.2, 4.1); line(() => x.arc(cx, cy + 3.2, 4.6, 0.25, Math.PI - 0.25)); blush(10, 3.5); }
  if (v === 1) { for (const s of [-1, 1]) line(() => x.arc(cx + s * 5.6, cy - 3.4, 3, 0.15, Math.PI - 0.15)); line(() => x.arc(cx, cy + 3, 2.6, 0.2, Math.PI - 0.2), 1.5); }
  if (v === 2) { eye(-5.8, -2.6, 3.8, 4.5); eye(5.8, -2.6, 3.8, 4.5); for (const s of [-1, 1]) line(() => { x.moveTo(cx + s * 8.6, cy - 6.2); x.lineTo(cx + s * 10.6, cy - 7.8); }, 1.2);
    x.beginPath(); x.arc(cx, cy + 4.6, 3.6, 0, Math.PI); x.closePath(); x.fillStyle = '#7a2a3c'; x.fill(); x.lineWidth = 1.3; x.strokeStyle = INK; x.lineJoin = 'round'; x.stroke(); blush(10.4, 4); }
  if (v === 3) { for (const s of [-1, 1]) { circ(x, cx + s * 5.6, cy - 2.6, 4.3); x.fillStyle = 'rgba(255,255,255,0.8)'; x.fill(); x.lineWidth = 1.5; x.strokeStyle = INK; x.stroke(); dot(s * 5.6 + 0.4, -2.2, 1.5); }
    line(() => { x.moveTo(cx - 1.3, cy - 3); x.lineTo(cx + 1.3, cy - 3); }, 1.4); line(() => { x.moveTo(cx - 3.2, cy + 6); x.quadraticCurveTo(cx + 1, cy + 7.4, cx + 4.2, cy + 4.6); }); }
  if (v === 4) { eye(-5.5, -3, 3.3, 4); line(() => { x.moveTo(cx + 2.6, cy - 3.4); x.lineTo(cx + 8.2, cy - 2); x.moveTo(cx + 8.2, cy - 2); x.lineTo(cx + 3, cy - 0.4); }, 1.5);
    x.beginPath(); x.moveTo(cx - 5, cy + 3.4); x.quadraticCurveTo(cx, cy + 5.4, cx + 5.4, cy + 2.6); x.quadraticCurveTo(cx + 2, cy + 9.6, cx - 5, cy + 3.4); x.fillStyle = '#fff'; x.fill(); x.lineWidth = 1.4; x.lineJoin = 'round'; x.strokeStyle = INK; x.stroke(); }
  if (v === 5) { dot(-4.6, -3.4, 1.9); dot(4.6, -3.4, 1.9); x.beginPath(); x.ellipse(cx, cy + 3.4, 2.4, 1.7, 0, 0, TAU); x.fillStyle = INK; x.fill(); line(() => { x.moveTo(cx, cy + 5); x.lineTo(cx, cy + 7.2); x.moveTo(cx - 3, cy + 8.6); x.quadraticCurveTo(cx - 1.4, cy + 9.6, cx, cy + 7.2); x.quadraticCurveTo(cx + 1.4, cy + 9.6, cx + 3, cy + 8.6); }, 1.3); }
  if (v === 6) { eye(-7.4, -2.6, 2.7, 3.4, 0.2); eye(7.4, -2.6, 2.7, 3.4, 0.2); line(() => { x.moveTo(cx - 4.6, cy + 4.2); x.bezierCurveTo(cx - 2.4, cy + 1.6, cx - 1, cy + 6.6, cx + 1, cy + 4.2); x.bezierCurveTo(cx + 2.4, cy + 2, cx + 3.6, cy + 6, cx + 4.8, cy + 4); }, 1.5); }
  if (v === 7) { eye(-5.5, -2.4, 3, 3.6); eye(5.5, -2.4, 3, 3.6); for (const s of [-1, 1]) line(() => { x.moveTo(cx + s * 9, cy - 8.4); x.lineTo(cx + s * 3.2, cy - 6.4); }, 1.7);
    line(() => { x.moveTo(cx - 4.4, cy + 3.6); x.quadraticCurveTo(cx - 2.2, cy + 6.8, cx, cy + 3.8); x.quadraticCurveTo(cx + 2.2, cy + 6.8, cx + 4.4, cy + 3.6); }, 1.5); }
}

/* ---- screen-edge strips for cards that hit the whole table. 64 x 22, repeats along x; the top row is the screen edge. ---- */
const STRIPS = {
  shuffle: { col: '#e9b92f', draw(x) { x.lineCap = 'round'; x.lineJoin = 'round'; for (let i = 0; i < 2; i++) { const ox = i * 32; x.beginPath(); x.moveTo(ox + 5, 5); x.bezierCurveTo(ox + 14, 5, ox + 14, 13, ox + 23, 13); x.moveTo(ox + 5, 13); x.bezierCurveTo(ox + 14, 13, ox + 14, 5, ox + 23, 5); x.lineWidth = 2.6; x.strokeStyle = 'rgba(70,45,0,0.7)'; x.stroke();
      x.fillStyle = 'rgba(70,45,0,0.7)'; for (const y of [5, 13]) { x.beginPath(); x.moveTo(ox + 28, y); x.lineTo(ox + 22.5, y - 3.4); x.lineTo(ox + 22.5, y + 3.4); x.closePath(); x.fill(); } } } },
  wipeout: { col: '#8d859b', draw(x) { x.fillStyle = 'rgba(255,255,255,0.55)'; for (let i = 0; i < 4; i++) { const ox = i * 16; circ(x, ox + 4, 10, 5); x.fill(); circ(x, ox + 11, 8, 6.5); x.fill(); circ(x, ox + 16, 11, 4); x.fill(); }
      x.fillStyle = 'rgba(44,38,55,0.3)'; for (const [dx, dy] of [[7, 16.5], [23, 17.5], [39, 16], [55, 17.5], [47, 19.5], [15, 19.5]]) { circ(x, dx, dy, 1.1); x.fill(); } } },
  supercharge: { col: '#f29cc8', draw(x) { for (let i = 0; i < 2; i++) { x.save(); x.translate(i * 32 + 16, 8.5); x.beginPath(); for (let k = 0; k < 8; k++) { const a = k * TAU / 8 - Math.PI / 2, r = k % 2 ? 1.9 : 6.4; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.closePath(); x.fillStyle = 'rgba(255,255,255,0.9)'; x.fill(); x.lineWidth = 1.2; x.strokeStyle = 'rgba(90,60,0,0.6)'; x.stroke(); x.restore();
      x.fillStyle = 'rgba(90,60,0,0.55)'; rr(x, i * 32 - 1.2 + 32, 5, 2.4, 8, 1); x.fill(); rr(x, i * 32 - 4 + 32, 7.8, 8, 2.4, 1); x.fill(); if (i === 0) { rr(x, -1.2, 5, 2.4, 8, 1); x.fill(); rr(x, -4, 7.8, 8, 2.4, 1); x.fill(); } } } },
  surge: { col: '#3fbfa5', draw(x) { x.strokeStyle = 'rgba(255,255,255,0.8)'; x.lineWidth = 2.4; x.lineCap = 'round'; for (let i = 0; i < 8; i++) { const ox = i * 8 + 4; x.beginPath(); x.moveTo(ox, 4); x.lineTo(ox, i % 2 ? 9 : 13); x.stroke(); } } },
  plain: { col: '#b9a98c', draw() {} },
};

function bakeAll(PIXI) {
  const T = {};
  T.stats = { count: 0, bytes: 0, ms: 0 };
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const toTex = (c, res, ax, ay) => {
    const t = new PIXI.Texture(PIXI.BaseTexture.from(c, { resolution: res, mipmap: PIXI.MIPMAP_MODES.ON }));
    t.ax = ax === undefined ? 0.5 : ax; t.ay = ay === undefined ? 0.5 : ay; t.cv = c;
    T.stats.count++; T.stats.bytes += c.width * c.height * 4 * 4 / 3; return t;
  };
  const bake = (w, h, draw, res, ax, ay) => {
    const t0 = now();
    res = res || 3; const c = document.createElement('canvas'); c.width = Math.ceil(w * res); c.height = Math.ceil(h * res);
    const x = c.getContext('2d'); x.scale(res, res); draw(x, w, h);
    const t = toTex(c, res, ax, ay); T.stats.ms += now() - t0; return t;
  };
  T.bake = bake;
  const lazy = (store, key, make) => store[key] || (store[key] = make());

  /* ---------- balls, tube bases, shells ---------- */
  BALL_COLS.forEach((C, i) => {
    T['ball' + i] = bake(44, 44, x => { drawSphere(x, 22, 22, 18, C.base, C.dark, C.light); drawInlay(x, i, 22, 23, 6.6); drawGloss(x, 22, 22, 18); });
    // the same ball, simplified for very small sizes (under ~14 px on screen): heavier outline, bigger symbol, no fine detail
    T['ballS' + i] = bake(44, 44, x => { drawSphere(x, 22, 22, 17.4, C.base, C.dark, C.light); circ(x, 22, 22, 17.4); x.lineWidth = 3; x.strokeStyle = INK; x.stroke(); drawSym(x, i, 22, 22.5, 9.2, C.sym); }, 1);
    T['base' + i] = bake(34, 18, x => {
      x.fillStyle = SHADOW(0.22); rr(x, 3.6, 4.2, 30, 13, 5); x.fill();
      const g = x.createLinearGradient(0, 2, 0, 16); g.addColorStop(0, C.light); g.addColorStop(0.3, C.base); g.addColorStop(1, C.dark);
      rr(x, 2, 2, 30, 13, 5); x.fillStyle = g; x.fill(); x.lineWidth = 1.6; x.strokeStyle = INK; x.stroke();
      rr(x, 5, 3.6, 24, 2, 1); x.fillStyle = 'rgba(255,255,255,0.4)'; x.fill();
      drawSym(x, i, 17.3, 9.2, 3.5, 'rgba(40,20,30,0.3)'); drawSym(x, i, 17, 8.8, 3.5, C.sym);
    });
    for (let j = 0; j < BALL_COLS.length; j++) if (j !== i) T['shell_swap_' + i + '_' + j] = bake(48, 48, x => drawSwapShell(x, i, j));
  });
  for (const k in SHELLS) T['shell_' + k] = bake(48, 48, SHELLS[k]);
  T.shell_prongs = T.shell_segments;   // the split shell under the name POWERS uses
  // a shell forming over a ball: frames[0..3], the last one is the finished shell. key = 'cage' | 'bands' | 'segments' | 'swap_F_T'
  const stages = {};
  T.shellFrames = key => lazy(stages, key, () => [0.34, 0.6, 0.84].map(p => bake(48, 48, x => drawShellStage(x, key, p))).concat([T['shell_' + key] || T.shell_segments]));
  T.shellFrame = (key, progress) => T.shellFrames(key)[Math.max(0, Math.min(3, Math.floor(progress * 4)))];

  /* ---------- soft helpers ---------- */
  T.shadow = bake(48, 30, x => { const g = x.createRadialGradient(24, 15, 2, 24, 15, 22); g.addColorStop(0, 'rgba(20,14,30,0.42)'); g.addColorStop(1, 'rgba(20,14,30,0)'); x.save(); x.translate(0, 6); x.scale(1, 0.6); x.fillStyle = g; x.fillRect(0, -10, 48, 50); x.restore(); }, 2);
  T.soft = bake(32, 32, x => { const g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); }, 2);
  T.ring = bake(64, 64, x => { circ(x, 32, 32, 27); x.lineWidth = 5; x.strokeStyle = '#fff'; x.stroke(); }, 2);

  /* ---------- glass tubes: a tintable interior + a glass layer drawn over the balls ---------- */
  const tube = (h, key) => {
    T[key + 'Back'] = bake(34, h + 8, x => {
      x.fillStyle = SHADOW(0.2); rr(x, 5, 6, 30, h, 14); x.fill();
      const g = x.createLinearGradient(2, 0, 32, 0); g.addColorStop(0, '#8e8e8e'); g.addColorStop(0.2, '#f6f6f6'); g.addColorStop(0.62, '#dedede'); g.addColorStop(1, '#868686');
      rr(x, 2, 2, 30, h, 14); x.fillStyle = g; x.fill();
      x.save(); rr(x, 2, 2, 30, h, 14); x.clip();
      const t = x.createLinearGradient(0, 2, 0, 20); t.addColorStop(0, 'rgba(0,0,0,0.3)'); t.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = t; x.fillRect(0, 0, 34, 20);   // shade under the rim
      const b = x.createLinearGradient(0, h - 16, 0, h + 2); b.addColorStop(0, 'rgba(255,255,255,0)'); b.addColorStop(1, 'rgba(255,255,255,0.35)'); x.fillStyle = b; x.fillRect(0, h - 16, 34, 20); // light pooling in the rounded bottom
      x.restore();
    });
    T[key + 'Glass'] = bake(34, h + 8, x => {
      x.beginPath(); rr(x, 2, 2, 30, h, 14); x.fillStyle = 'rgba(255,255,255,0.2)';                                // the glass wall has thickness
      const wall = new Path2D(); wall.roundRect ? (wall.roundRect(2, 2, 30, h, 14), wall.roundRect(4.8, 4.8, 24.4, h - 5.6, 11.4)) : 0;
      if (wall.roundRect) x.fill(wall, 'evenodd');
      rr(x, 4.8, 4.8, 24.4, h - 5.6, 11.4); x.lineWidth = 1; x.strokeStyle = 'rgba(44,38,55,0.28)'; x.stroke();
      rr(x, 2, 2, 30, h, 14); x.lineWidth = 2.2; x.strokeStyle = INK; x.stroke();
      rr(x, 3.5, 3.5, 27, h - 3, 12.6); x.lineWidth = 1.1; x.strokeStyle = 'rgba(255,255,255,0.6)'; x.stroke();
      rr(x, 6.8, 11, 3.4, h - 30, 1.7); x.fillStyle = 'rgba(255,255,255,0.72)'; x.fill();                             // long highlight, left
      rr(x, 6.8, h - 15, 3.4, 5, 1.7); x.fill();
      rr(x, 25.4, 15, 1.8, h - 36, 0.9); x.fillStyle = 'rgba(255,255,255,0.26)'; x.fill();
      x.beginPath(); x.arc(17, h - 12, 11, 0.5, 1.45); x.lineWidth = 1.6; x.lineCap = 'round'; x.strokeStyle = 'rgba(255,255,255,0.5)'; x.stroke();
      x.beginPath(); x.ellipse(17, 5.2, 11.6, 2.6, 0, 0, TAU); x.fillStyle = 'rgba(44,38,55,0.16)'; x.fill(); x.strokeStyle = 'rgba(44,38,55,0.6)'; x.lineWidth = 1.1; x.stroke();   // the open mouth
      x.beginPath(); x.ellipse(17, 5.2, 11.6, 2.6, 0, Math.PI * 0.05, Math.PI * 0.95); x.strokeStyle = 'rgba(255,255,255,0.75)'; x.lineWidth = 1; x.stroke();
    });
  };
  tube(124, 'tube'); tube(80, 'atube');

  /* ---------- table ---------- */
  T.dish = bake(320, 320, x => {
    x.fillStyle = 'rgba(40,26,20,0.2)'; x.beginPath(); x.ellipse(167, 171, 151, 151, 0, 0, TAU); x.fill();
    let g = x.createLinearGradient(30, 30, 290, 290); g.addColorStop(0, '#fff8e6'); g.addColorStop(0.5, '#e4d1aa'); g.addColorStop(1, '#b0966a');
    circ(x, 160, 160, 152); x.fillStyle = g; x.fill(); x.lineWidth = 2.5; x.strokeStyle = INK; x.stroke();
    g = x.createLinearGradient(30, 30, 290, 290); g.addColorStop(0, '#a88d62'); g.addColorStop(0.5, '#d9c59c'); g.addColorStop(1, '#fff3d8');             // inner wall of the rim: lit on the far side
    circ(x, 160, 160, 143); x.fillStyle = g; x.fill();
    g = x.createRadialGradient(176, 182, 20, 160, 160, 140); g.addColorStop(0, '#42798b'); g.addColorStop(0.7, '#2f5b6b'); g.addColorStop(1, '#1e3f4c');
    circ(x, 160, 160, 138); x.fillStyle = g; x.fill();
    g = x.createRadialGradient(173, 175, 108, 160, 160, 138); g.addColorStop(0, 'rgba(10,20,28,0)'); g.addColorStop(1, 'rgba(10,20,28,0.55)');   // rim shadow falling into the bowl
    circ(x, 160, 160, 138); x.fillStyle = g; x.fill(); x.lineWidth = 2; x.strokeStyle = 'rgba(30,24,40,0.85)'; x.stroke();
    x.lineCap = 'round';
    x.beginPath(); x.arc(160, 160, 147.5, Math.PI * 1.02, Math.PI * 1.48); x.lineWidth = 3; x.strokeStyle = 'rgba(255,255,255,0.75)'; x.stroke();
    x.beginPath(); x.arc(160, 160, 133, 0.25, 1.3); x.lineWidth = 2; x.strokeStyle = 'rgba(160,220,225,0.22)'; x.stroke();
  }, 2);
  T.table = bake(64, 64, x => { const g = x.createLinearGradient(0, 0, 64, 64); g.addColorStop(0, '#f8eed8'); g.addColorStop(0.5, '#eee0c4'); g.addColorStop(1, '#dccaa6'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }, 1);
  // stretch over the whole screen on top of the table colour: lifts the top-left, darkens the far corners
  T.tableShade = bake(128, 128, x => {
    let g = x.createRadialGradient(64, 64, 30, 64, 64, 92); g.addColorStop(0, 'rgba(70,45,25,0)'); g.addColorStop(1, 'rgba(70,45,25,0.3)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    g = x.createRadialGradient(30, 26, 0, 30, 26, 80); g.addColorStop(0, 'rgba(255,255,255,0.3)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  }, 1);
  // a nine-slice tray (margins 32) for a table top with a raised lip: new PIXI.NineSlicePlane(T.tray, 32, 32, 32, 32)
  T.tray = bake(96, 96, x => {
    const g = x.createLinearGradient(0, 0, 96, 96); g.addColorStop(0, '#fffaf0'); g.addColorStop(0.5, '#e6d4b0'); g.addColorStop(1, '#b89e72');
    rr(x, 1.5, 1.5, 93, 93, 24); x.fillStyle = g; x.fill(); x.lineWidth = 2; x.strokeStyle = INK; x.stroke();
    const f = x.createLinearGradient(0, 0, 96, 96); f.addColorStop(0, '#e9dcc0'); f.addColorStop(1, '#f3e8d0');
    rr(x, 11, 11, 74, 74, 16); x.fillStyle = f; x.fill();
    x.save(); rr(x, 11, 11, 74, 74, 16); x.clip(); x.lineWidth = 9; x.strokeStyle = 'rgba(80,50,30,0.2)'; rr(x, 9, 9, 90, 90, 18); x.stroke(); x.restore();   // lip's shadow on the top and left
    rr(x, 11, 11, 74, 74, 16); x.lineWidth = 1.2; x.strokeStyle = 'rgba(44,38,55,0.45)'; x.stroke();
  }, 2);
  T.tray.slice = 32;
  T.caddy = bake(128, 128, x => {
    x.fillStyle = 'rgba(40,26,20,0.2)'; rr(x, 9, 11, 112, 112, 22); x.fill();
    const g = x.createLinearGradient(0, 4, 128, 124); g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#ececec'); g.addColorStop(1, '#c2c2c2');
    rr(x, 5, 5, 112, 112, 22); x.fillStyle = g; x.fill(); x.lineWidth = 2; x.strokeStyle = 'rgba(44,38,55,0.78)'; x.stroke();
    const f = x.createLinearGradient(0, 12, 128, 116); f.addColorStop(0, '#dcdcdc'); f.addColorStop(1, '#f4f4f4');                                   // shallow recess
    rr(x, 13, 13, 96, 96, 15); x.fillStyle = f; x.fill();
    x.save(); rr(x, 13, 13, 96, 96, 15); x.clip(); rr(x, 11, 11, 110, 110, 17); x.lineWidth = 7; x.strokeStyle = 'rgba(40,30,50,0.13)'; x.stroke(); x.restore();
    rr(x, 13, 13, 96, 96, 15); x.lineWidth = 1; x.strokeStyle = 'rgba(44,38,55,0.3)'; x.stroke();
    rr(x, 7.5, 7.5, 107, 107, 19.5); x.lineWidth = 1.4; x.strokeStyle = 'rgba(255,255,255,0.8)'; x.stroke();
  }, 2);

  /* ---------- nozzle, hose, dock, plunger ---------- */
  T.nozzle = bake(44, 64, x => { // pointing up; mouth at the top
    x.fillStyle = SHADOW(0.2); x.beginPath(); x.moveTo(9, 12); x.lineTo(43, 12); x.quadraticCurveTo(40, 30, 33, 38); x.lineTo(33, 60); x.lineTo(19, 60); x.lineTo(19, 38); x.quadraticCurveTo(12, 30, 9, 12); x.fill();
    const body = () => { x.beginPath(); x.moveTo(5, 8); x.lineTo(39, 8); x.quadraticCurveTo(36, 26, 29, 34); x.lineTo(29, 56); x.quadraticCurveTo(22, 61, 15, 56); x.lineTo(15, 34); x.quadraticCurveTo(8, 26, 5, 8); x.closePath(); };
    const g = x.createLinearGradient(6, 0, 38, 0); g.addColorStop(0, '#a3a3a3'); g.addColorStop(0.28, '#ffffff'); g.addColorStop(0.62, '#e4e4e4'); g.addColorStop(1, '#8a8a8a');
    body(); x.fillStyle = g; x.fill();
    x.save(); body(); x.clip();
    const c = x.createLinearGradient(12, 0, 32, 0); c.addColorStop(0, '#5a5364'); c.addColorStop(0.3, '#b9b2c4'); c.addColorStop(0.6, '#8a8296'); c.addColorStop(1, '#443d4f');   // rubber collar (neutral, so the nozzle can be tinted)
    x.fillStyle = c; x.fillRect(0, 37, 44, 8.5); x.strokeStyle = inkA(0.75); x.lineWidth = 1.3; x.strokeRect(-2, 37, 48, 8.5);
    x.fillStyle = inkA(0.2); for (const y of [49, 52.5]) x.fillRect(0, y, 44, 1.3);                                                                // grip grooves
    x.fillStyle = 'rgba(255,255,255,0.55)'; x.beginPath(); x.moveTo(10.5, 12); x.quadraticCurveTo(12.5, 24, 17.5, 31); x.lineTo(19.3, 29.6); x.quadraticCurveTo(15, 22, 13.6, 12); x.fill();
    x.restore();
    body(); x.lineWidth = 2.2; x.strokeStyle = INK; x.lineJoin = 'round'; x.stroke();
    const lip = x.createLinearGradient(0, 2, 0, 14); lip.addColorStop(0, '#6f6680'); lip.addColorStop(1, '#342d40');
    x.beginPath(); x.ellipse(22, 8, 18.4, 6.2, 0, 0, TAU); x.fillStyle = lip; x.fill(); x.lineWidth = 2; x.strokeStyle = INK; x.stroke();          // rubber lip
    const m = x.createLinearGradient(0, 4, 0, 12); m.addColorStop(0, '#0f0c14'); m.addColorStop(1, '#40384d');
    x.beginPath(); x.ellipse(22, 8.2, 14.4, 3.9, 0, 0, TAU); x.fillStyle = m; x.fill();
    x.beginPath(); x.ellipse(22, 8, 16.6, 5.2, 0, Math.PI * 1.05, Math.PI * 1.6); x.lineWidth = 1.1; x.lineCap = 'round'; x.strokeStyle = 'rgba(255,255,255,0.5)'; x.stroke();
  }, 3, 0.5, 0.125);
  // ribbed hose for PIXI.SimpleRope(T.hose, points, 1): 16 x 16, repeats along x (power-of-two canvas so it can wrap)
  T.hose = bake(16, 16, x => {
    const g = x.createLinearGradient(0, 1, 0, 15); g.addColorStop(0, '#5f5870'); g.addColorStop(0.3, '#b4adc2'); g.addColorStop(0.55, '#8a829c'); g.addColorStop(1, '#3b3449');
    x.fillStyle = g; x.fillRect(0, 1.5, 16, 13);
    for (const ox of [0, 8]) { const r = x.createLinearGradient(ox, 0, ox + 8, 0); r.addColorStop(0, 'rgba(20,14,30,0.5)'); r.addColorStop(0.35, 'rgba(20,14,30,0)'); r.addColorStop(0.7, 'rgba(255,255,255,0.16)'); r.addColorStop(1, 'rgba(20,14,30,0.5)'); x.fillStyle = r; x.fillRect(ox, 1.5, 8, 13); }
    x.fillStyle = INK; x.fillRect(0, 0.6, 16, 1.5); x.fillRect(0, 13.9, 16, 1.5);
  }, 4);
  T.hose.baseTexture.wrapMode = PIXI.WRAP_MODES.REPEAT;
  // the same hose in neutral greys, so a tint gives each player's own colour
  T.hoseTint = bake(16, 16, x => {
    const g = x.createLinearGradient(0, 1, 0, 15); g.addColorStop(0, '#b9b9b9'); g.addColorStop(0.3, '#ffffff'); g.addColorStop(0.55, '#e2e2e2'); g.addColorStop(1, '#8f8f8f');
    x.fillStyle = g; x.fillRect(0, 1.5, 16, 13);
    for (const ox of [0, 8]) { const r = x.createLinearGradient(ox, 0, ox + 8, 0); r.addColorStop(0, 'rgba(20,14,30,0.34)'); r.addColorStop(0.35, 'rgba(20,14,30,0)'); r.addColorStop(0.7, 'rgba(255,255,255,0.2)'); r.addColorStop(1, 'rgba(20,14,30,0.34)'); x.fillStyle = r; x.fillRect(ox, 1.5, 8, 13); }
    x.fillStyle = '#4a4458'; x.fillRect(0, 0.6, 16, 1.5); x.fillRect(0, 13.9, 16, 1.5);
  }, 4);
  T.hoseTint.baseTexture.wrapMode = PIXI.WRAP_MODES.REPEAT;
  T.dock = bake(52, 34, x => {
    x.fillStyle = 'rgba(40,26,20,0.22)'; rr(x, 5.5, 8.5, 44, 24, 11); x.fill();
    const g = x.createLinearGradient(0, 3, 0, 30); g.addColorStop(0, '#fbf2de'); g.addColorStop(0.5, '#e0d0ae'); g.addColorStop(1, '#b09a72');
    rr(x, 3, 4, 44, 24, 11); x.fillStyle = g; x.fill(); x.lineWidth = 2; x.strokeStyle = INK; x.stroke();
    rr(x, 8, 6.2, 34, 2, 1); x.fillStyle = 'rgba(255,255,255,0.6)'; x.fill();
    const h = x.createLinearGradient(0, 9, 0, 22); h.addColorStop(0, '#17131d'); h.addColorStop(1, '#5a5068');
    x.beginPath(); x.ellipse(25, 16, 13.5, 6.6, 0, 0, TAU); x.fillStyle = h; x.fill(); x.lineWidth = 1.4; x.strokeStyle = INK; x.stroke();
    x.beginPath(); x.ellipse(25, 16, 14.6, 7.6, 0, 0.2, Math.PI - 0.2); x.lineWidth = 1.1; x.strokeStyle = 'rgba(255,255,255,0.6)'; x.stroke();
  });
  T.knob = bake(50, 30, x => {
    x.fillStyle = 'rgba(40,26,20,0.25)'; rr(x, 6, 9, 42, 19, 9); x.fill();
    const g = x.createLinearGradient(0, 3, 0, 24); g.addColorStop(0, '#ffa58e'); g.addColorStop(0.4, '#e6563a'); g.addColorStop(1, '#8f2c18');
    rr(x, 3, 3, 42, 19, 9); x.fillStyle = g; x.fill(); x.lineWidth = 2; x.strokeStyle = INK; x.stroke();
    rr(x, 9, 5.6, 24, 3.4, 1.7); x.fillStyle = 'rgba(255,255,255,0.62)'; x.fill();
    x.fillStyle = 'rgba(80,20,10,0.4)'; for (const dx of [-6, 0, 6]) { rr(x, 23.2 + dx, 11.5, 1.6, 7, 0.8); x.fill(); }                              // finger grooves
  });
  // the plunger rod between cannon and knob: 10 wide, stretch its height
  T.rod = bake(10, 16, x => { const g = x.createLinearGradient(1, 0, 9, 0); g.addColorStop(0, '#6c7584'); g.addColorStop(0.3, '#f3f6fa'); g.addColorStop(0.6, '#b9c1cd'); g.addColorStop(1, '#565e6c'); x.fillStyle = g; x.fillRect(1.6, 0, 6.8, 16); x.fillStyle = INK; x.fillRect(0.8, 0, 1.4, 16); x.fillRect(7.8, 0, 1.4, 16); }, 3, 0.5, 0);

  /* ---------- buttons and icons ---------- */
  const btn = (down) => bake(112, 116, x => {
    if (!down) { const s = x.createRadialGradient(59, 68, 30, 59, 68, 57); s.addColorStop(0, 'rgba(30,20,40,0.5)'); s.addColorStop(1, 'rgba(30,20,40,0)'); x.fillStyle = s; x.fillRect(0, 0, 112, 116); }
    const cy = down ? 60 : 54;
    circ(x, 56, 61, 48); x.fillStyle = '#6d6676'; x.fill(); x.lineWidth = 2.6; x.strokeStyle = INK; x.stroke();          // the button's side wall / socket
    const g = down ? x.createLinearGradient(20, 20, 92, 100) : x.createRadialGradient(40, 34, 4, 56, cy, 58);
    if (down) { g.addColorStop(0, '#b0b0b0'); g.addColorStop(1, '#eaeaea'); } else { g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#e6e6e6'); g.addColorStop(1, '#a4a4a4'); }
    circ(x, 56, cy, 48); x.fillStyle = g; x.fill(); x.lineWidth = 2.6; x.strokeStyle = INK; x.stroke();
    x.lineCap = 'round';
    x.beginPath(); x.arc(56, cy, 43.5, down ? 0.3 : Math.PI + 0.25, down ? 1.9 : Math.PI + 1.95); x.lineWidth = 2.6; x.strokeStyle = 'rgba(255,255,255,0.75)'; x.stroke();
    if (down) { x.beginPath(); x.arc(56, cy, 43.5, Math.PI + 0.2, Math.PI + 2.0); x.lineWidth = 5.5; x.strokeStyle = 'rgba(30,20,40,0.3)'; x.stroke(); }
    else { x.beginPath(); x.arc(56, cy, 43.5, 0.35, 1.85); x.lineWidth = 3; x.strokeStyle = 'rgba(30,20,40,0.14)'; x.stroke(); }
  }, 2);
  T.btnUp = btn(false); T.btnDown = btn(true);
  T.icoSuck = bake(48, 48, x => { x.translate(24, 24); x.strokeStyle = INK; x.lineWidth = 3.6; x.lineCap = 'round';
    for (let i = 0; i < 3; i++) { x.beginPath(); x.arc(0, 0, 6 + i * 6, i * 2.1, i * 2.1 + 3.6); x.stroke(); } circ(x, 0, 0, 2.2); x.fillStyle = INK; x.fill(); });
  T.icoShield = bake(48, 48, x => { x.translate(24, 24); x.beginPath(); x.moveTo(0, -17); x.lineTo(14, -11); x.quadraticCurveTo(14, 8, 0, 17); x.quadraticCurveTo(-14, 8, -14, -11); x.closePath();
    const g = x.createLinearGradient(-14, -17, 14, 17); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#b7c4d6'); x.fillStyle = g; x.fill(); x.lineWidth = 3.2; x.lineJoin = 'round'; x.strokeStyle = INK; x.stroke();
    x.beginPath(); x.moveTo(0, -11); x.lineTo(0, 10); x.lineWidth = 2; x.strokeStyle = 'rgba(44,38,55,0.35)'; x.stroke(); });
  T.icoX = bake(48, 48, x => { x.translate(24, 24); x.strokeStyle = INK; x.lineWidth = 6; x.lineCap = 'round'; x.beginPath(); x.moveTo(-10, -10); x.lineTo(10, 10); x.moveTo(10, -10); x.lineTo(-10, 10); x.stroke(); });
  T.arrow = bake(44, 44, x => { x.translate(22, 22); x.beginPath(); x.moveTo(0, 15); x.lineTo(16, -5); x.lineTo(7, -5); x.lineTo(7, -15); x.lineTo(-7, -15); x.lineTo(-7, -5); x.lineTo(-16, -5); x.closePath();
    const g = x.createLinearGradient(-16, -15, 16, 15); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#cfcfcf'); x.shadowColor = 'rgba(30,20,40,0.4)'; x.shadowBlur = 3; x.shadowOffsetX = 1.5; x.shadowOffsetY = 2.2; x.fillStyle = g; x.fill();
    x.shadowColor = 'transparent'; x.lineWidth = 2.4; x.lineJoin = 'round'; x.strokeStyle = INK; x.stroke();
    x.beginPath(); x.moveTo(-4.4, -12); x.lineTo(-4.4, -3); x.lineWidth = 1.6; x.lineCap = 'round'; x.strokeStyle = 'rgba(255,255,255,0.9)'; x.stroke(); });

  /* ---------- cards ---------- */
  const icon = name => CARD_ICONS[name] || CARD_ICONS.deck;
  const cardFace = (ic, tint, tossed, plain) => bake(48, 66, x => {
    x.fillStyle = 'rgba(30,20,40,0.28)'; rr(x, 4.5, 6, 41, 58, 7); x.fill();
    rr(x, 2.5, 4, 41, 58, 7); x.fillStyle = '#b9a783'; x.fill(); x.lineWidth = 1.8; x.strokeStyle = INK; x.stroke();                // the card's thickness
    const g = x.createLinearGradient(2, 2, 44, 60); g.addColorStop(0, '#fffdf7'); g.addColorStop(1, '#eadcc0');
    rr(x, 2.5, 2.5, 41, 57, 7); x.fillStyle = g; x.fill(); x.lineWidth = 1.8; x.strokeStyle = INK; x.stroke();
    if (!plain) {
      const p = x.createLinearGradient(0, 6, 0, 44); p.addColorStop(0, shade(tint, 0.42)); p.addColorStop(1, shade(tint, 0.66));
      rr(x, 6, 6, 34, 37, 4.5); x.fillStyle = p; x.fill(); x.lineWidth = 1; x.strokeStyle = inkA(0.35); x.stroke();
      x.save(); rr(x, 6, 6, 34, 37, 4.5); x.clip(); x.lineWidth = 3; x.strokeStyle = 'rgba(40,20,40,0.12)'; rr(x, 5, 5, 38, 41, 5); x.stroke(); x.restore();
    }
    x.save(); x.translate(23, plain ? 31 : 25); x.scale(1.06, 1.06); icon(ic)(x); x.restore();
    if (!plain) { x.save(); x.translate(23, 51.6); drawMarker(x, tossed, 0.92); x.restore(); }
  }, 3);
  const hexOf = n => '#' + n.toString(16).padStart(6, '0');
  for (const k in CARDS) { const c = CARDS[k]; T['card_' + k] = cardFace(c.icon, hexOf(c.tint), c.tossed, false); }
  if (!T.card_supercharge) T.card_supercharge = cardFace('spark', '#f2c230', false, false);
  T.cardDeck = cardFace('deck', '#ffffff', false, true);
  T.cardBack = bake(16, 21, x => { // other players' cards: identical, face down, no artwork — one soft two-tone gradient
    x.fillStyle = 'rgba(30,20,40,0.3)'; rr(x, 2.1, 2.7, 12.6, 17.4, 3); x.fill();
    const g = x.createLinearGradient(1, 1, 14, 19); g.addColorStop(0, '#b4abd6'); g.addColorStop(1, '#6b6196');
    rr(x, 1, 1, 12.6, 17.4, 3); x.fillStyle = g; x.fill(); x.lineWidth = 0.9; x.strokeStyle = 'rgba(44,38,55,0.85)'; x.stroke();
  }, 4);
  T.mkTossed = bake(18, 18, x => { x.translate(9, 8); drawMarker(x, true, 1.15); });
  T.mkInstant = bake(18, 18, x => { x.translate(9, 9); drawMarker(x, false, 1.15); });
  // bare card icons (32 box) and the small card-shaped badge that sits on a cannon holding a card
  const icons = {}, badges = {};
  T.cardIcon = name => lazy(icons, name, () => bake(34, 34, x => { x.translate(17, 18); icon(name)(x); }));
  T.cardBadge = key => lazy(badges, key, () => bake(24, 30, x => {
    const c = CARDS[key] || { icon: key, tint: 0xf2c230 }, tint = hexOf(c.tint);
    x.fillStyle = SHADOW(0.32); rr(x, 3.4, 4.2, 18.6, 24, 3.6); x.fill();
    const g = x.createLinearGradient(1, 1, 20, 26); g.addColorStop(0, '#fffdf7'); g.addColorStop(1, shade(tint, 0.5));
    rr(x, 1.5, 1.5, 18.6, 24, 3.6); x.fillStyle = g; x.fill(); x.lineWidth = 1.5; x.strokeStyle = INK; x.stroke();
    x.save(); x.translate(10.8, 13.8); x.scale(0.5, 0.5); icon(c.icon)(x); x.restore();
  }, 4));

  /* ---------- cannons (baked lazily per skin / colour pair) ---------- */
  const cannons = {};
  T.cannon = (skin, a, b) => { const key = skin + (skin === 'swap' ? a + '_' + b : ''); return cannons[key] || (cannons[key] = bake(64, 96, x => drawCannon(x, skin, a, b), 3, 0.5, 66 / 96)); };

  /* ---------- player balls (lobby, results, and beside each opponent): own hue + a face; bots get an antenna ---------- */
  const avatars = {};
  T.avatarCanvas = (i, bot) => {
    const c = document.createElement('canvas'); c.width = c.height = 132; const x = c.getContext('2d'); x.scale(3, 3);
    const hue = PLAYER_HUES[i % PLAYER_HUES.length];
    if (bot) { x.strokeStyle = INK; x.lineWidth = 2; x.beginPath(); x.moveTo(22, 9); x.lineTo(22, 4); x.stroke(); circ(x, 22, 3.6, 2.6); x.fillStyle = '#ffd95e'; x.fill(); x.lineWidth = 1.2; x.stroke(); circ(x, 21.3, 2.9, 0.8); x.fillStyle = '#fff'; x.fill(); }
    drawSphere(x, 22, 25, 16, hue, shade(hue, -0.42), shade(hue, 0.6));
    drawFace(x, i, bot);
    drawGloss(x, 22, 25, 16);
    return c;
  };
  T.avatar = (i, bot) => { const k = i + (bot ? 'b' : 'h'); if (!avatars[k]) avatars[k] = toTex(T.avatarCanvas(i, bot), 3, 0.5, 25 / 44); return avatars[k]; };

  /* ---------- effects. White ones are meant to be tinted. ---------- */
  // airflow wisps: point RIGHT (thin tail at the left, fuller head at the right). Tint to the ball colour, alpha ~0.5
  T.wisp = bake(64, 12, x => { const g = x.createLinearGradient(0, 0, 64, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.6, 'rgba(255,255,255,0.85)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.beginPath(); x.moveTo(1, 6.4); x.bezierCurveTo(20, 3.2, 44, 2.2, 63, 5.2); x.bezierCurveTo(46, 8.2, 22, 8.6, 1, 6.4); x.fill(); }, 2);
  T.wispCurl = bake(64, 20, x => { const g = x.createLinearGradient(0, 0, 64, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.55, 'rgba(255,255,255,0.85)'); g.addColorStop(1, 'rgba(255,255,255,0.1)');
    x.strokeStyle = g; x.lineCap = 'round'; x.lineWidth = 2.6; x.beginPath(); x.moveTo(2, 13); x.bezierCurveTo(22, 15, 40, 12, 50, 8); x.bezierCurveTo(58, 4.5, 56, 0.5, 51, 3.2); x.bezierCurveTo(47, 5.8, 51, 9.6, 54.5, 7.6); x.stroke(); }, 2);
  T.puff = bake(48, 48, x => { // a soft little cloud with a shaded underside
    const blobs = [[24, 26, 13], [14, 28, 8.5], [34, 28, 9], [19, 18, 9], [30, 17, 8]];
    x.fillStyle = 'rgba(255,255,255,0.95)'; for (const [a, b, r] of blobs) { circ(x, a, b, r); x.fill(); }
    x.globalCompositeOperation = 'source-atop'; const g = x.createLinearGradient(0, 14, 0, 42); g.addColorStop(0.3, 'rgba(120,105,140,0)'); g.addColorStop(1, 'rgba(120,105,140,0.45)'); x.fillStyle = g; x.fillRect(0, 0, 48, 48);
    x.globalCompositeOperation = 'destination-out'; const f = x.createRadialGradient(24, 24, 15, 24, 24, 24); f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(1, 'rgba(0,0,0,0.5)'); x.fillStyle = f; x.fillRect(0, 0, 48, 48);
  }, 2);
  T.dust = bake(24, 24, x => { for (const [a, b, r, al] of [[12, 13, 5, 0.8], [6.5, 9, 2.6, 0.6], [18, 8, 2, 0.55], [17.5, 17.5, 2.8, 0.6], [6, 18, 1.6, 0.5]]) { circ(x, a, b, r); x.fillStyle = 'rgba(255,255,255,' + al + ')'; x.fill(); } }, 2);
  T.soot = bake(48, 48, x => { // a sooty smudge: do not tint
    for (const [a, b, r, al] of [[24, 24, 14, 0.5], [15, 20, 9, 0.4], [32, 29, 10, 0.42], [28, 15, 7, 0.38], [17, 32, 6, 0.36]]) { const g = x.createRadialGradient(a, b, r * 0.2, a, b, r); g.addColorStop(0, 'rgba(26,18,24,' + al + ')'); g.addColorStop(1, 'rgba(26,18,24,0)'); x.fillStyle = g; x.fillRect(0, 0, 48, 48); }
    x.fillStyle = 'rgba(26,18,24,0.7)'; for (const [a, b, r] of [[9, 12, 1.3], [39, 17, 1.6], [36, 39, 1.2], [10, 37, 1.7], [24, 6, 1.1], [43, 29, 1]]) { circ(x, a, b, r); x.fill(); }
  }, 2);
  T.spark = bake(24, 24, x => { x.translate(12, 12); x.beginPath(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8 - Math.PI / 2, r = i % 2 ? 2.4 : (i % 4 ? 7 : 10); x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.closePath(); x.fillStyle = '#fff'; x.fill(); }, 3);
  T.burst = bake(64, 64, x => { // hit burst: a chunky star, cream with an ink edge. Scale it up fast and fade
    x.translate(32, 32); const star = (r0, r1) => { x.beginPath(); for (let i = 0; i < 18; i++) { const a = i * TAU / 18 + 0.2, r = i % 2 ? r0 : r1 * (i % 4 ? 1 : 0.86); x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.closePath(); };
    x.save(); x.translate(2, 2.6); star(15, 27); x.fillStyle = SHADOW(0.25); x.fill(); x.restore();
    const g = x.createRadialGradient(-4, -5, 2, 0, 0, 28); g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#fff3cf'); g.addColorStop(1, '#f6cf6a');
    star(15, 27); x.fillStyle = g; x.fill(); x.lineWidth = 2.4; x.lineJoin = 'round'; x.strokeStyle = INK; x.stroke();
  }, 2);
  // the grabber that flies out for Abduct: points up, anchor at the wrist. Open, and shut round a ball of radius ~9
  const claw = shut => bake(48, 56, x => {
    const cx = 24, w = 44, o = shut ? 9.5 : 16.5, tip = shut ? 4 : 9.5;
    const jaw = s => (ox, oy) => { x.beginPath(); x.moveTo(cx + s * 5 + ox, w - 8 + oy); x.bezierCurveTo(cx + s * (o + 6) + ox, w - 14 + oy, cx + s * (o + 4) + ox, 6 + oy, cx + s * tip + ox, 7.5 + oy); };
    x.lineCap = 'round';
    for (const s of [-1, 1]) { x.strokeStyle = SHADOW(0.22); x.lineWidth = 6; jaw(s)(2.5, 3); x.stroke(); }
    for (const s of [-1, 1]) { x.strokeStyle = INK; x.lineWidth = 7.6; jaw(s)(0, 0); x.stroke(); metalBar(x, jaw(s), 5.2, '#7d8797', '#dfe6ee', '#ffffff'); }
    const g = cylGrad(x, cx - 8, cx + 8, '#9a7be0'); rr(x, cx - 8, w - 11, 16, 12, 4); x.fillStyle = g; x.fill(); x.lineWidth = 2; x.strokeStyle = INK; x.stroke();
    rr(x, cx - 3.4, w, 6.8, 11, 2); x.fillStyle = cylGrad(x, cx - 3.4, cx + 3.4, '#b9c1cd'); x.fill(); x.stroke();
    for (const s of [-1, 1]) rivet(x, cx + s * 4.4, w - 5, 1.5, '#3c2a70', '#e9e2ff');
  }, 3, 0.5, 44 / 56);
  T.claw = claw(false); T.clawShut = claw(true);
  // shield: an arc of 54 degrees (CONFIG.shieldArc 0.30 of a half turn) at radius 46, bulging UP. The anchor is the circle's centre,
  // so put the sprite on the player and rotate it to the aim; scale = wanted radius / 46.
  const shield = mirror => bake(60, 26, x => {
    const cx = 30, cy = 58, R = 46, a0 = -Math.PI / 2 - 0.47, a1 = -Math.PI / 2 + 0.47;
    const arc = (r, w) => { x.beginPath(); x.arc(cx, cy, r, a0, a1); x.lineWidth = w; x.lineCap = 'round'; };
    x.save(); x.translate(2, 3); arc(R, 8.5); x.strokeStyle = SHADOW(0.22); x.stroke(); x.restore();
    arc(R, 9.4); x.strokeStyle = INK; x.stroke();
    const g = x.createLinearGradient(0, 6, 0, 22);
    if (mirror) { g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, '#c9d6e6'); g.addColorStop(0.55, '#8ea0b8'); g.addColorStop(1, '#e8f0fa'); }
    else { g.addColorStop(0, '#fff6dd'); g.addColorStop(0.5, '#e9c979'); g.addColorStop(1, '#b98f3c'); }
    arc(R, 5.6); x.strokeStyle = g; x.stroke();
    arc(R + 1.5, 1.2); x.strokeStyle = 'rgba(255,255,255,0.9)'; x.stroke();
    if (mirror) { x.save(); arc(R, 5.6); x.lineCap = 'butt'; x.strokeStyle = 'rgba(255,255,255,0.95)'; x.setLineDash([3.2, 15, 1.4, 60]); x.lineDashOffset = -9; x.stroke(); x.restore(); }   // two glints
    else for (const k of [-0.34, 0, 0.34]) rivet(x, cx + Math.cos(-Math.PI / 2 + k) * R, cy + Math.sin(-Math.PI / 2 + k) * R, 1.3, '#7a5a1c', '#fff3cf');
  }, 3, 0.5, 58 / 26);
  T.shieldArc = shield(false); T.shieldMirror = shield(true); T.shieldArc.radius = T.shieldMirror.radius = 46;
  // meter: a grooved track (64 box, same geometry as T.ring) with 8 slots, and one white segment to tint and rotate by i * 45 degrees
  T.meterTrack = bake(64, 64, x => {
    circ(x, 32, 32, 27); x.lineWidth = 8.4; x.strokeStyle = INK; x.stroke();
    const g = x.createLinearGradient(0, 0, 64, 64); g.addColorStop(0, '#5d5568'); g.addColorStop(1, '#9a92a6'); x.lineWidth = 5.6; x.strokeStyle = g; x.stroke();
    x.lineWidth = 1; x.strokeStyle = 'rgba(255,255,255,0.35)'; x.beginPath(); x.arc(32, 32, 30.4, 0.2, 1.9); x.stroke();
    x.strokeStyle = INK; x.lineWidth = 1.4; for (let i = 0; i < 8; i++) { const a = i * TAU / 8 - Math.PI / 2; x.beginPath(); x.moveTo(32 + Math.cos(a) * 23.6, 32 + Math.sin(a) * 23.6); x.lineTo(32 + Math.cos(a) * 30.4, 32 + Math.sin(a) * 30.4); x.stroke(); }
  }, 2);
  T.meterSeg = bake(64, 64, x => { const a0 = -Math.PI / 2 + 0.06, a1 = -Math.PI / 2 + TAU / 8 - 0.06;
    x.beginPath(); x.arc(32, 32, 27, a0, a1); x.lineWidth = 4.6; x.strokeStyle = '#fff'; x.stroke();
    x.beginPath(); x.arc(32, 32, 25.4, a0, a1); x.lineWidth = 1.4; x.strokeStyle = 'rgba(0,0,0,0.22)'; x.stroke(); }, 2);
  // screen-edge strips for table-wide cards
  const strips = {};
  T.strip = key => lazy(strips, STRIPS[key] ? key : 'plain', () => { const S = STRIPS[key] || STRIPS.plain;
    const t = bake(64, 32, x => {
      const g = x.createLinearGradient(0, 0, 0, 32); g.addColorStop(0, S.col); g.addColorStop(0.5, S.col); g.addColorStop(0.56, shade(S.col, -0.35)); g.addColorStop(0.62, 'rgba(34,22,40,0.28)'); g.addColorStop(1, 'rgba(34,22,40,0)');
      x.fillStyle = g; x.fillRect(0, 0, 64, 32);
      const h = x.createLinearGradient(0, 0, 0, 17); h.addColorStop(0, 'rgba(255,255,255,0.35)'); h.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = h; x.fillRect(0, 0, 64, 17);
      S.draw(x);
    }, 2, 0, 0); t.baseTexture.wrapMode = PIXI.WRAP_MODES.REPEAT; return t; });
  return T;
}
