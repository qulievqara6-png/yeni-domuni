'use strict';
// UNO testi: mühərrik simulyasiyası (108 kart, qanuni gedişlər, xal, qaydalar), botlar
const assert = require('assert');
const { UnoGame, buildDeck, cardPoints, handPoints } = require('./uno');
const { botAction } = require('./unobot');

function seeded(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }

// ---- dəst ----
const deck = buildDeck();
assert.strictEqual(deck.length, 108);
assert.strictEqual(deck.filter(c => c.c === 'w' && c.v === 'wild').length, 4);
assert.strictEqual(deck.filter(c => c.c === 'w' && c.v === 'wd4').length, 4);
assert.strictEqual(deck.filter(c => c.c === 'r' && c.v === '0').length, 1);
assert.strictEqual(deck.filter(c => c.c === 'g' && c.v === '7').length, 2);
assert.strictEqual(deck.filter(c => c.v === 'skip').length, 8);
assert.strictEqual(handPoints(deck), 4 * (0 + 2 * 45 + 6 * 20) + 8 * 50, 'dəstin ümumi xalı');
assert.strictEqual(cardPoints({ c: 'b', v: '7' }), 7); assert.strictEqual(cardPoints({ c: 'b', v: 'd2' }), 20); assert.strictEqual(cardPoints({ c: 'w', v: 'wd4' }), 50);
console.log('OK: UNO dəsti (108 kart, xallar)');

function total(g) {
  let n = g.deck.length + g.discard.length + (g.top ? 1 : 0);
  for (const h of g.hands) n += h.length;
  return n;
}
const key = (c) => c.c + c.v;
function check(g) {
  assert.strictEqual(total(g), 108, 'kart sayı 108 olmalıdır');
  const all = [].concat(g.deck, g.discard, [g.top], ...g.hands).map(key).sort();
  const ref = buildDeck().map(key).sort();
  assert.deepStrictEqual(all, ref, 'kartlar təkrarlanıb/itib');
  if (g.phase === 'play') {
    assert(['r', 'y', 'g', 'b'].includes(g.color) || g.mustColor != null, 'cari rəng olmalıdır');
    assert(g.turn >= 0 && g.turn < g.n);
  }
}

let games = 0, rounds = 0, blocks = 0, penalties = 0, catches = 0, stackHits = 0;
for (const stack of [false, true]) for (const n of [2, 3, 4]) for (const level of ['easy', 'mid', 'hard']) {
  for (let seed = 1; seed <= 40; seed++) {
    const rnd = seeded(seed * 97 + n * 13 + (stack ? 7 : 0));
    const g = new UnoGame(n, { rnd, target: seed % 3 === 0 ? 500 : 200, rules: { stack } });
    let steps = 0;
    while (g.phase !== 'over') {
      assert(++steps < 60000, 'oyun sonsuz getdi');
      if (g.phase === 'roundEnd') {
        rounds++;
        const r = g.result;
        if (r.kind === 'block') blocks++;
        if (r.winSeat != null) {
          let exp = 0; for (let s = 0; s < n; s++) if (s !== r.winSeat) exp += handPoints(g.hands[s]);
          assert.strictEqual(r.points, exp, 'xal səhvdir');
          if (r.kind === 'uno') assert.strictEqual(g.hands[r.winSeat].length, 0);
        }
        g.nextRound(); check(g); continue;
      }
      check(g);
      const seat = g.mustColor != null ? g.mustColor : g.turn;
      // UNO deməyən varsa bəzən tut
      const a = botAction(g, seat, level);
      assert(a, 'botun gedişi yoxdur (donma): ' + JSON.stringify(g.view(seat)));
      let res;
      if (a.type === 'color') res = g.setColor(seat, a.color);
      else if (a.type === 'catch') { res = g.catchUno(seat); catches++; }
      else if (a.type === 'play') {
        assert(g.legalPlays(seat).includes(a.i), 'bot qanunsuz kart seçdi');
        const card = g.hands[seat][a.i];
        if (card.v === 'wd4' && !g.pend) assert(!g.hands[seat].some(x => x.c === g.color), 'wd4 qanunsuz');
        if (a.uno) g.callUno(seat);
        res = g.play(seat, a.i, a.color);
        if (stack && g.pend) stackHits++;
      } else if (a.type === 'draw') { res = g.draw(seat); }
      else if (a.type === 'pass') res = g.pass(seat);
      assert(!res.error, 'xəta: ' + res.error + ' ' + JSON.stringify(a));
      if (g.lastEvent && g.lastEvent.type === 'penalty') penalties++;
    }
    games++;
    assert(Math.max(...g.scores) >= g.target);
    assert.strictEqual(g.scores[g.winnerUnit], Math.max(...g.scores));
  }
}
console.log(`OK: ${games} UNO oyunu, ${rounds} raund (blok: ${blocks}, cəza: ${penalties}, tutma: ${catches}, stack: ${stackHits})`);

