'use strict';
// Dominoxana serveri. Xarici paket tələb etmir (WebSocket əl ilə yazılıb).
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Game } = require('./game');
const { botAction } = require('./bot');
const { UnoGame, cleanRules: unoRules } = require('./uno');
const { botAction: unoBot } = require('./unobot');
const auth = require('./auth');
const social = require('./social');
const pf = require('./profanity');

const PORT = process.env.PORT || 3000;
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const FAST = !!process.env.DOMINO_FAST; // testlər üçün gözləmələri qısaldır
const NEXT_ROUND_MS = FAST ? 80 : 9000;
const OFFLINE_AUTOPLAY_MS = 12000;

const players = new Map(); // token -> player
const rooms = new Map();   // pin -> room

// ---------- HTTP ----------
const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/social-ui.js': ['social-ui.js', 'text/javascript; charset=utf-8'],
  '/shop.js': ['shop.js', 'text/javascript; charset=utf-8'],
  '/home.js': ['home.js', 'text/javascript; charset=utf-8'],
  '/catalog.js': ['catalog.js', 'text/javascript; charset=utf-8'],
  '/i18n.js': ['i18n.js', 'text/javascript; charset=utf-8'],
  '/uno-ui.js': ['uno-ui.js', 'text/javascript; charset=utf-8'],
  '/manifest.json': ['manifest.json', 'application/manifest+json'],
};
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/health') { res.end('ok'); return; }
  const json = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
  if (url === '/config') { json(200, auth.config()); return; }
  if (url === '/auth' && req.method === 'POST') {
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 8192) req.destroy(); });
    req.on('end', async () => {
      try { const m = JSON.parse(body); json(200, await auth.login(m.provider, m.idToken)); }
      catch (e) { json(401, { error: 'Giriş alınmadı' }); }
    });
    return;
  }
  if (url === '/api' && req.method === 'POST') {
    const parts = []; let size = 0;
    req.on('data', (d) => { size += d.length; if (size > 40000) req.destroy(); else parts.push(d); });
    req.on('end', async () => {
      try {
        const d = await social.api(JSON.parse(Buffer.concat(parts).toString()));
        if (d && Array.isArray(d.friends)) d.friends = d.friends.map((f) => Object.assign({}, f, { live: liveStatus(f.id) }));
        json(200, d);
      }
      catch (e) { json(400, { error: e.user ? e.message : 'Xəta baş verdi' }); }
    });
    return;
  }
  const f = STATIC[url];
  if (!f) { res.statusCode = 404; res.end('Tapılmadı'); return; }
  fs.readFile(path.join(__dirname, f[0]), (err, data) => {
    if (err) { res.statusCode = 404; res.end('Tapılmadı'); return; }
    res.setHeader('Content-Type', f[1]);
    res.setHeader('Cache-Control', 'no-cache');
    res.end(data);
  });
});

// ---------- WebSocket (əl ilə) ----------
function frame(op, payload) {
  const len = payload.length;
  let h;
  if (len < 126) h = Buffer.from([0x80 | op, len]);
  else if (len < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(len, 2); }
  else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(len), 2); }
  return Buffer.concat([h, payload]);
}

server.on('upgrade', (req, socket) => {
  if (req.url.split('?')[0] !== '/ws' || !req.headers['sec-websocket-key']) { socket.destroy(); return; }
  const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + GUID).digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  socket.setNoDelay(true);
  const conn = { socket, buf: Buffer.alloc(0), frag: null, closed: false, player: null };
  conn.send = (obj) => {
    if (conn.closed) return;
    try { socket.write(frame(1, Buffer.from(JSON.stringify(obj)))); } catch (e) { /* bağlantı qopub */ }
  };
  socket.on('data', (d) => {
    conn.buf = Buffer.concat([conn.buf, d]);
    parseFrames(conn);
  });
  const onClose = () => {
    if (conn.closed) return;
    conn.closed = true;
    handleDisconnect(conn);
  };
  const ping = setInterval(() => { if (!conn.closed) socket.write(frame(9, Buffer.alloc(0))); }, 25000);
  ping.unref();
  socket.on('close', () => clearInterval(ping));
  socket.on('close', onClose);
  socket.on('error', onClose);
  socket.on('end', onClose);
});

