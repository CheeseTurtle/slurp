#!/usr/bin/env node
// One command: node build.js  -> joins src/*.js + style.css into ../index.html
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, 'src'), out = process.argv[2] || path.resolve(__dirname, '..', 'index.html');
const order = ['sim.js', 'bots.js', 'audio.js', 'tex.js', 'view.js', 'main.js'];
const extra = fs.readdirSync(src).filter(f => f.endsWith('.js') && !order.includes(f)).sort();   // any new modules go before main
const files = order.slice(0, -1).concat(extra, ['main.js']);
const raw = "'use strict';\n" + files.map(f => fs.readFileSync(path.join(src, f), 'utf8')).join('\n');
// a short hash of the source goes in as BUILD: two devices only play together when it matches
const js = raw.replace("'__BUILD__'", () => "'" + require('crypto').createHash('sha256').update(raw).digest('hex').slice(0, 10) + "'");
try { new Function('window', 'document', 'PIXI', 'localStorage', 'navigator', 'requestAnimationFrame', 'performance', 'getComputedStyle', 'sessionStorage', 'location', 'history', 'crypto', 'btoa', 'atob', js); } catch (e) { console.error('SYNTAX ERROR in joined source:', e.message); process.exit(1); }
const html = fs.readFileSync(path.join(src, 'shell.html'), 'utf8').replace('/*__CSS__*/', () => fs.readFileSync(path.join(src, 'style.css'), 'utf8')).replace('/*__JS__*/', () => js.replace(/<\/script/gi, '<\\/script'));
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, html);
console.log('built', out, (html.length / 1024).toFixed(0) + ' KB from', files.join(' '));