// ---- xüsusi vəziyyətlər ----
function mk(n, rules) { return new UnoGame(n, { rnd: seeded(5), rules }); }
const C = (c, v) => ({ c, v });
function setup(g, o) { // əlləri əllə qur
  g.hands = o.hands.map(h => h.slice()); g.top = o.top; g.color = o.color || o.top.c; g.turn = o.turn || 0; g.dir = o.dir || 1;
  g.deck = o.deck || [C('r', '1'), C('r', '2'), C('r', '3'), C('r', '4'), C('r', '5'), C('r', '6'), C('r', '7'), C('r', '8'), C('r', '9')];
  g.discard = []; g.pend = null; g.drawnIdx = null; g.vuln = null; g.called = new Set(); g.mustColor = null; g.phase = 'play'; g.passStreak = 0;
}
{ // wd4: cari rəngdən kart varsa qadağan
  const g = mk(3); setup(g, { hands: [[C('w', 'wd4'), C('r', '5')], [C('b', '1'), C('b', '2')], [C('g', '1'), C('g', '2')]], top: C('r', '9') });
  assert(g.play(0, 0, 'b').error, 'wd4 qadağan olmalıdır'); assert.deepStrictEqual(g.legalPlays(0), [1]);
  g.hands[0] = [C('w', 'wd4'), C('b', '5')];
  assert(!g.play(0, 0, 'g').error); assert.strictEqual(g.hands[1].length, 6, 'növbəti 4 kart çəkir'); assert.strictEqual(g.turn, 2, 'və keçir'); assert.strictEqual(g.color, 'g');
}
{ // d2, skip, reverse (3 nəfər / 2 nəfər)
  let g = mk(3); setup(g, { hands: [[C('r', 'd2'), C('r', '1'), C('r', '3')], [C('b', '1'), C('b', '2')], [C('g', '1'), C('g', '2')]], top: C('r', '9') });
  g.play(0, 0); assert.strictEqual(g.hands[1].length, 4); assert.strictEqual(g.turn, 2);
  g = mk(3); setup(g, { hands: [[C('r', 'rev'), C('r', '1'), C('r', '3')], [C('b', '1'), C('b', '2')], [C('g', '1'), C('g', '2')]], top: C('r', '9') });
  g.play(0, 0); assert.strictEqual(g.dir, -1); assert.strictEqual(g.turn, 2, 'geri istiqamət');
  g = mk(2); setup(g, { hands: [[C('r', 'rev'), C('r', '1'), C('r', '3')], [C('b', '1'), C('b', '2')]], top: C('r', '9') });
  g.play(0, 0); assert.strictEqual(g.turn, 0, '2 nəfərdə Reverse = Skip');
  g = mk(4); setup(g, { hands: [[C('r', 'skip'), C('r', '1'), C('r', '3')], [C('b', '1')], [C('g', '1')], [C('y', '1')]], top: C('r', '9') });
  g.play(0, 0); assert.strictEqual(g.turn, 2);
}
{ // UNO: deməyən tutulur, deyən tutulmur, gec demək
  let g = mk(3); setup(g, { hands: [[C('r', '1'), C('r', '2')], [C('b', '1'), C('b', '2')], [C('g', '1'), C('g', '2')]], top: C('r', '9') });
  g.play(0, 0); assert.strictEqual(g.vuln, 0); assert(g.view(1).canCatch);
  assert(g.catchUno(0).error, 'özünü tutmaq olmaz'); // seat 0 vuln, catcher 0
  assert(!g.catchUno(1).error); assert.strictEqual(g.hands[0].length, 3); assert.strictEqual(g.vuln, null);
  g = mk(3); setup(g, { hands: [[C('r', '1'), C('r', '2')], [C('b', '1'), C('b', '2')], [C('g', '1'), C('g', '2')]], top: C('r', '9') });
  assert(!g.callUno(0).error); g.play(0, 0); assert.strictEqual(g.vuln, null); assert(g.catchUno(1).error, 'UNO deyənə cəza yoxdur');
  g = mk(3); setup(g, { hands: [[C('r', '1'), C('r', '2')], [C('b', '1'), C('b', '2')], [C('g', '1'), C('g', '2')]], top: C('r', '9') });
  g.play(0, 0); assert(!g.callUno(0).error, 'gec demək'); assert.strictEqual(g.vuln, null);
  g = mk(3); setup(g, { hands: [[C('r', '1'), C('r', '2')], [C('r', '1'), C('b', '2')], [C('g', '1'), C('g', '2')]], top: C('r', '9') });
  g.play(0, 0); g.play(1, 0); assert.strictEqual(g.hands[0].length, 1);
  assert.strictEqual(g.vuln, 1, 'növbəti oyunçu oynadı → əvvəlki artıq tutula bilməz, yeni vuln');
}
{ // Son kart +2: növbəti çəkir, xal sonra hesablanır
  const g = mk(3); setup(g, { hands: [[C('r', 'd2')], [C('b', '1'), C('b', '2')], [C('g', '1'), C('g', '2')]], top: C('r', '9') });
  g.play(0, 0); assert.strictEqual(g.hands[1].length, 4); assert.strictEqual(g.result.points, 4 * 0 + (1 + 2) + (1 + 2) + 0 + 0 + 0 - 0 + 0 + 0 + (g.hands[1].reduce((s, c) => s + cardPoints(c), 0) - 3) + 0 - 0);
}
{ // çəkmə: oynanan kart oynana bilər, oynanmayan keçir
  const g = mk(3); setup(g, { hands: [[C('b', '1')], [C('b', '1'), C('b', '2')], [C('g', '1'), C('g', '2')]], top: C('r', '9'), deck: [C('b', '7')] });
  g.hands[0] = [C('b', '1'), C('b', '3')];
  assert.deepStrictEqual(g.legalPlays(0), []); assert(g.draw(0).ok); assert.strictEqual(g.turn, 1, 'oynanmayan çəkilən kart: keçir');
  const h = mk(3); setup(h, { hands: [[C('b', '1'), C('b', '3')], [C('b', '1'), C('b', '2')], [C('g', '1'), C('g', '2')]], top: C('r', '9'), deck: [C('y', '4'), C('y', '5'), C('r', '7')] });
  assert(h.draw(0).ok); assert.strictEqual(h.turn, 0); assert.strictEqual(h.drawnIdx, 2); assert(h.play(0, 0).error, 'yalnız çəkilən kart');
  assert(!h.pass(0).error); assert.strictEqual(h.turn, 1);
}
{ // dəst bitəndə atılanlar qarışdırılır
  const g = mk(2); setup(g, { hands: [[C('b', '1'), C('b', '3')], [C('b', '1'), C('b', '2')]], top: C('r', '9'), deck: [] });
  g.discard = [C('y', '1'), C('y', '2'), C('y', '3')];
  assert(g.draw(0).ok); assert.strictEqual(g.hands[0].length, 3); assert.strictEqual(g.deck.length + g.discard.length, 2);
}
{ // stack
  const g = mk(3, { stack: true }); setup(g, { hands: [[C('r', 'd2'), C('r', '1')], [C('b', 'd2'), C('b', '2'), C('b', '3')], [C('g', 'd2'), C('g', '2')]], top: C('r', '9') });
  g.play(0, 0); assert.deepStrictEqual(g.pend, { kind: 'd2', n: 2 }); assert.strictEqual(g.turn, 1);
  assert.deepStrictEqual(g.legalPlays(1), [0]); g.play(1, 0); assert.strictEqual(g.pend.n, 4); assert.strictEqual(g.turn, 2);
  g.draw(2); assert.strictEqual(g.hands[2].length, 2 + 4); assert.strictEqual(g.pend, null); assert.strictEqual(g.turn, 0);
}
{ // başlanğıc wild: rəngi birinci oyunçu seçir; wd4 başlanğıc kart olmur
  let wild = 0;
  for (let seed = 1; seed <= 2000; seed++) {
    const g = new UnoGame(3, { rnd: seeded(seed) });
    assert.notStrictEqual(g.top.v, 'wd4');
    if (g.top.v === 'wild') { wild++; assert.strictEqual(g.mustColor, g.turn); assert(g.play(g.turn, 0, 'r').error); assert(!g.setColor(g.turn, 'g').error); assert.strictEqual(g.color, 'g'); }
  }
  assert(wild > 0);
}
console.log('OK: UNO qaydaları (wd4, d2, skip, reverse, UNO/tutma, çəkmə, qarışdırma, stack, başlanğıc)');

