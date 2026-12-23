// shared paths for the browser scripts (shot.js, flow.js, desk.js, qa/*.js)
// PIXI_JS: a local copy of pixi.min.js (the CDN is blocked in the sandbox). SHOTS: where screenshots go.
const path = require('path'), fs = require('fs');
const PIXI_JS = process.env.PIXI_JS || require('path').join(__dirname, 'node_modules/pixi.js/dist/pixi.min.js');
const SHOTS = process.env.SHOTS || require('path').join(__dirname, 'shots');
const PAGE = 'file://' + (process.env.PAGE || path.resolve(__dirname, '..', 'index.html'));
fs.mkdirSync(SHOTS, { recursive: true });
async function open(ctx) { const page = await ctx.newPage(); await page.route('**/pixi.min.js', r => r.fulfill({ path: PIXI_JS, contentType: 'application/javascript' })); return page; }
module.exports = { PIXI_JS, SHOTS, PAGE, open };