function parseFrames(conn) {
  for (;;) {
    const b = conn.buf;
    if (b.length < 2) return;
    const fin = !!(b[0] & 0x80), op = b[0] & 0x0f, masked = !!(b[1] & 0x80);
    let len = b[1] & 0x7f, off = 2;
    if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
    if (len > 65536) { conn.socket.destroy(); return; }
    const mlen = masked ? 4 : 0;
    if (b.length < off + mlen + len) return;
    let payload = Buffer.from(b.subarray(off + mlen, off + mlen + len));
    if (masked) { const m = b.subarray(off, off + 4); for (let i = 0; i < payload.length; i++) payload[i] ^= m[i & 3]; }
    conn.buf = b.subarray(off + mlen + len);
    if (op === 8) { try { conn.socket.write(frame(8, Buffer.alloc(0))); } catch (e) {} conn.socket.end(); return; }
    if (op === 9) { try { conn.socket.write(frame(10, payload)); } catch (e) {} continue; }
    if (op === 10) continue;
    if (op === 1 || op === 2) {
      if (fin) onMessage(conn, payload.toString('utf8'));
      else conn.frag = [payload];
    } else if (op === 0 && conn.frag) {
      conn.frag.push(payload);
      if (fin) { const full = Buffer.concat(conn.frag); conn.frag = null; onMessage(conn, full.toString('utf8')); }
    }
  }
}

// ---------- Köməkçilər ----------
const rid = (n = 6) => crypto.randomBytes(n).toString('hex');
const cleanName = (s) => { const n = String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 18); return !n || pf.has(n) ? 'Oyunçu' : n; };
const CAT = require('./catalog');
const AVATARS = CAT.FREE_AVATARS;
const ALL_AVATARS = AVATARS.concat(Object.keys(CAT.avatars));
const BOT_NAMES = ['Kamran', 'Aysel', 'Tural', 'Nigar', 'Rəşad', 'Günel', 'Elçin', 'Səbinə', 'Orxan', 'Lalə'];
const REACTIONS = ['😂', '👏', '🔥', '😡', '😱', '🤝', '😎', '🙈', '⏳ Tez ol', '🎉 Təbrik', '✋ Gözlə', '🤔 Düşünürəm', '😅 Şans!', '💪 Əla gediş', '🙅 Pas!', '🤷 Yoxdu', '🔄 Çevir, arxasına bax', '😏 Bazara get', '🐟 Balıq iyi gəlir', '🁣 Domino!',
  '🃏 UNO!', '😈 Al +4!', '🔄 Geri!', '🎨 Rəng?', '🙏 Xahiş', '😤 Niyə mənə?'];
const TARGETS = [101, 151];
const pickMode = (m) => (['5', '7', 'tel'].includes(m) ? m : '7');
const pickBazar = (b) => (['free', 'classic', 'off'].includes(b) ? b : 'free'); // bazar: sərbəst | klassik | bağlı
const TIMERS = [0, 20, 40, 60];
const LEVELS = ['easy', 'mid', 'hard'];
const FILL_BOTS_MS = FAST ? 600 : 20000;   // tez oyunda rəqib tapılmasa botlar qoşulur
const START_FULL_MS = FAST ? 100 : 2000;   // masa dolanda başlamazdan əvvəl qısa fasilə
const ROOM_IDLE_MS = 10 * 60 * 1000;

const cleanAvatar = (a) => (ALL_AVATARS.includes(a) ? a : null);
const pickLevel = (l) => (LEVELS.includes(l) ? l : 'mid');
const pick = (arr, n) => arr[n % arr.length];

function newPin() {
  for (let k = 0; k < 200; k++) {
    const pin = String(crypto.randomInt(0, 10000)).padStart(4, '0');
    if (!rooms.has(pin)) return pin;
  }
  return null;
}

const humans = (room) => room.players.filter(x => !x.bot);

