/* ============================================================
   6. LINK — carries NET's messages between devices: WebRTC data channels, introduced by a PeerJS broker.
   PeerJS is fetched only when someone hosts or joins. Each connection has two channels:
     "slurp-main" (reliable, ordered, JSON text)      -> lobby and events
     "slurp-fast" (unordered, never retransmitted)    -> snapshots and inputs
   If the fast channel will not open, the same bytes travel the reliable way instead.
   ============================================================ */
const LINK = (() => {
  let lib = null, peer = null, dead = true, retryT = 0;
  const stats = { fastOut: 0, fastOutBytes: 0, fastIn: 0, fastInBytes: 0, relOut: 0, relIn: 0, slowFast: 0, simDropped: 0 };
  const now = () => performance.now();
  function load() { // the pinned PeerJS build, checked against its hash
    if (window.Peer) return Promise.resolve();
    return lib || (lib = new Promise((res, rej) => {
      const urls = CONFIG.peerUrls;
      (function next(i) {
        if (i >= urls.length) { lib = null; rej(new Error('lib')); return; }
        const s = document.createElement('script'); s.src = urls[i]; s.crossOrigin = 'anonymous'; if (CONFIG.peerSri) s.integrity = CONFIG.peerSri;
        s.onload = () => { if (window.Peer) res(); else next(i + 1); }; s.onerror = () => { s.remove(); next(i + 1); };
        document.head.appendChild(s);
      })(0);
    }));
  }
  function options() {
    const o = { debug: 0, config: { iceServers: CONFIG.iceServers || [] } }, b = CONFIG.broker;
    if (b) { o.host = b.host; o.port = b.port; o.path = b.path || '/'; o.secure = !!b.secure; if (b.key) o.key = b.key; }
    return o;
  }
  const BROKER = { network: 1, 'server-error': 1, 'socket-error': 1, 'socket-closed': 1, 'ssl-unavailable': 1 };
  /* test-only bad network: delay everything this device sends, lose some fast packets */
  function simDelay() { const s = CONFIG.netSim; return s && s.delay ? s.delay[0] + Math.random() * (s.delay[1] - s.delay[0]) : 0; }
  /* One connection. PeerJS only sets it up: its own data channel is silenced, and two channels of ours carry everything,
     so nothing a stranger sends is ever parsed by library code. */
  function wrap(conn, on, isHost) {
    const link = { conn, main: null, ch: null, open: false, dead: false, fastRx: -1e9, relAt: 0, q: [], h: null,
      send(m) { if (!link.open || link.dead) return; stats.relOut++; const s = JSON.stringify(m);
        if (CONFIG.netSim) { link.relAt = Math.max(link.relAt, now() + simDelay()); link.q.push({ at: link.relAt, s }); setTimeout(link.drain, link.relAt - now() + 1); return; }   // delayed, but still strictly in order
        try { link.main.send(s); } catch (e) { } },
      drain() { const t = now(); while (link.q.length && link.q[0].at <= t) { const m = link.q.shift(); try { if (!link.dead) link.main.send(m.s); } catch (e) { } } },
      fast(buf) { if (!link.open || link.dead) return; const s = CONFIG.netSim;
        if (s) { if (Math.random() < (s.loss || 0)) { stats.simDropped++; return; } setTimeout(() => link.fastNow(buf), simDelay()); } else link.fastNow(buf); },
      fastNow(buf) { if (link.dead) return; const t = now(), ch = link.ch, up = ch && ch.readyState === 'open';
        stats.fastOut++; stats.fastOutBytes += buf.byteLength;
        if (up) { try { ch.send(buf); } catch (e) { } if (t - link.fastRx < 2500) return; }
        // the fast channel is not proven yet (or not there): also go the reliable way, unless that is backing up
        try { if (link.main.bufferedAmount > 48000) return; stats.slowFast++; link.main.send(JSON.stringify({ t: isHost ? 's' : 'f', d: b64enc(buf) })); } catch (e) { } },
      probe() { const ch = link.ch; if (ch && ch.readyState === 'open') { try { ch.send(new Uint8Array([3]).buffer); } catch (e) { } } },
      close() { if (link.dead) return; link.dead = true; link.open = false; try { conn.close(); } catch (e) { } } };
    const gone = () => { if (link.dead) return; link.dead = true; const was = link.open; link.open = false; try { conn.close(); } catch (e) { } on.closed(link, was); };
    conn.on('open', () => {
      if (link.dead) return;
      try {
        const pc = conn.peerConnection; if (conn.dataChannel) conn.dataChannel.onmessage = null;
        const main = link.main = pc.createDataChannel('slurp-main', { negotiated: true, id: 51 });
        main.onopen = () => { if (link.dead || link.open) return; link.open = true; on.open(link); };
        main.onmessage = e => { if (link.dead) return; stats.relIn++;
          if (typeof e.data !== 'string' || e.data.length > 24000) { if (on.junk) on.junk(link); return; }   // text only, and never bigger than the biggest real message
          let m; try { m = JSON.parse(e.data); } catch (x) { if (on.junk) on.junk(link); return; }
          on.data(link, m); };
        main.onclose = gone;
        try { const ch = pc.createDataChannel('slurp-fast', { negotiated: true, id: 50, ordered: false, maxRetransmits: 0 }); ch.binaryType = 'arraybuffer';
          ch.onmessage = e => { if (link.dead || !(e.data instanceof ArrayBuffer) || e.data.byteLength > 8192) return; link.fastRx = now(); stats.fastIn++; stats.fastInBytes += e.data.byteLength; on.fast(link, e.data); };
          link.ch = ch; } catch (e) { link.ch = null; }
        pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') gone(); });
        if (main.readyState === 'open') main.onopen();
      } catch (e) { gone(); }
    });
    conn.on('close', gone); conn.on('error', gone);
    return link;
  }
  function stop() { dead = true; clearTimeout(retryT); const p = peer; peer = null; if (p) { try { p.destroy(); } catch (e) { } } }

  /* Host: open a room under this code. on: { ready(code), taken(), trouble(kind), back(), open(link), data(link, m), fast(link, buf), closed(link) } */
  function host(code, on) {
    stop(); dead = false; let opened = false;
    const p = peer = new window.Peer(CONFIG.idPrefix + code, options());
    p.on('open', () => { if (p !== peer) return; if (opened) on.back && on.back(); else { opened = true; on.ready(code); } });
    p.on('connection', conn => {
      if (p !== peer) return;
      if (conn.serialization !== 'json' || !conn.reliable) { try { conn.close(); } catch (e) { } return; }
      wrap(conn, on, true);
    });
    p.on('disconnected', () => { if (p !== peer || dead) return; on.trouble('lost'); clearTimeout(retryT); const again = () => { if (p !== peer || dead || !p.disconnected || p.destroyed) return; try { p.reconnect(); } catch (e) { } retryT = setTimeout(again, 4000); }; retryT = setTimeout(again, 1500); });
    p.on('error', e => { if (p !== peer) return; const t = e && e.type;
      if (t === 'unavailable-id') { if (!opened) { stop(); on.taken(); } }
      else if (t === 'browser-incompatible') { stop(); on.trouble('webrtc'); }
      else if (BROKER[t] && !opened) { stop(); on.trouble('broker'); } });
    return p;
  }
  /* Guest: reach the room with this code. on: { open(link), data(link, m), fast(link, buf), closed(link, wasOpen), fail(why) }
     why: 'broker' (cannot reach the matchmaking service), 'nocode' (no such room), 'blocked' (found it, cannot connect), 'webrtc' */
  function join(code, on) {
    stop(); dead = false; let done = false, timer = 0;
    const fail = why => { if (done) return; done = true; clearTimeout(timer); on.fail(why); };
    const p = peer = new window.Peer(undefined, options());
    const dial = () => {
      if (p !== peer || done) return;
      const conn = p.connect(CONFIG.idPrefix + code, { reliable: true, serialization: 'json' });
      clearTimeout(timer);
      const link = wrap(conn, { open(l) { if (done) { l.close(); return; } done = true; clearTimeout(timer); on.open(l); }, data: on.data, fast: on.fast, closed(l, was) { if (was) on.closed(l); else setTimeout(() => fail('blocked'), 900); } }, false);   // (a "no such room" answer from the broker gets the first word)
      timer = setTimeout(() => { link.close(); fail('blocked'); }, 12000);
      try { conn.peerConnection.addEventListener('iceconnectionstatechange', () => { if (conn.peerConnection.iceConnectionState === 'failed') { link.close(); fail('blocked'); } }); } catch (e) { }
    };
    p.on('open', dial);
    p.on('error', e => { if (p !== peer) return; const t = e && e.type;
      if (t === 'peer-unavailable') fail('nocode'); else if (t === 'browser-incompatible') fail('webrtc'); else if (BROKER[t]) fail('broker'); });
    timer = setTimeout(() => fail('broker'), 15000);
    return p;
  }
  return { load, host, join, stop, stats, get up() { return !!peer && !dead; } };
})();
