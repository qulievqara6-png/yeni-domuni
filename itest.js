'use strict';
// İnteqrasiya testi: server + 3 real WebSocket müştəri
const { spawn } = require('child_process');
const assert = require('assert');
const PORT = 3917;

function client(name, token) {
  const c = { name, token, id: null, room: null, state: null, chat: [], sigs: [], errors: [], notices: [], reacts: [], tables: null, left: false };
  c.open = () => new Promise((res) => {
    c.ws = new WebSocket(`ws://localhost:${PORT}/ws`);
    c.ws.onopen = () => { c.ws.send(JSON.stringify({ t: 'hello', token, name })); };
    c.ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === 'hi') { c.id = m.id; res(); }
      else if (m.t === 'room') c.room = m;
      else if (m.t === 'state') c.state = m;
      else if (m.t === 'chat') c.chat.push(m);
      else if (m.t === 'sig') c.sigs.push(m);
      else if (m.t === 'error') c.errors.push(m.text);
      else if (m.t === 'notice') c.notices.push(m.text);
      else if (m.t === 'react') c.reacts.push(m);
      else if (m.t === 'tables') c.tables = m.list;
      else if (m.t === 'left') { c.left = true; c.room = null; c.state = null; }
    };
  });
  c.send = (o) => c.ws.send(JSON.stringify(o));
  return c;
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 4000) { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return; await sleep(15); } throw new Error('vaxt bitdi: ' + fn); }