// ---------- Oyun növü + dostların canlı statusu ----------
const UNO_READY = true;
const gameOf = (g) => (g === 'uno' ? 'uno' : 'domino');
const roomGame = (room) => room.gameType || 'domino';
const UNO_SOON = 'UNO oyunu tezliklə əlavə olunacaq';
// uid-ə aid aktiv (bağlantısı olan) oyunçu
function findByUid(uid) {
  if (!uid) return null;
  for (const p of players.values()) if (p.uid === uid && p.conn) return p;
  return null;
}
// offline | online | lobby | ingame  (lobby/ingame üçün pin və game də qaytarılır)
function liveStatus(uid) {
  const p = findByUid(uid);
  if (!p) return { s: 'offline' };
  const room = p.room;
  if (!room) return { s: 'online' };
  return { s: room.game ? 'ingame' : 'lobby', pin: room.pin, game: roomGame(room) };
}
const INVITE_GAP_MS = FAST ? 50 : 4000;

function makeBot(room, level) {
  const used = new Set(room.players.map(x => x.name));
  let name = null;
  for (let k = 0; k < BOT_NAMES.length; k++) {
    const cand = 'Bot ' + BOT_NAMES[(crypto.randomInt(0, 1000) + k) % BOT_NAMES.length];
    if (!used.has(cand)) { name = cand; break; }
  }
  const usedAv = new Set(room.players.map(x => x.avatar));
  const av = AVATARS.find(a => !usedAv.has(a)) || pick(AVATARS, crypto.randomInt(0, 100));
  return { id: 'b' + rid(3), bot: true, name: name || 'Bot', avatar: av, level: pickLevel(level), conn: null, room, seat: null };
}

function makeRoom(host, opts) {
  const pin = newPin();
  if (!pin) return null;
  const room = {
    pin, host: host.id, mode: pickMode(opts.mode), gameType: gameOf(opts.gameType),
    max: [2, 3, 4].includes(opts.max) ? opts.max : 4,
    target: gameOf(opts.gameType) === 'uno' ? ([200, 500].includes(opts.target) ? opts.target : 200) : (TARGETS.includes(opts.target) ? opts.target : 101),
    unoRules: gameOf(opts.gameType) === 'uno' ? unoRules(opts.uno) : null,
    timerSec: TIMERS.includes(opts.timer) ? opts.timer : 0,
    pub: !!opts.pub, quick: !!opts.quick, rule13: !!opts.rule13,
    bazar: pickBazar(opts.bazar),
    players: [host], game: null, chat: [],
    autoTimer: null, nextTimer: null, startTimer: null, fillTimer: null,
    fillAt: 0, turnStart: 0, ready: new Set(), lastActive: Date.now(), lastChat: 0,
  };
  rooms.set(pin, room);
  host.room = room; host.seat = 0;
  return room;
}

function roomInfo(room) {
  return {
    t: 'room', pin: room.pin, game: roomGame(room), host: room.host, max: room.max, target: room.target,
    timer: room.timerSec, pub: room.pub, quick: room.quick,
    fillIn: room.fillAt ? Math.max(0, room.fillAt - Date.now()) : 0,
    started: !!room.game, rule13: room.rule13, bazar: room.bazar, uno: room.unoRules || null,
    players: room.players.map(p => ({ id: p.id, name: p.name, avatar: p.avatar, online: p.bot ? true : !!p.conn, seat: p.seat, bot: !!p.bot })),
  };
}

function sync(room) {
  const info = roomInfo(room);
  const g = room.game;
  if (g && g.bonus && g.bonus.n !== room.seenBonus) {
    room.seenBonus = g.bonus.n;
    const who = room.players.find(x => x.seat === g.bonus.seat);
    broadcast(room, { t: 'notice', text: `📞 ${who ? who.name : ''}: +${g.bonus.pts} xal` });
  }
  if (g && g.phase === 'over' && !room.rewarded) { room.rewarded = true; giveRewards(room, g); }
  const turnHuman = g && g.phase === 'play' ? room.players.find(x => x.seat === g.turn) : null;
  const left = turnHuman && !turnHuman.bot && room.timerSec ? Math.max(0, room.turnStart + room.timerSec * 1000 - Date.now()) : 0;
  for (const p of room.players) {
    if (!p.conn) continue;
    p.conn.send(info);
    if (g) p.conn.send(Object.assign({ t: 'state', seat: p.seat, timerLeft: left, timerSec: room.timerSec, ready: [...room.ready], rematch: [...(room.rematch || [])] }, g.view(p.seat)));
  }
  schedule(room);
}

