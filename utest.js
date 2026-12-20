'use strict';
// Mərhələ 1 testi: oyuna görə ayrı klan, ortaq manat, köhnə datanın miqrasiyası, dost statusu və masa dəvəti.
// Server eyni prosesdə qalxır (rooms/players-ə birbaşa baxmaq üçün); data müvəqqəti fayldadır.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 3927;
const DATA = path.join(os.tmpdir(), 'utest-data-' + process.pid + '.json');
process.env.PORT = PORT; process.env.DOMINO_FAST = '1'; process.env.MAIL_DEV = '1';
process.env.DATA_FILE = DATA; process.env.SESSION_SECRET = 'utest-secret';
delete process.env.UPSTASH_REDIS_REST_URL;

// ---- KÖHNƏ formatda baza: u.clan, u.cinv (massiv), db.clans['#ad'], oyuna aid olmayan wallet ----
fs.writeFileSync(DATA, JSON.stringify({
  users: {
    pA: { name: 'Ali', img: '', friends: ['pB'], req: [], clan: '#qartal', cinv: [], wallet: { v: 2, money: 400, owned: ['tile:qoz'], skin: 'qoz', table: 'yasil', avatar: '', bonusAt: 0 } },
    pB: { name: 'Bob', img: '', friends: ['pA'], req: [], clan: '', cinv: ['#qartal'] },
    pC: { name: 'Cem', img: '', friends: [], req: [] },
  },
  names: { '#ali': 'pA', '#bob': 'pB', '#cem': 'pC' },
  clans: { '#qartal': { name: 'Qartal', members: ['pA'], msgs: [{ from: 'Ali', text: 'köhnə mesaj' }] } },
  dm: {}, emails: {}, tday: { d: '', t: {} },
}));

const CAT = require('./catalog');
const auth = require('./auth');
const social = require('./social');
const { server, rooms, liveStatus } = require('./server');

const TOK = { A: auth.sign('pA'), B: auth.sign('pB'), C: auth.sign('pC') };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 3000) { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return; await sleep(15); } throw new Error('vaxt bitdi: ' + fn); }
const api = async (who, a, extra = {}) => {
  const r = await fetch(`http://localhost:${PORT}/api`, { method: 'POST', body: JSON.stringify({ a, token: TOK[who], ...extra }) });
  const d = await r.json(); return { ok: r.ok, d };
};
function client(token, name) {
  const c = { id: null, room: null, errors: [], invites: [], sent: [], tables: null };
  c.open = () => new Promise((res) => {
    c.ws = new WebSocket(`ws://localhost:${PORT}/ws`);
    c.ws.onopen = () => c.ws.send(JSON.stringify({ t: 'hello', token, name }));
    c.ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === 'hi') { c.id = m.id; res(); } else if (m.t === 'room') c.room = m; else if (m.t === 'error') c.errors.push(m.text);
      else if (m.t === 'invite') c.invites.push(m); else if (m.t === 'invite-sent') c.sent.push(m); else if (m.t === 'tables') c.tables = m;
      else if (m.t === 'left') c.room = null;
    };
  });
  c.send = (o) => c.ws.send(JSON.stringify(o));
  return c;
}

