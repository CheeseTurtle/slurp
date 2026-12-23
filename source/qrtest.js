// checks src/qr.js module for module against the qrcode-generator package (npm), for every size it can make
const fs = require('fs'), path = require('path');
const MODS = process.env.NET_MODULES || require('path').join(__dirname, 'node_modules');
const qrcode = require(path.join(MODS, 'qrcode-generator'));
const QR = new Function(fs.readFileSync(path.join(__dirname, 'src', 'qr.js'), 'utf8') + '\nreturn QR;')();
let bad = 0, n = 0; const sizes = new Set();
const texts = ['A', 'https://example.github.io/slurp/?join=ACDEF'];
for (let len = 1; len <= 180; len += 3) { let s = 'https://x.io/'; while (s.length < len) s += 'abcXYZ019-_/?=&%'[(s.length * 7) % 16]; texts.push(s.slice(0, len)); }
for (const t of texts) {
  const q = qrcode(0, 'M'); q.addData(t, 'Byte'); q.make(); const N = q.getModuleCount(); let hit = -1; sizes.add(N);
  for (let k = 0; k < 8; k++) { const m = QR.matrix(t, k); if (m.length !== N) break; let same = true; for (let r = 0; r < N && same; r++) for (let c = 0; c < N; c++) if (m[r][c] !== q.isDark(r, c)) { same = false; break; } if (same) hit = k; }
  n++; if (hit < 0) { bad++; console.log('MISMATCH at length', t.length); }
}
console.log('qr: ' + n + ' texts, ' + sizes.size + ' sizes (' + [...sizes].join() + ' modules), mismatches ' + bad + '; 181 bytes -> ' + QR.matrix('x'.repeat(181)));
process.exitCode = bad ? 1 : 0;