// Oyun bitəndə manat: qalibə çox, iştirakçıya az (botlarla oynayanda daha az, sui-istifadə olmasın)
function giveRewards(room, g) {
  const real = humans(room).length >= 2;
  if (room.pub && real) { const h = room.players.find(x => x.id === room.host); social.recordTable((h ? h.name : 'Masa') + ' masası'); }
  for (const p of humans(room)) {
    if (!p.conn || p.seat == null) continue;
    const won = g.winnerUnit === g.unitOf(p.seat);
    const amount = real ? (won ? CAT.REWARD_WIN : CAT.REWARD_PLAY) : (won ? CAT.REWARD_BOT_WIN : CAT.REWARD_BOT_PLAY);
    const uid = auth.verify(p.token);
    if (uid && real) social.record(uid, won, { fish: g.hl.fish, game: roomGame(room) });
    if (uid) social.reward(uid, amount).then((money) => { if (money != null) p.conn && p.conn.send({ t: 'reward', amount, account: true }); }).catch(() => {});
    else p.conn.send({ t: 'reward', amount, account: false });
  }
}

function broadcast(room, obj, exceptId) {
  for (const p of room.players) if (p.conn && p.id !== exceptId) p.conn.send(obj);
}

function startGame(room) {
  clearTimeout(room.startTimer); room.startTimer = null;
  clearTimeout(room.fillTimer); room.fillTimer = null; room.fillAt = 0;
  clearTimeout(room.nextTimer); room.nextTimer = null;
  room.ready = new Set();
  room.players.forEach((x, i) => { x.seat = i; });
  room.game = roomGame(room) === 'uno'
    ? new UnoGame(room.players.length, { target: room.target, rules: room.unoRules })
    : new Game(room.players.length, { target: room.target, mode: room.mode, rule13: room.rule13, bazar: room.bazar });
  room.seenBonus = 0;
  room.rewarded = false; room.rematch = new Set();
  room.turnStart = Date.now();
  sync(room);
}

function fillWithBots(room, level) {
  while (room.players.length < room.max) {
    const b = makeBot(room, level);
    b.seat = room.players.length;
    room.players.push(b);
  }
}

function destroyRoom(room) {
  for (const k of ['autoTimer', 'nextTimer', 'startTimer', 'fillTimer']) clearTimeout(room[k]);
  rooms.delete(room.pin);
}

function advanceRound(room) {
  const g = room.game;
  clearTimeout(room.nextTimer); room.nextTimer = null;
  room.ready = new Set();
  if (g && room.game === g && g.nextRound()) { room.turnStart = Date.now(); sync(room); }
}

function schedule(room) {
  clearTimeout(room.autoTimer);
  room.autoTimer = null;
  const g = room.game;
  if (!g) return;
  if (g.phase === 'roundEnd') {
    if (!room.nextTimer) room.nextTimer = setTimeout(() => advanceRound(room), NEXT_ROUND_MS);
    return;
  }
  if (g.phase !== 'play') return;
  const p = room.players.find(x => x.seat === g.turn);
  if (!p) return;
  if (p.bot) room.autoTimer = setTimeout(() => autoMove(room, p, p.level), FAST ? 3 : 800 + Math.random() * 900);
  else if (!p.conn) room.autoTimer = setTimeout(() => autoMove(room, p, 'mid'), OFFLINE_AUTOPLAY_MS);
  else if (room.timerSec) room.autoTimer = setTimeout(() => autoMove(room, p, 'mid', true), Math.max(500, room.turnStart + room.timerSec * 1000 - Date.now()));
}

function autoMove(room, p, level, timeout) {
  const g = room.game;
  if (!g || g.phase !== 'play' || g.turn !== p.seat) return;
  if (!p.bot && p.conn && !timeout) return;
  if (roomGame(room) === 'uno') { unoAutoMove(room, p, level, timeout); return; }
  const a = botAction(g, p.seat, level);
  if (a && a.type === 'play') g.play(p.seat, a.i, a.side, p.bot);
  else if (a && a.type === 'draw') g.draw(p.seat);
  else return;
  if (timeout && p.conn) p.conn.send({ t: 'notice', text: 'Vaxt bitdi, gediş sənin yerinə edildi' });
  if (g.lastEvent) room.turnStart = Date.now();
  sync(room);
}