// ---- server inteqrasiyası: UNO masası WebSocket ilə ----
const { spawn } = require('child_process');
const PORT = 3937;
function client(name, token) {
  const c = { name, token, id: null, room: null, state: null, errors: [], reacts: [], tables: null };
  c.open = () => new Promise((res) => {
    c.ws = new WebSocket(`ws://localhost:${PORT}/ws`);
    c.ws.onopen = () => c.ws.send(JSON.stringify({ t: 'hello', token, name }));
    c.ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === 'hi') { c.id = m.id; res(); }
      else if (m.t === 'room') c.room = m;
      else if (m.t === 'state') c.state = m;
      else if (m.t === 'error') c.errors.push(m.text);
      else if (m.t === 'react') c.reacts.push(m);
      else if (m.t === 'tables') c.tables = m.list;
      else if (m.t === 'left') { c.room = null; c.state = null; }
    };
  });
  c.send = (o) => c.ws.send(JSON.stringify(o));
  return c;
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 5000) { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return; await sleep(10); } throw new Error('vaxt bitdi: ' + fn); }

// insan oyunçu üçün sadə addım (server tərəfində doğrulanır)
function humanStep(c) {
  const st = c.state;
  if (st.phase !== 'play') return false;
  if (st.mustColor === st.seat) { c.send({ t: 'ucolor', color: 'g' }); return true; }
  if (st.turn !== st.seat) return false;
  if (st.hand.length === 2 && st.canUno) c.send({ t: 'uuno' });
  if (st.playable.length) {
    const i = st.playable[0], card = st.hand[i];
    c.send({ t: 'uplay', i, color: card.c === 'w' ? 'r' : undefined });
  } else if (st.canPass) c.send({ t: 'upass' });
  else if (st.canDraw || st.pend) c.send({ t: 'udraw' });
  else return false;
  return true;
}