(async () => {
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://localhost:${PORT}/health`)).ok) break; } catch (_) { await sleep(30); } }
  await social.ready; await sleep(1200); // miqrasiya fayla yazılsın

  // ===== 1. Katalog: UNO elementləri, ortaq manat =====
  for (const k of ['cardbacks', 'unotables', 'unosounds', 'unofx']) {
    assert.strictEqual(Object.values(CAT[k])[0].p, 0, k + ': ilk element pulsuz olmalıdır');
    for (const [id, v] of Object.entries(CAT[k])) for (const l of ['az', 'en', 'ru', 'tr']) assert(v.n[l], `${k}.${id} ${l} tərcüməsi yoxdur`);
  }
  assert.strictEqual(CAT.price('cardback', 'qara'), 80); assert.strictEqual(CAT.price('unofx', 'konfeti'), 90);
  assert.strictEqual(CAT.price('cardback', 'yoxdur'), null); assert.strictEqual(CAT.price('__proto__', 'x'), null);
  assert.strictEqual(CAT.price('tile', 'qizil'), 500, 'Domino qiymətləri dəyişməməlidir');
  let w = CAT.norm({ v: 2, money: 50, owned: ['tile:qoz'], skin: 'qoz' }); // köhnə pul kisəsi
  assert.strictEqual(w.cardback, 'standart'); assert.strictEqual(w.unotable, 'standart'); assert.strictEqual(w.skin, 'qoz');
  let r = CAT.apply({ money: 300 }, 'buy', 'cardback', 'qara'); assert.strictEqual(r.w.money, 220); assert.strictEqual(r.w.cardback, 'qara');
  r = CAT.apply(r.w, 'buy', 'tile', 'sedef'); assert.strictEqual(r.w.money, 130, 'Domino və UNO eyni balansdan ödənir');
  assert.strictEqual(CAT.apply({ money: 10 }, 'buy', 'unofx', 'atesfeshan').err, 'nomoney');
  console.log('OK: katalog (UNO + ortaq manat)');

  // ===== 2. Köhnə datanın miqrasiyası =====
  let me = (await api('A', 'me', { game: 'domino' })).d;
  assert(me.clan && me.clan.name === 'Qartal', 'köhnə u.clan Domino klanı kimi oxunmalıdır');
  assert.strictEqual(me.clan.members.length, 1); assert(me.msgs === undefined || Array.isArray(me.msgs));
  assert.strictEqual((await api('A', 'me', { game: 'uno' })).d.clan, null, 'UNO klanı olmamalıdır');
  const cm = (await api('A', 'me', { game: 'domino', chat: 'clan' })).d.msgs; assert.strictEqual(cm[0].text, 'köhnə mesaj', 'klan mesajları itməməlidir');
  const bd = (await api('B', 'me', { game: 'domino' })).d; assert.strictEqual(bd.cinv.length, 1); assert.strictEqual(bd.cinv[0].name, 'Qartal');
  assert.strictEqual((await api('B', 'me', { game: 'uno' })).d.cinv.length, 0, 'köhnə dəvət yalnız Dominoda görünməlidir');
  assert.strictEqual((await api('A', 'wallet', {})).d.wallet.money, 400, 'wallet itməməlidir');
  assert(Object.hasOwn(JSON.parse(fs.readFileSync(DATA, 'utf8')).clans, 'domino:#qartal'), 'klan açarı game:#ad olmalıdır');
  const saved = JSON.parse(fs.readFileSync(DATA, 'utf8'));
  assert(!('clan' in saved.users.pA) && saved.users.pA.clans.domino === 'domino:#qartal' && saved.users.pA.clans.uno === '');
  assert(Array.isArray(saved.users.pB.cinv.domino) && saved.users.pB.cinv.domino[0] === 'domino:#qartal');
  assert.strictEqual(saved.clans['domino:#qartal'].game, 'domino');
  console.log('OK: köhnə data miqrasiyası');

  // ===== 3. Oyuna görə ayrı klan =====
  assert.strictEqual((await api('A', 'clan', { game: 'uno', name: 'Qartal' })).d.clan.name, 'Qartal'); // eyni ad, başqa oyun: toqquşmur
  assert.strictEqual((await api('A', 'me', { game: 'domino' })).d.clan.name, 'Qartal');
  const keys = Object.keys(JSON.parse(fs.readFileSync(DATA, 'utf8')).clans);
  await sleep(1100);
  const keys2 = Object.keys(JSON.parse(fs.readFileSync(DATA, 'utf8')).clans).sort();
  assert.deepStrictEqual(keys2, ['domino:#qartal', 'uno:#qartal']);
  assert.strictEqual((await api('A', 'clan', { game: 'uno', name: 'Yeni' })).ok, false, 'oyunda yalnız bir klan');
  // dəvət: UNO klanına
  assert.strictEqual((await api('A', 'claninvite', { game: 'uno', name: 'Cem' })).ok, true);
  assert.strictEqual((await api('C', 'me', { game: 'domino' })).d.cinv.length, 0, 'UNO dəvəti Dominoda görünməməlidir');
  const inv = (await api('C', 'me', { game: 'uno' })).d.cinv; assert.strictEqual(inv.length, 1); assert(inv[0].id.startsWith('uno:#'));
  assert.strictEqual((await api('C', 'clanaccept', { game: 'domino', clan: inv[0].id })).ok, false, 'UNO klanına Domino sorğusu ilə qoşulmaq olmaz');
  assert.strictEqual((await api('C', 'clanaccept', { game: 'uno', clan: inv[0].id })).d.clan.members.length, 2);
  assert.strictEqual((await api('C', 'me', { game: 'domino' })).d.clan, null, 'Cem Dominoda klansızdır');
  assert.strictEqual((await api('A', 'claninvite', { game: 'domino', name: 'Cem' })).ok, true, 'Cem UNO klanındadır, Domino klanına dəvət olunur');
  await api('C', 'clandecline', { game: 'domino', clan: 'domino:#qartal' });
  assert.strictEqual((await api('C', 'me', { game: 'domino' })).d.cinv.length, 0);
  // klan çatı oyuna görə ayrıdır
  await api('A', 'send', { game: 'uno', to: 'clan', text: 'uno klan mesajı' });
  assert.deepStrictEqual((await api('C', 'me', { game: 'uno', chat: 'clan' })).d.msgs.map((m) => m.text), ['uno klan mesajı']);
  assert(!(await api('A', 'me', { game: 'domino', chat: 'clan' })).d.msgs.some((m) => m.text === 'uno klan mesajı'), 'mesaj Domino klanına düşməməlidir');
  assert.strictEqual((await api('C', 'send', { game: 'domino', to: 'clan', text: 'salam' })).ok, false, 'Dominoda klanı yoxdur');
  // reytinq: klan cədvəli yalnız həmin oyunun klanları
  social.record('pA', true, { game: 'uno' }); social.record('pA', true, { game: 'uno' }); social.record('pA', true, { game: 'domino' });
  const ru = (await api('A', 'rating', { game: 'uno' })).d.clans, rd = (await api('A', 'rating', { game: 'domino' })).d.clans;
  assert.strictEqual(ru.length, 1); assert.strictEqual(ru[0].wins, 2); assert(ru[0].mine);
  assert.strictEqual(rd.length, 1); assert.strictEqual(rd[0].wins, 1); assert(rd[0].mine);
  // klandan çıxış yalnız həmin oyuna təsir edir
  await api('C', 'leaveclan', { game: 'domino' });
  assert.strictEqual((await api('C', 'me', { game: 'uno' })).d.clan.name, 'Qartal', 'Domino-dan çıxış UNO klanını silməməlidir');
  await api('C', 'leaveclan', { game: 'uno' });
  assert.strictEqual((await api('C', 'me', { game: 'uno' })).d.clan, null);
  console.log('OK: oyuna görə ayrı klan');

  // ===== 4. Ortaq manat (API) =====
  await api('A', 'buy', { kind: 'cardback', item: 'qara' });   // UNO, 80
  await api('A', 'buy', { kind: 'tile', item: 'sedef' });      // Domino, 90
  const wa = (await api('A', 'wallet', {})).d.wallet;
  assert.strictEqual(wa.money, 400 - 80 - 90, 'hər iki mağaza eyni wallet.money-dən ödəyir');
  assert(wa.owned.includes('cardback:qara') && wa.owned.includes('tile:sedef') && wa.owned.includes('tile:qoz'));
  assert.strictEqual(wa.cardback, 'qara'); assert.strictEqual(wa.skin, 'sedef');
  assert.strictEqual(await social.reward('pA', 25), 255, 'oyun mükafatı da eyni balansa düşür');
  console.log('OK: ortaq manat');

  // ===== 5. Dost statusu + masaya dəvət =====
  const a = client(TOK.A, 'Ali'), b = client(TOK.B, 'Bob'), c = client(TOK.C, 'Cem'), g = client('guesttoken-123456', 'Qonaq');
  assert.strictEqual(liveStatus('pA').s, 'offline');
  await Promise.all([a.open(), b.open(), c.open(), g.open()]);
  assert.strictEqual(liveStatus('pA').s, 'online'); assert.strictEqual(liveStatus(null).s, 'offline');
  let fr = (await api('B', 'me', { game: 'domino' })).d.friends; assert.strictEqual(fr[0].live.s, 'online', 'dostun statusu API-də görünməlidir');
  a.send({ t: 'room-invite', toUid: 'pB' }); await until(() => a.errors.length); // otaq yoxdur
  a.errors.length = 0;
  a.send({ t: 'create', max: 3 }); await until(() => a.room);
  const pin = a.room.pin;
  let st = liveStatus('pA'); assert.strictEqual(st.s, 'lobby'); assert.strictEqual(st.pin, pin); assert.strictEqual(st.game, 'domino');
  fr = (await api('B', 'me', { game: 'domino' })).d.friends; assert.deepStrictEqual(fr[0].live, { s: 'lobby', pin, game: 'domino' });
  a.send({ t: 'room-invite', toUid: 'pB' });
  await until(() => b.invites.length);
  assert.deepStrictEqual(b.invites[0], { t: 'invite', from: 'Ali', pin, game: 'domino' });
  await until(() => a.sent.length); assert.strictEqual(a.sent[0].name, 'Bob');
  a.send({ t: 'room-invite', toUid: 'pC' }); await until(() => a.errors.length); // pC dost deyil
  assert(a.errors[0].includes('dostları')); a.errors.length = 0;
  assert.strictEqual(c.invites.length, 0, 'dost olmayana dəvət getməməlidir');
  g.send({ t: 'create', max: 2 }); await until(() => g.room);
  g.send({ t: 'room-invite', toUid: 'pA' }); await until(() => g.errors.length); // qonağın uid-i yoxdur
  assert.strictEqual(a.invites.length, 0);
  // qəbul: Bob PİN-ə qoşulur, oyun başlayır → 'ingame'
  b.send({ t: 'join', pin }); await until(() => b.room && b.room.players.length === 2);
  a.send({ t: 'start' }); await until(() => rooms.get(pin).game);
  assert.deepStrictEqual(liveStatus('pB'), { s: 'ingame', pin, game: 'domino' });
  a.send({ t: 'room-invite', toUid: 'pB' }); await sleep(120); // oyun gedirsə dəvət olunmur
  assert(a.errors.length && b.invites.length === 1);
  a.errors.length = 0;
  // UNO otağı: dəvətdə game: 'uno'
  b.send({ t: 'leave' }); a.send({ t: 'leave' }); await until(() => !a.room && !b.room);
  a.send({ t: 'create', max: 2 }); await until(() => a.room);
  rooms.get(a.room.pin).gameType = 'uno'; // UNO mühərriki 2-ci mərhələdədir; burada yalnız dəvətin game sahəsini yoxlayırıq
  assert.strictEqual(liveStatus('pA').game, 'uno');
  await sleep(80); a.send({ t: 'room-invite', toUid: 'pB' }); await until(() => b.invites.length === 2);
  assert.strictEqual(b.invites[1].game, 'uno'); assert.strictEqual(b.invites[1].pin, a.room.pin);
  // oflayn
  b.ws.close(); await until(() => liveStatus('pB').s === 'offline');
  a.send({ t: 'room-invite', toUid: 'pB' }); await until(() => a.errors.length); assert(a.errors[0].includes('onlayn'));
  console.log('OK: canlı status + masa dəvəti');

  // ===== 6. Açıq masalar oyuna görə; UNO mühərriki hələ yoxdur =====
  a.send({ t: 'leave' }); await until(() => !a.room);
  a.send({ t: 'create', max: 2, pub: true }); await until(() => a.room);
  c.send({ t: 'tables', game: 'domino' }); await until(() => c.tables); assert(c.tables.list.some((x) => x.pin === a.room.pin));
  c.tables = null; c.send({ t: 'tables', game: 'uno' }); await until(() => c.tables); assert(!c.tables.list.some((x) => x.pin === a.room.pin), 'Domino masası UNO siyahısında olmamalıdır');
  // UNO artıq hazırdır: UNO masası yaranır, yalnız UNO siyahısında görünür
  c.send({ t: 'create', game: 'uno', pub: true, max: 2 }); await until(() => c.room && c.room.game === 'uno');
  assert.strictEqual(c.room.target, 200, 'UNO standart hədəf 200'); assert.strictEqual(c.errors.length, 0);
  const d2 = client('guesttoken-654321', 'Dəniz'); await d2.open();
  d2.send({ t: 'tables', game: 'uno' }); await until(() => d2.tables); assert(d2.tables.list.some((x) => x.pin === c.room.pin && x.game === 'uno'));
  d2.tables = null; d2.send({ t: 'tables', game: 'domino' }); await until(() => d2.tables); assert(!d2.tables.list.some((x) => x.pin === c.room.pin), 'UNO masası Domino siyahısında olmamalıdır');
  console.log('OK: açıq masalar oyuna görə');

  console.log('MƏRHƏLƏ 1 TESTİ (utest) UĞURLU');
})().then(() => { try { fs.unlinkSync(DATA); } catch (_) {} process.exit(0); })
  .catch((e) => { console.error('XƏTA:', e); try { fs.unlinkSync(DATA); } catch (_) {} process.exit(1); });