// UNO: bot (və ya vaxtı bitən / oflayn insan) bir addım atır
function unoAutoMove(room, p, level, timeout) {
  const g = room.game;
  const human = !p.bot;
  const a = unoBot(g, p.seat, level, { human });
  let r = null;
  if (a) {
    if (a.type === 'color') r = g.mustColor === p.seat ? g.setColor(p.seat, a.color) : null;
    else if (a.type === 'catch') { r = g.catchUno(p.seat); }
    else if (a.type === 'play') { if (a.uno) g.callUno(p.seat); r = g.play(p.seat, a.i, a.color); }
    else if (a.type === 'draw') r = g.draw(p.seat);
    else if (a.type === 'pass') r = g.pass(p.seat);
  }
  if (!r || r.error) { // ehtiyat: donub qalmasın
    if (g.mustColor === p.seat) g.setColor(p.seat, 'r');
    else if (g.drawnIdx != null) g.pass(p.seat);
    else if (g.canDraw(p.seat) || g.pend) g.draw(p.seat);
  }
  if (timeout && p.conn) p.conn.send({ t: 'notice', text: 'Vaxt bitdi, gediş sənin yerinə edildi' });
  room.turnStart = Date.now();
  sync(room);
}

function removeFromRoom(p) {
  const room = p.room;
  if (!room) return;
  p.room = null;
  const g = room.game;
  const running = g && g.phase !== 'over';
  const others = room.players.filter(x => x !== p && !x.bot);
  if (running && others.length) {
    // oyun gedirsə, çıxanın yerinə bot qoşulur
    const b = makeBot(room, 'mid');
    b.seat = p.seat;
    room.players[room.players.indexOf(p)] = b;
    if (room.host === p.id) room.host = others[0].id;
    broadcast(room, { t: 'notice', text: `${p.name} çıxdı, yerinə ${b.name} qoşuldu` });
    sync(room);
    return;
  }
  room.players = room.players.filter(x => x !== p);
  if (room.game) { room.game = null; clearTimeout(room.nextTimer); room.nextTimer = null; }
  room.players.forEach((x, i) => { x.seat = i; });
  if (!humans(room).length) { destroyRoom(room); return; }
  // botlar yalnız həmin oyun üçün idi: oyun bitdisə lobbidə qalan botları saxlayırıq, amma masa sahibi insan olmalıdır
  if (room.host === p.id) room.host = humans(room)[0].id;
  if (room.quick) { clearTimeout(room.startTimer); room.startTimer = null; }
  sync(room);
}

function pushChatLog(p) {
  if (p.room && p.conn) p.conn.send({ t: 'chatlog', log: p.room.chat });
}

function announcePeer(room, p) {
  broadcast(room, { t: 'peer-reset', id: p.id }, p.id);
}

function listTables(game) {
  const out = [];
  game = gameOf(game);
  for (const room of rooms.values()) {
    if (roomGame(room) !== game) continue;
    if (!room.pub || room.game || room.players.length >= room.max) continue;
    const host = room.players.find(x => x.id === room.host);
    out.push({ pin: room.pin, host: host ? host.name : '?', avatar: host ? host.avatar : null, count: room.players.length, max: room.max, target: room.target, timer: room.timerSec, quick: room.quick, game });
  }
  return out.slice(0, 30);
}

function joinRoom(p, room) {
  p.room = room; p.seat = room.players.length;
  room.players.push(p);
  room.lastActive = Date.now();
  announcePeer(room, p);
  if (room.quick && room.players.length >= room.max && !room.startTimer) {
    room.startTimer = setTimeout(() => { room.startTimer = null; if (!room.game && room.players.length >= 2) startGame(room); }, START_FULL_MS);
  }
  sync(room); pushChatLog(p);
}

