/* ============================================================
   5a. QR — a small QR code maker (byte mode, error level M, versions 1-9: up to 180 bytes). No dependencies.
   QR.matrix(text) -> square array of rows of booleans (true = dark), or null if the text is too long.
   ============================================================ */
const QR = (() => {
  const EXP = [], LOG = []; { let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; } }
  const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
  function rs(data, ec) { // Reed-Solomon remainder
    let g = [1];
    for (let i = 0; i < ec; i++) { const n = new Array(g.length + 1).fill(0); for (let j = 0; j < g.length; j++) { n[j] ^= g[j]; n[j + 1] ^= mul(g[j], EXP[i]); } g = n; }
    const r = new Array(ec).fill(0);
    for (const d of data) { const f = d ^ r.shift(); r.push(0); for (let j = 0; j < ec; j++) r[j] ^= mul(g[j + 1], f); }
    return r;
  }
  // per version: error codewords per block, then [blocks, data codewords] groups
  const M = [null, [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]], [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]]];
  const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46]];
  const MASK = [(r, c) => (r + c) % 2 === 0, (r, c) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0, (r, c) => ((r >> 1) + ((c / 3) | 0)) % 2 === 0,
    (r, c) => (r * c) % 2 + (r * c) % 3 === 0, (r, c) => ((r * c) % 2 + (r * c) % 3) % 2 === 0, (r, c) => ((r + c) % 2 + (r * c) % 3) % 2 === 0];
  function utf8(s) { const o = []; for (const ch of String(s)) { const c = ch.codePointAt(0); if (c < 128) o.push(c); else if (c < 2048) o.push(192 | c >> 6, 128 | c & 63); else if (c < 65536) o.push(224 | c >> 12, 128 | c >> 6 & 63, 128 | c & 63); else o.push(240 | c >> 18, 128 | c >> 12 & 63, 128 | c >> 6 & 63, 128 | c & 63); } return o; }
  function codewords(bytes, v) {
    const spec = M[v]; let cap = 0; for (let k = 1; k < spec.length; k++) cap += spec[k][0] * spec[k][1];
    const bits = []; const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push(val >> i & 1); };
    put(4, 4); put(bytes.length, 8); for (const b of bytes) put(b, 8);
    put(0, Math.min(4, cap * 8 - bits.length)); while (bits.length % 8) bits.push(0);
    const data = []; for (let i = 0; i < bits.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) b = b << 1 | bits[i + j]; data.push(b); }
    for (let i = 0; data.length < cap; i++) data.push(i % 2 ? 0x11 : 0xec);
    const blocks = [], ecs = []; let o = 0;
    for (let k = 1; k < spec.length; k++) for (let j = 0; j < spec[k][0]; j++) { const d = data.slice(o, o + spec[k][1]); o += spec[k][1]; blocks.push(d); ecs.push(rs(d, spec[0])); }
    const out = [];
    for (let i = 0; i < 64; i++) for (const d of blocks) if (i < d.length) out.push(d[i]);
    for (let i = 0; i < spec[0]; i++) for (const e of ecs) out.push(e[i]);
    return out;
  }
  function build(bytes, v, mask) {
    const n = 17 + 4 * v, m = [], fn = [];
    for (let r = 0; r < n; r++) { m.push(new Array(n).fill(false)); fn.push(new Array(n).fill(false)); }
    const set = (r, c, val) => { m[r][c] = !!val; fn[r][c] = true; };
    for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) {
      const r = r0 + dr, c = c0 + dc; if (r < 0 || c < 0 || r >= n || c >= n) continue;
      set(r, c, dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)));
    }
    for (let i = 8; i < n - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    for (const r of ALIGN[v]) for (const c of ALIGN[v]) { if ((r === 6 && c === 6) || (r === 6 && c === n - 7) || (r === n - 7 && c === 6)) continue; for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1); }
    for (let i = 0; i < 9; i++) { fn[8][i] = true; fn[i][8] = true; } for (let i = 0; i < 8; i++) { fn[8][n - 1 - i] = true; fn[n - 1 - i][8] = true; }
    set(n - 8, 8, true);
    if (v >= 7) { let d = v << 12; for (let i = 17; i >= 12; i--) if (d >> i & 1) d ^= 0x1f25 << (i - 12); const vb = v << 12 | d; for (let i = 0; i < 18; i++) { const r = (i / 3) | 0, c = i % 3 + n - 11; set(r, c, vb >> i & 1); set(c, r, vb >> i & 1); } }
    const cw = codewords(bytes, v); let i = 0, up = true;
    for (let c = n - 1; c > 0; c -= 2) { if (c === 6) c--;
      for (let k = 0; k < n; k++) { const r = up ? n - 1 - k : k; for (let j = 0; j < 2; j++) { const cc = c - j; if (fn[r][cc]) continue; const bit = i < cw.length * 8 ? cw[i >> 3] >> (7 - (i & 7)) & 1 : 0; i++; m[r][cc] = !!bit !== MASK[mask](r, cc); } }
      up = !up; }
    let d = mask << 10; for (let k = 14; k >= 10; k--) if (d >> k & 1) d ^= 0x537 << (k - 10); const fb = (mask << 10 | d) ^ 0x5412;   // level M = 00
    for (let k = 0; k < 15; k++) { const b = !!(fb >> k & 1);
      if (k < 6) m[k][8] = b; else if (k < 8) m[k + 1][8] = b; else m[n - 15 + k][8] = b;
      if (k < 8) m[8][n - k - 1] = b; else if (k < 9) m[8][7] = b; else m[8][14 - k] = b; }
    return m;
  }
  function penalty(m) {
    const n = m.length; let p = 0, dark = 0;
    for (let a = 0; a < 2; a++) for (let r = 0; r < n; r++) { let run = 1; for (let c = 1; c <= n; c++) { const cur = c < n && (a ? m[c][r] : m[r][c]), prev = a ? m[c - 1][r] : m[r][c - 1]; if (c < n && cur === prev) run++; else { if (run >= 5) p += run - 2; run = 1; } } }
    for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) if (m[r][c] === m[r][c + 1] && m[r][c] === m[r + 1][c] && m[r][c] === m[r + 1][c + 1]) p += 3;
    const pat = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
    for (let a = 0; a < 2; a++) for (let r = 0; r < n; r++) for (let c = 0; c + 11 <= n; c++) { let f = true, b = true; for (let k = 0; k < 11; k++) { const v = (a ? m[c + k][r] : m[r][c + k]) ? 1 : 0; if (v !== pat[k]) f = false; if (v !== pat[10 - k]) b = false; } if (f) p += 40; if (b) p += 40; }
    for (const row of m) for (const v of row) if (v) dark++;
    return p + Math.floor(Math.abs(dark * 100 / (n * n) - 50) / 5) * 10;
  }
  function matrix(text, forceMask) {
    const bytes = utf8(text); let v = 0;
    for (let k = 1; k <= 9 && !v; k++) { let cap = 0; for (let j = 1; j < M[k].length; j++) cap += M[k][j][0] * M[k][j][1]; if (bytes.length <= cap - 2) v = k; }
    if (!v) return null;
    if (forceMask !== undefined) return build(bytes, v, forceMask);
    let best = null, bp = 1e9; for (let k = 0; k < 8; k++) { const m = build(bytes, v, k), p = penalty(m); if (p < bp) { bp = p; best = m; } }
    return best;
  }
  /* Draw onto a canvas: dark ink on a light card, 4 modules of quiet zone, crisp at any size. */
  function draw(canvas, text, px) {
    const m = matrix(text); if (!m) return false;
    const n = m.length + 8, s = Math.max(2, Math.floor(px / n)); canvas.width = canvas.height = n * s;
    const g = canvas.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, n * s, n * s); g.fillStyle = '#1c1826';
    for (let r = 0; r < m.length; r++) for (let c = 0; c < m.length; c++) if (m[r][c]) g.fillRect((c + 4) * s, (r + 4) * s, s, s);
    return true;
  }
  return { matrix, draw };
})();