(async () => {
  const srv = spawn('node', ['server.js'], { env: Object.assign({}, process.env, { PORT, DOMINO_FAST: '1' }), stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => srv.stdout.once('data', r));
  try {
    const res = await fetch(`http://localhost:${PORT}/`);
    assert.strictEqual(res.status, 200);
    assert((await res.text()).includes('Hikmətin Bərbəri'));

    const a = client('Əli', 'token-aaaaaaaa'), b = client('Leyla', 'token-bbbbbbbb'), c = client('Vüqar', 'token-cccccccc'), d = client('Nigar', 'token-dddddddd');
    await Promise.all([a.open(), b.open(), c.open(), d.open()]);

    // masa aç / qoşul
    a.send({ t: 'create', max: 3 });
    await until(() => a.room);
    const pin = a.room.pin; assert(/^\d{4}$/.test(pin));
    b.send({ t: 'join', pin: '9999' }); await until(() => b.errors.length); // yanlış PİN
    b.send({ t: 'join', pin }); await until(() => b.room && b.room.players.length === 2);
    c.send({ t: 'join', pin }); await until(() => c.room && c.room.players.length === 3);
    d.send({ t: 'join', pin }); await until(() => d.errors.length); // masa dolu
    assert.strictEqual(d.errors[0], 'Masa doludur');
    b.send({ t: 'start' }); await sleep(100); assert(!b.state, 'host olmayan başlada bilməz');

    // çat və səs siqnalı
    b.send({ t: 'chat', text: 'Salam' });
    await until(() => a.chat.length && c.chat.length);
    // söyüş filtri: çatda ulduzlanır, hərf-hərf yazılış rədd edilir
    await sleep(350);
    b.send({ t: 'chat', text: 'sən siktir get' });
    await until(() => a.chat.length >= 2);
    assert.strictEqual(a.chat[1].text, 'sən ****** get');
    await sleep(350);
    b.send({ t: 'chat', text: 's i k t i r' });
    await until(() => b.errors.some(x => x.includes('Uyğunsuz')));
    assert.strictEqual(a.chat.length, 2, 'rədd edilmiş mesaj çatmamalıdır');
    b.errors.length = 0;
    a.send({ t: 'sig', to: c.id, data: { sid: 'x', cand: { candidate: 'test' } } });
    await until(() => c.sigs.length);
    assert.strictEqual(c.sigs[0].from, a.id);
    assert.strictEqual(b.sigs.length, 0, 'siqnal yalnız hədəfə getməlidir');
    d.send({ t: 'sig', to: a.id, data: {} }); await sleep(80); assert.strictEqual(a.sigs.length, 0, 'masadan kənar siqnal keçməməlidir');

    // oyun
    a.send({ t: 'start' });
    await until(() => a.state && b.state && c.state);
    assert.strictEqual(a.state.n, 3);
    assert.strictEqual(a.state.hand.length, 7);
    assert(!JSON.stringify(a.state).includes('"hands"') || a.state.result === null, 'başqasının daşları görünməməlidir');

    // Leyla bağlantını kəsir və qayıdır (token ilə)
    const oldHand = JSON.stringify(b.state.hand);
    b.ws.close(); await sleep(150);
    const b2 = client('Leyla', 'token-bbbbbbbb'); await b2.open();
    await until(() => b2.state);
    assert.strictEqual(JSON.stringify(b2.state.hand), oldHand, 'yenidən qoşulanda əli qalmalıdır');
    assert.strictEqual(b2.id, b.id);
    const players = { [a.id]: a, [b2.id]: b2, [c.id]: c };
    b2.state.seat; // seat cavabdan
    const bySeat = {}; for (const p of Object.values(players)) bySeat[p.state.seat] = p;

    // tam oyun: təsadüfi gedişlərlə sona qədər
    let moves = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < 60000) {
      const any = bySeat[0].state;
      if (any.phase === 'over') break;
      if (any.phase === 'roundEnd') { await sleep(30); continue; } // server 9 san sonra davam edir – testdə sürətli keçmək üçün aşağıda
      const p = bySeat[any.turn];
      const st = p.state;
      if (st.turn !== any.turn) { await sleep(5); continue; }
      const before = JSON.stringify(st.chain) + st.bazar + st.hand.length + st.round;
      if (st.moves.length) { const m = st.moves[0]; p.send({ t: 'play', i: m.i, side: m.sides[0] }); }
      else if (st.canDraw) p.send({ t: 'draw' });
      else { await sleep(5); continue; }
      moves++;
      await until(() => JSON.stringify(p.state.chain) + p.state.bazar + p.state.hand.length + p.state.round !== before || p.state.turn !== any.turn, 2000).catch(() => {});
    }
    console.log('gediş sayı:', moves);
    if (bySeat[0].state.phase !== 'over') console.log('(raund arası 9 san gözləmə səbəbindən test vaxtı bitdi – normaldır)', bySeat[0].state.scores);
    assert(moves > 20);
    assert.strictEqual(a.errors.length + c.errors.length + b2.errors.length, 0, 'gediş xətaları: ' + [a.errors, c.errors, b2.errors].flat());

    // çıxış oyunu dayandırır
    const gameOver = bySeat[0].state.phase === 'over';
    c.send({ t: 'leave' });
    if (!gameOver) {
      await until(() => a.notices.length);
      assert(a.notices[0].includes('Vüqar'));
    } else {
      await sleep(200); // oyun artıq bitibsə “oyun dayandırıldı” bildirişi göndərilmir
    }
    // ---- Yeni imkanlar ----
    const e = client('Elnur', 'token-eeeeeeee'), f = client('Fidan', 'token-ffffffff'), h = client('Hüseyn', 'token-hhhhhhhh');
    await Promise.all([e.open(), f.open(), h.open()]);
    // açıq masa siyahısı
    e.send({ t: 'create', max: 2, pub: true, target: 151, timer: 20 });
    await until(() => e.room);
    assert.strictEqual(e.room.target, 151); assert.strictEqual(e.room.timer, 20); assert.strictEqual(e.room.pub, true);
    f.send({ t: 'tables' });
    await until(() => f.tables);
    assert(f.tables.some(x => x.pin === e.room.pin && x.max === 2 && x.target === 151), 'açıq masa siyahıda olmalıdır');
    // şəxsi masa siyahıda görünməməlidir
    h.send({ t: 'create', max: 3 }); await until(() => h.room);
    f.tables = null; f.send({ t: 'tables' }); await until(() => f.tables);
    assert(!f.tables.some(x => x.pin === h.room.pin), 'şəxsi masa siyahıda olmamalıdır');
    h.send({ t: 'addbot', level: 'hard' }); await until(() => h.room.players.length === 2);
    assert(h.room.players[1].bot && h.room.players[1].online);
    h.send({ t: 'kickbot', id: h.room.players[1].id }); await until(() => h.room.players.length === 1);
    h.send({ t: 'leave' }); await until(() => h.left);
    // açıq masaya qoşul, reaksiya, başlat
    f.send({ t: 'join', pin: e.room.pin }); await until(() => f.room && f.room.players.length === 2);
    f.send({ t: 'react', e: '🔥' }); await until(() => e.reacts.length);
    f.send({ t: 'react', e: 'zzz' }); await sleep(100); assert.strictEqual(e.reacts.length, 1, 'tanınmayan reaksiya buraxılmamalıdır');
    e.send({ t: 'start' }); await until(() => e.state && f.state);
    assert.strictEqual(e.state.target, 151);
    // oyun gedərkən çıxan oyunçunun yerinə bot qoşulur
    f.send({ t: 'leave' }); await until(() => e.room.players.some(x => x.bot));
    assert(e.notices.some(x => x.includes('yerinə')), 'çıxış bildirişi');
    // bot qalan oyunu özü oynayıb bitirir (həm də insan avtomatik gedişi: taymer)
    e.send({ t: 'leave' }); await sleep(100);
    // botlarla məşq: tam oyun bota qarşı
    for (const level of ['easy', 'mid', 'hard']) {
      const z = client('Zaur' + level, 'token-z' + level + '0000'); await z.open();
      z.send({ t: 'practice', max: 3, level, target: 151 });
      await until(() => z.state, 3000);
      assert.strictEqual(z.room.players.filter(x => x.bot).length, 2);
      let guard = 0;
      while (z.state.phase !== 'over' && guard++ < 4000) {
        const st = z.state;
        if (st.phase === 'play' && st.turn === st.seat) {
          const n0 = z.stateN = (z.stateN || 0);
          if (st.moves.length) { const mv = st.moves[0]; z.send({ t: 'play', i: mv.i, side: mv.sides[0] }); }
          else if (st.canDraw) z.send({ t: 'draw' });
          await sleep(8);
        } else await sleep(8);
      }
      assert.strictEqual(z.state.phase, 'over', level + ': bota qarşı oyun bitməlidir');
      assert.strictEqual(z.errors.length, 0, 'məşq xətaları: ' + z.errors);
      z.send({ t: 'leave' }); await sleep(50);
    }
    // tez oyun: tək oyunçu — botlar qoşulub oyun başlayır; iki oyunçu — eyni masaya düşür
    const q1 = client('Q1', 'token-q1qqqqqq'), q2 = client('Q2', 'token-q2qqqqqq');
    await Promise.all([q1.open(), q2.open()]);
    q1.send({ t: 'quick', max: 2 }); await until(() => q1.room);
    q2.send({ t: 'quick', max: 2 }); await until(() => q1.state && q2.state, 3000);
    assert.strictEqual(q1.room.pin, q2.room.pin, 'tez oyunda iki nəfər eyni masaya düşməlidir');
    assert(!q1.room.players.some(x => x.bot));
    q1.send({ t: 'leave' }); q2.send({ t: 'leave' });
    const q3 = client('Q3', 'token-q3qqqqqq'); await q3.open();
    q3.send({ t: 'quick', max: 4 }); await until(() => q3.state, 4000);
    assert.strictEqual(q3.room.players.filter(x => x.bot).length, 3, 'rəqib tapılmasa botlar qoşulur');
    console.log('İNTEQRASİYA TESTİ UĞURLU');
  } finally { srv.kill(); }
  process.exit(0);
})().catch((e) => { console.error('XƏTA:', e); process.exit(1); });