function quickPlay(p, max, mode, game) {
  game = gameOf(game);
  mode = pickMode(mode);
  max = [2, 3, 4].includes(max) ? max : 4;
  let room = null;
  for (const r of rooms.values()) if (r.quick && !r.game && roomGame(r) === game && r.max === max && r.mode === mode && r.players.length < r.max) { room = r; break; }
  if (room) { joinRoom(p, room); return; }
  room = makeRoom(p, { max, mode, pub: true, quick: true, gameType: game });
  if (!room) { p.conn && p.conn.send({ t: 'error', text: 'Masa açmaq olmadı, bir azdan yenə yoxla' }); return; }
  room.fillAt = Date.now() + FILL_BOTS_MS;
  room.fillTimer = setTimeout(() => {
    room.fillTimer = null; room.fillAt = 0;
    if (room.game || !room.players.length) return;
    fillWithBots(room, 'mid');
    startGame(room);
  }, FILL_BOTS_MS);
  sync(room); pushChatLog(p);
}

// ---------- Mesajlar ----------
function handleDisconnect(conn) {
  const p = conn.player;
  if (!p || p.conn !== conn) return;
  p.conn = null;
  p.lastSeen = Date.now();
  const room = p.room;
  if (!room) return;
  sync(room);
  if (!room.game) {
    // Gözləmə otağında 60 saniyədən çox oflayn qalanı çıxar
    setTimeout(() => { if (!p.conn && p.room === room && !room.game) removeFromRoom(p); }, 60000);
  }
}