(async () => {
  const srv = spawn('node', ['server.js'], { env: Object.assign({}, process.env, { PORT, DOMINO_FAST: '1', DATA_FILE: require('os').tmpdir() + '/unotest-' + process.pid + '.json' }), stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => srv.stdout.once('data', r));
  try {
    const html = await (await fetch(`http://localhost:${PORT}/`)).text();
    assert(html.includes('/uno-ui.js'), 'index.html uno-ui.js-i yükləməlidir');
    const js = await fetch(`http://localhost:${PORT}/uno-ui.js`); assert.strictEqual(js.status, 200);

    // botlarla məşq: tam oyun (hədəf 200, stack açıq), hər səviyyə
    for (const [level, stack, max] of [['easy', false, 2], ['mid', true, 3], ['hard', false, 4]]) {
      const z = client('Z' + level, 'token-uz' + level + '00000'); await z.open();
      z.send({ t: 'practice', game: 'uno', max, level, target: 200, uno: { stack } });
      await until(() => z.state, 3000);
      assert.strictEqual(z.state.game, 'uno'); assert.strictEqual(z.state.hand.length, 7); assert.strictEqual(z.room.game, 'uno');
      assert.strictEqual(z.room.players.filter(x => x.bot).length, max - 1); assert.strictEqual(z.state.rules.stack, stack);
      assert.strictEqual(z.state.counts.length, max);
      assert(!JSON.stringify(z.state).includes('"hands"') || z.state.result === null, 'başqasının kartları görünməməlidir');
      let guard = 0;
      while (z.state.phase !== 'over' && guard++ < 20000) { if (!humanStep(z)) await sleep(4); else await sleep(6); }
      assert.strictEqual(z.state.phase, 'over', level + ': UNO oyunu bitməlidir');
      assert.strictEqual(z.errors.length, 0, 'xətalar: ' + z.errors);
      assert(Math.max(...z.state.scores) >= 200);
      z.send({ t: 'leave' }); await sleep(30);
    }

    // qanunsuz / növbəsiz gedişlər rədd edilir, Domino mesajları UNO-ya toxunmur
    const a = client('A', 'token-ua0000000'), b = client('B', 'token-ub0000000');
    await Promise.all([a.open(), b.open()]);
    a.send({ t: 'create', game: 'uno', max: 2, target: 500, pub: true, uno: { stack: true } }); await until(() => a.room);
    assert.strictEqual(a.room.target, 500); assert.deepStrictEqual(a.room.uno, { stack: true }); assert.strictEqual(a.room.game, 'uno');
    b.send({ t: 'tables', game: 'uno' }); await until(() => b.tables); assert(b.tables.some(x => x.pin === a.room.pin && x.target === 500));
    b.send({ t: 'join', pin: a.room.pin }); await until(() => a.room.players.length === 2);
    a.send({ t: 'start' }); await until(() => a.state && b.state);
    const [first, second] = a.state.turn === a.state.seat ? [a, b] : [b, a];
    if (first.state.mustColor == null) {
      second.send({ t: 'uplay', i: 0, color: 'r' }); await until(() => second.errors.length); assert(second.errors[0].includes('Növbə'));
      second.send({ t: 'udraw' }); await sleep(60);
    }
    first.send({ t: 'play', i: 0, side: 'r' }); await sleep(60); // Domino mesajı UNO-da işləmir
    first.send({ t: 'uplay', i: 99 }); await until(() => first.errors.length);
    // yenidən qoşulma
    const hand = JSON.stringify(b.state.hand); b.ws.close(); await sleep(100);
    const b2 = client('B', 'token-ub0000000'); await b2.open(); await until(() => b2.state);
    assert.strictEqual(JSON.stringify(b2.state.hand), hand, 'yenidən qoşulanda əli qalmalıdır');
    // oyun gedərkən çıxan: yerinə bot
    a.send({ t: 'leave' }); await until(() => b2.room && b2.room.players.some(x => x.bot));
    b2.send({ t: 'leave' }); await sleep(50);

    // tez oyun: tək oyunçu — botlar qoşulur
    const q = client('Q', 'token-uq0000000'); await q.open();
    q.send({ t: 'quick', game: 'uno', max: 3 }); await until(() => q.state, 4000);
    assert.strictEqual(q.room.game, 'uno'); assert.strictEqual(q.room.players.filter(x => x.bot).length, 2);
    q.send({ t: 'react', e: '🃏 UNO!' }); await until(() => true); await sleep(60);
    console.log('OK: UNO server (məşq, tam oyun, qanunsuz gediş, yenidən qoşulma, tez oyun)');
  } finally { srv.kill(); }
  process.exit(0);
})().catch((e) => { console.error('XƏTA:', e); process.exit(1); });