function onMessage(conn, text) {
  let m;
  try { m = JSON.parse(text); } catch (e) { return; }
  if (!m || typeof m !== 'object') return;

  // sel qarşısı: saniyədə 40-dan çox mesaj atılırsa, artıqlar buraxılır
  const now = Date.now();
  if (now - (conn.winStart || 0) > 1000) { conn.winStart = now; conn.winCount = 0; }
  if (++conn.winCount > 40) return;

  if (m.t === 'hello') {
    const token = String(m.token || '');
    if (token.length < 8 || token.length > 64) return;
    let p = players.get(token);
    if (!p) {
      p = { id: rid(4), token, name: cleanName(m.name), avatar: cleanAvatar(m.avatar) || pick(AVATARS, crypto.randomInt(0, 100)), conn: null, room: null, seat: null };
      players.set(token, p);
    } else if (!p.room) { if (m.name) p.name = cleanName(m.name); if (cleanAvatar(m.avatar)) p.avatar = m.avatar; }
    if (p.conn && p.conn !== conn) { const old = p.conn; p.conn = null; old.player = null; try { old.socket.destroy(); } catch (e) {} }
    p.uid = auth.verify(token); // hesabı olmayan qonaqda null
    p.conn = conn; conn.player = p;
    conn.send({ t: 'hi', id: p.id, name: p.name, avatar: p.avatar });
    if (p.room) { p.room.lastActive = Date.now(); announcePeer(p.room, p); sync(p.room); pushChatLog(p); }
    return;
  }

  const p = conn.player;
  if (!p) return;
  if (p.room) p.room.lastActive = now;

  switch (m.t) {
    case 'rename': {
      if (p.room) return;
      if (pf.has(m.name)) { conn.send({ t: 'error', text: 'Uyğunsuz söz işlətmək olmaz' }); return; }
      p.name = cleanName(m.name);
      if (cleanAvatar(m.avatar)) p.avatar = m.avatar;
      conn.send({ t: 'hi', id: p.id, name: p.name, avatar: p.avatar });
      break;
    }
    case 'create': {
      if (p.room) return;
      if (gameOf(m.game) === 'uno' && !UNO_READY) { conn.send({ t: 'error', text: UNO_SOON }); return; }
      const room = makeRoom(p, { gameType: m.game, max: m.max, target: m.target, timer: m.timer, pub: m.pub, mode: m.mode, rule13: !!m.r13, bazar: m.bazar, uno: m.uno });
      if (!room) { conn.send({ t: 'error', text: 'Masa açmaq olmadı, bir azdan yenə yoxla' }); return; }
      sync(room); pushChatLog(p);
      break;
    }
    case 'practice': { // botlarla məşq: dərhal başlayır
      if (p.room) return;
      if (gameOf(m.game) === 'uno' && !UNO_READY) { conn.send({ t: 'error', text: UNO_SOON }); return; }
      const total = [2, 3, 4].includes(m.max) ? m.max : 2;
      const room = makeRoom(p, { gameType: m.game, max: total, target: m.target, timer: 0, mode: m.mode, rule13: !!m.r13, bazar: m.bazar, uno: m.uno });
      if (!room) { conn.send({ t: 'error', text: 'Masa açmaq olmadı, bir azdan yenə yoxla' }); return; }
      room.botLevel = pickLevel(m.level);
      fillWithBots(room, room.botLevel);
      startGame(room);
      pushChatLog(p);
      break;
    }
    case 'quick': {
      if (p.room) return;
      if (gameOf(m.game) === 'uno' && !UNO_READY) { conn.send({ t: 'error', text: UNO_SOON }); return; }
      quickPlay(p, m.max, m.mode, m.game);
      break;
    }
    case 'tables': {
      conn.send({ t: 'tables', game: gameOf(m.game), list: listTables(m.game), online: [...players.values()].filter((x) => x.conn).length });
      break;
    }
    case 'join': {
      if (p.room) return;
      const room = rooms.get(String(m.pin || '').trim());
      if (!room) { conn.send({ t: 'error', text: 'Belə PİN-li masa tapılmadı' }); return; }
      if (room.game) { conn.send({ t: 'error', text: 'Bu masada oyun artıq gedir' }); return; }
      if (room.players.length >= room.max) { conn.send({ t: 'error', text: 'Masa doludur' }); return; }
      joinRoom(p, room);
      break;
    }
    case 'addbot': {
      const room = p.room;
      if (!room || room.host !== p.id || room.game || room.players.length >= room.max) return;
      const b = makeBot(room, m.level);
      b.seat = room.players.length;
      room.players.push(b);
      sync(room);
      break;
    }
    case 'kickbot': {
      const room = p.room;
      if (!room || room.host !== p.id || room.game) return;
      const b = room.players.find(x => x.id === m.id && x.bot);
      if (!b) return;
      room.players = room.players.filter(x => x !== b);
      room.players.forEach((x, i) => { x.seat = i; });
      sync(room);
      break;
    }
    case 'partner': { // masa sahibi öz tərəfdaşını seçir (üzbəüz yer)
      const room = p.room;
      if (!room || room.host !== p.id || room.game || room.players.length !== 4) return;
      const a = room.players.findIndex(x => x.id === m.id), h = room.players.indexOf(p), b = (h + 2) % 4;
      if (a < 0 || a === h) return;
      [room.players[a], room.players[b]] = [room.players[b], room.players[a]];
      room.players.forEach((x, i) => { x.seat = i; });
      sync(room);
      break;
    }
    case 'start': {
      const room = p.room;
      if (!room || room.host !== p.id) return;
      if (room.game && room.game.phase !== 'over') return;
      if (room.players.length < 2) { conn.send({ t: 'error', text: 'Başlamaq üçün ən azı 2 nəfər lazımdır' }); return; }
      startGame(room);
      break;
    }
    case 'rematch': { // Revanş: bütün insanlar razı olanda yeni oyun başlayır
      const room = p.room;
      if (!room || !room.game || room.game.phase !== 'over' || p.seat == null) return;
      room.rematch = room.rematch || new Set(); room.rematch.add(p.id);
      const need = humans(room).filter(x => x.conn);
      if (need.every(x => room.rematch.has(x.id))) { startGame(room); break; }
      sync(room);
      break;
    }
    case 'ready': { // “Davam” düyməsi: bütün insanlar hazırdırsa, növbəti raund dərhal başlayır
      const room = p.room;
      if (!room || !room.game || room.game.phase !== 'roundEnd') return;
      room.ready.add(p.id);
      const need = humans(room).filter(x => x.conn);
      if (need.every(x => room.ready.has(x.id))) advanceRound(room); else sync(room);
      break;
    }
    case 'play': {
      const room = p.room;
      if (!room || !room.game || roomGame(room) === 'uno') return;
      const r = room.game.play(p.seat, m.i | 0, m.side === 'l' ? 'l' : 'r', !!m.slam);
      if (r.error) { conn.send({ t: 'error', text: r.error }); return; }
      room.turnStart = Date.now();
      sync(room);
      break;
    }
    case 'draw': {
      const room = p.room;
      if (!room || !room.game || roomGame(room) === 'uno') return;
      const r = room.game.draw(p.seat, Number.isInteger(m.idx) ? m.idx : undefined);
      if (r.error) { conn.send({ t: 'error', text: r.error }); return; }
      sync(room);
      break;
    }
    case 'uplay': case 'udraw': case 'upass': case 'ucolor': case 'uuno': case 'ucatch': { // UNO gedişləri
      const room = p.room;
      if (!room || !room.game || roomGame(room) !== 'uno' || p.seat == null) return;
      const g = room.game;
      let r;
      if (m.t === 'uplay') r = g.play(p.seat, Number.isInteger(m.i) ? m.i : -1, String(m.color || ''));
      else if (m.t === 'udraw') r = g.draw(p.seat);
      else if (m.t === 'upass') r = g.pass(p.seat);
      else if (m.t === 'ucolor') r = g.setColor(p.seat, String(m.color || ''));
      else if (m.t === 'uuno') r = g.callUno(p.seat);
      else r = g.catchUno(p.seat);
      if (r.error) { conn.send({ t: 'error', text: r.error }); return; }
      if (['uplay', 'udraw', 'upass', 'ucolor'].includes(m.t)) room.turnStart = Date.now();
      sync(room);
      break;
    }
    case 'chat': {
      const room = p.room;
      if (!room) return;
      if (now - room.lastChat < 300) return;
      room.lastChat = now;
      const raw = String(m.text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200);
      if (!raw) return;
      const text = pf.clean(raw); // söyüş ulduzlanır; hərf-hərf yazılış kimi yayınma halında mesaj rədd edilir
      if (text === null) { conn.send({ t: 'error', text: 'Uyğunsuz söz işlətmək olmaz' }); return; }
      const msg = { t: 'chat', id: p.id, from: p.name, text, ts: now };
      room.chat.push(msg);
      if (room.chat.length > 40) room.chat.shift();
      broadcast(room, msg);
      break;
    }
    case 'react': {
      const room = p.room;
      if (!room || !REACTIONS.includes(m.e)) return;
      if (now - (p.lastReact || 0) < 700) return;
      p.lastReact = now;
      broadcast(room, { t: 'react', id: p.id, e: m.e });
      break;
    }
    case 'sig': { // səs (WebRTC) siqnalı
      const room = p.room;
      if (!room) return;
      const to = room.players.find(x => x.id === m.to);
      if (to && to.conn) to.conn.send({ t: 'sig', from: p.id, data: m.data });
      break;
    }
    case 'room-invite': { // dostu öz masana çağır: { t: 'room-invite', toUid }
      const room = p.room, toUid = String(m.toUid || '');
      if (!room || room.game) { conn.send({ t: 'error', text: 'Dəvət üçün əvvəlcə masa aç' }); return; }
      if (!p.uid || !toUid || !social.areFriends(p.uid, toUid)) { conn.send({ t: 'error', text: 'Yalnız dostları dəvət edə bilərsən' }); return; }
      if (room.players.length >= room.max) { conn.send({ t: 'error', text: 'Masa doludur' }); return; }
      const to = findByUid(toUid);
      if (!to) { conn.send({ t: 'error', text: 'Dost hazırda onlayn deyil' }); return; }
      if (to.room === room) return;
      p.invAt = p.invAt || {};
      if (now - (p.invAt[toUid] || 0) < INVITE_GAP_MS) return; // spam qarşısı
      p.invAt[toUid] = now;
      to.conn.send({ t: 'invite', from: p.name, pin: room.pin, game: roomGame(room) });
      conn.send({ t: 'invite-sent', name: to.name });
      break;
    }
    case 'leave': {
      removeFromRoom(p);
      conn.send({ t: 'left' });
      break;
    }
  }
}

// ---------- Təmizlik ----------
const sweeper = setInterval(() => {
  const now = Date.now();
  for (const room of [...rooms.values()]) {
    const online = humans(room).some(x => x.conn);
    if (!online && now - room.lastActive > ROOM_IDLE_MS) {
      for (const x of humans(room)) x.room = null;
      destroyRoom(room);
    }
  }
  for (const [token, p] of [...players]) {
    if (!p.conn && !p.room && now - (p.lastSeen || 0) > 30 * 60 * 1000) players.delete(token);
  }
}, 60000);
sweeper.unref();

server.listen(PORT, () => console.log('Dominoxana işləyir: http://localhost:' + PORT));

module.exports = { server, rooms, players, liveStatus, findByUid };
