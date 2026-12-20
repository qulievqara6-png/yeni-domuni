'use strict';
// UNO mühərriki (Mattel rəsmi qaydaları əsasında). Domino kodundan tam ayrıdır.
//
// Dəst: 108 kart. Hər rəng (r,y,g,b): bir 0, 1-9 hər biri 2 dənə, 2 Skip, 2 Reverse, 2 +2; 4 Wild, 4 Wild +4.
// 7 kart paylanır. Rəng/rəqəm/simvol uyğun gələn kart atılır; yoxdursa 1 kart çəkilir (oynana bilirsə atmaq olar).
// Wild +4 yalnız əlində cari rəngdən kart yoxdursa atıla bilər (rəsmi "challenge" əvəzinə qayda məcburidir).
// Sondan əvvəlki kartı atanda UNO deyilməlidir; deyilməyibsə növbəti oyunçu başlamamış tutulan 2 kart çəkir.
// Raundu bitirən qalib rəqiblərin əlindəki kartların xalını alır: rəqəm = üzündəki, Skip/Reverse/+2 = 20, Wild = 50.
// Hədəf xala (200 / 500) ilk çatan oyunu udur. 2 nəfərdə Reverse = Skip.
// İstəyə bağlı ev qaydası: "Stack" (+2 üstünə +2, +4 üstünə +4 qoymaq).
const crypto = require('crypto');

const COLORS = ['r', 'y', 'g', 'b'];
const TARGETS = [200, 500];
const HAND = 7;
const CATCH_PENALTY = 2;
const LOG_MAX = 14;

const secureRnd = () => crypto.randomInt(0, 2 ** 30) / 2 ** 30;

function buildDeck() {
  const d = [];
  for (const c of COLORS) {
    d.push({ c, v: '0' });
    for (let k = 0; k < 2; k++) {
      for (let v = 1; v <= 9; v++) d.push({ c, v: String(v) });
      d.push({ c, v: 'skip' }, { c, v: 'rev' }, { c, v: 'd2' });
    }
  }
  for (let k = 0; k < 4; k++) d.push({ c: 'w', v: 'wild' }, { c: 'w', v: 'wd4' });
  return d;
}

function shuffle(arr, rnd) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function cardPoints(card) {
  if (card.c === 'w') return 50;
  if (card.v === 'skip' || card.v === 'rev' || card.v === 'd2') return 20;
  return Number(card.v);
}
const handPoints = (h) => h.reduce((s, c) => s + cardPoints(c), 0);

function cleanRules(r) { return { stack: !!(r && r.stack) }; }

class UnoGame {
  constructor(n, opts = {}) {
    if (![2, 3, 4].includes(n)) throw new Error('Oyunçu sayı 2, 3 və ya 4 olmalıdır');
    this.n = n;
    this.rnd = opts.rnd || secureRnd;
    this.target = TARGETS.includes(opts.target) ? opts.target : 200;
    this.rules = cleanRules(opts.rules);
    this.units = n;
    this.scores = new Array(n).fill(0);
    this.round = 0;
    this.winnerUnit = null;
    this.eventSeq = 0;
    this.log = [];
    this.lastEvent = null;
    this.gid = crypto.randomBytes(4).toString('hex');
    this.hl = { moves: 0, draws: 0, best: null, blocks: [], fish: 0 };
    this.result = null;
    this.startRound();
  }

  unitOf(seat) { return seat; }
  adv(from, steps = 1) { return (((from + this.dir * steps) % this.n) + this.n) % this.n; }

  event(seat, type, extra) {
    const e = Object.assign({ n: ++this.eventSeq, seat, type }, extra || {});
    this.lastEvent = e;
    this.log.push(e);
    if (this.log.length > LOG_MAX) this.log.shift();
    return e;
  }

  startRound() {
    this.round++;
    const dealer = (this.round - 1) % this.n;
    this.dealer = dealer;
    this.dir = 1;
    this.deck = shuffle(buildDeck(), this.rnd);
    this.discard = [];
    this.hands = Array.from({ length: this.n }, () => []);
    for (let k = 0; k < HAND; k++) for (let s = 0; s < this.n; s++) this.hands[s].push(this.deck.pop());
    // Başlanğıc kart: Wild +4 olarsa dəstə qaytarılıb yenidən qarışdırılır
    let top = this.deck.pop();
    while (top.v === 'wd4') {
      this.deck.push(top);
      this.deck = shuffle(this.deck, this.rnd);
      top = this.deck.pop();
    }
    this.top = top;
    this.color = top.c === 'w' ? null : top.c;
    this.pend = null;
    this.drawnIdx = null;
    this.vuln = null;
    this.called = new Set();
    this.lacks = Array.from({ length: this.n }, () => new Set());
    this.passStreak = 0;
    this.mustColor = null;
    this.phase = 'play';
    this.result = null;
    this.log = [];
    this.lastEvent = null;
    const first = this.adv(dealer, 1);
    this.turn = first;
    this.event(dealer, 'start', { card: top });
    if (top.v === 'skip') {
      this.turn = this.adv(dealer, 2);
      this.event(first, 'skip', { victim: first });
    } else if (top.v === 'rev') {
      this.dir = -1;
      this.turn = dealer; // geri istiqamət: dilerdən başlanır (2 nəfərdə də eyni)
      this.event(dealer, 'rev');
    } else if (top.v === 'd2') {
      const got = this.drawCards(first, 2);
      this.turn = this.adv(dealer, 2);
      this.event(dealer, 'penalty', { victim: first, cnt: got, kind: 'd2' });
    } else if (top.c === 'w') {
      this.mustColor = first; // Wild: birinci oyunçu rəng seçir
    }
    this.settle();
  }

  // ---- qaydalar ----
  canPlayCard(seat, card) {
    const hand = this.hands[seat];
    if (this.pend) {
      if (!this.rules.stack) return false;
      return card.v === this.pend.kind; // +2 üstünə +2, +4 üstünə +4
    }
    if (card.c === 'w') {
      if (card.v === 'wild') return true;
      // wd4: əlində cari rəngdən kart yoxdursa
      return !hand.some(x => x.c === this.color);
    }
    return card.c === this.color || card.v === this.top.v;
  }

  legalPlays(seat) {
    if (this.phase !== 'play' || this.turn !== seat || this.mustColor != null) return [];
    const hand = this.hands[seat];
    if (this.drawnIdx != null) return hand[this.drawnIdx] && this.canPlayCard(seat, hand[this.drawnIdx]) ? [this.drawnIdx] : [];
    const out = [];
    for (let i = 0; i < hand.length; i++) if (this.canPlayCard(seat, hand[i])) out.push(i);
    return out;
  }

  canDraw(seat) {
    if (this.phase !== 'play' || this.turn !== seat || this.mustColor != null || this.drawnIdx != null) return false;
    return this.deck.length + this.discard.length > 0;
  }

  canPass(seat) { return this.phase === 'play' && this.turn === seat && this.drawnIdx != null; }

  // k kart çək; dəst bitibsə atılanlar (üstdəki kart istisna) qarışdırılıb qaytarılır
  drawCards(seat, k) {
    let got = 0;
    for (let i = 0; i < k; i++) {
      if (!this.deck.length) {
        if (!this.discard.length) break;
        this.deck = shuffle(this.discard, this.rnd);
        this.discard = [];
        this.event(seat, 'reshuffle');
      }
      this.hands[seat].push(this.deck.pop());
      got++;
    }
    if (got) this.called.delete(seat);
    return got;
  }

  // ---- hərəkətlər ----
  play(seat, i, color) {
    if (this.phase !== 'play') return { error: 'Raund getmir' };
    if (this.turn !== seat) return { error: 'Növbə səndə deyil' };
    if (this.mustColor != null) return { error: 'Əvvəlcə rəng seç' };
    const hand = this.hands[seat];
    if (!Number.isInteger(i) || i < 0 || i >= hand.length) return { error: 'Belə kart yoxdur' };
    if (this.drawnIdx != null && i !== this.drawnIdx) return { error: 'Yalnız çəkdiyin kartı ata bilərsən' };
    const card = hand[i];
    if (!this.canPlayCard(seat, card)) {
      if (card.v === 'wd4' && !this.pend) return { error: 'Wild +4 yalnız əlində cari rəngdən kart yoxdursa atılır' };
      return { error: 'Bu kartı atmaq olmaz' };
    }
    if (card.c === 'w' && !COLORS.includes(color)) return { error: 'Rəng seç' };
    // Wild +4 atan oyunçunun cari rəngdən kartı olmadığı məlum olur (bot yaddaşı)
    if (!this.pend && card.v === 'wd4' && this.color) this.lacks[seat].add(this.color);
    hand.splice(i, 1);
    if (this.top) this.discard.push(this.top);
    this.top = card;
    if (card.c === 'w') this.color = color; else this.color = card.c;
    this.drawnIdx = null;
    this.vuln = null;
    this.passStreak = 0;
    this.hl.moves++;
    const ev = { card, color: this.color };
    const victim = this.adv(seat, 1);
    let next;
    let penalty = null;
    if (card.v === 'skip' || (card.v === 'rev' && this.n === 2)) {
      next = this.adv(seat, 2);
      ev.skip = victim;
    } else if (card.v === 'rev') {
      this.dir = -this.dir;
      next = this.adv(seat, 1);
      ev.rev = true;
    } else if (card.v === 'd2' || card.v === 'wd4') {
      const k = card.v === 'd2' ? 2 : 4;
      if (this.rules.stack) {
        this.pend = { kind: card.v, n: (this.pend ? this.pend.n : 0) + k };
        next = victim;
        ev.pend = this.pend.n;
      } else {
        penalty = { victim, cnt: this.drawCards(victim, k), kind: card.v };
        next = this.adv(seat, 2);
        ev.skip = victim;
      }
    } else {
      next = victim;
    }
    this.event(seat, 'play', ev);
    if (penalty) this.event(seat, 'penalty', penalty);
    if (hand.length === 0) {
      // Son kart +2/+4 idisə, növbəti oyunçu xal hesablanmamış kartları çəkir
      if (this.pend) { this.drawCards(victim, this.pend.n); this.event(seat, 'penalty', { victim, cnt: this.pend.n, kind: this.pend.kind }); this.pend = null; }
      this.endRound('uno', seat);
      return { ok: true };
    }
    if (hand.length === 1 && !this.called.has(seat)) this.vuln = seat;
    if (hand.length !== 1) this.called.delete(seat);
    this.turn = next;
    this.settle();
    return { ok: true };
  }

  draw(seat) {
    if (this.phase !== 'play') return { error: 'Raund getmir' };
    if (this.turn !== seat) return { error: 'Növbə səndə deyil' };
    if (this.mustColor != null) return { error: 'Əvvəlcə rəng seç' };
    if (this.drawnIdx != null) return { error: 'Artıq kart çəkmisən' };
    this.vuln = null;
    this.hl.draws++;
    if (this.pend) {
      const cnt = this.drawCards(seat, this.pend.n);
      this.event(seat, 'penalty', { victim: seat, cnt, kind: this.pend.kind });
      this.pend = null;
      this.passStreak = 0;
      this.turn = this.adv(seat, 1);
      this.settle();
      return { ok: true };
    }
    if (!this.canDraw(seat)) return { error: 'Çəkiləcək kart qalmayıb' };
    this.drawCards(seat, 1);
    this.event(seat, 'draw', { cnt: 1 });
    const idx = this.hands[seat].length - 1;
    if (this.canPlayCard(seat, this.hands[seat][idx])) {
      this.drawnIdx = idx; // atmaq və ya keçmək olar
    } else {
      this.drawnIdx = null;
      if (this.color) this.lacks[seat].add(this.color);
      this.event(seat, 'pass');
      this.passStreak = 0; // kart çəkildi: bu real irəliləyişdir, blok sayılmır
      this.turn = this.adv(seat, 1);
    }
    this.settle();
    return { ok: true };
  }

  pass(seat) {
    if (this.phase !== 'play') return { error: 'Raund getmir' };
    if (this.turn !== seat) return { error: 'Növbə səndə deyil' };
    if (this.drawnIdx == null) return { error: 'Əvvəlcə kart çək' };
    this.drawnIdx = null;
    this.vuln = null;
    this.event(seat, 'pass');
    this.passStreak = 0;
    this.turn = this.adv(seat, 1);
    this.settle();
    return { ok: true };
  }

  // Başlanğıc Wild: birinci oyunçu rəngi seçir
  setColor(seat, color) {
    if (this.phase !== 'play' || this.mustColor !== seat) return { error: 'Rəng seçmək növbəsi sənin deyil' };
    if (!COLORS.includes(color)) return { error: 'Rəng seç' };
    this.color = color;
    this.mustColor = null;
    this.event(seat, 'color', { color });
    this.settle();
    return { ok: true };
  }

  // UNO demək: əlində 2 kart olanda öz növbəsində (öncədən), ya da 1 kart qalıb və hələ tutulmayıbsa (gec)
  callUno(seat) {
    if (this.phase !== 'play') return { error: 'Raund getmir' };
    const h = this.hands[seat].length;
    if (h === 1 && this.vuln === seat) {
      this.called.add(seat);
      this.vuln = null;
      this.event(seat, 'uno');
      return { ok: true };
    }
    if (h === 2 && this.turn === seat) {
      if (!this.called.has(seat)) { this.called.add(seat); this.event(seat, 'uno'); }
      return { ok: true };
    }
    return { error: 'İndi UNO demək olmaz' };
  }

  // UNO deməyən oyunçunu tutmaq: o 2 kart çəkir
  catchUno(seat) {
    if (this.phase !== 'play') return { error: 'Raund getmir' };
    const v = this.vuln;
    if (v == null || v === seat || seat < 0 || seat >= this.n) return { error: 'Tutmaq üçün kimsə yoxdur' };
    const cnt = this.drawCards(v, CATCH_PENALTY);
    this.vuln = null;
    this.event(seat, 'catch', { victim: v, cnt });
    return { ok: true };
  }

  // Oynamaq da, çəkmək də mümkün deyilsə avtomatik keç; hamı ardıcıl keçibsə raund blok olur
  settle() {
    for (let guard = 0; guard < 16 && this.phase === 'play'; guard++) {
      if (this.passStreak >= this.n) { this.endRound('block', null); return; }
      if (this.mustColor != null || this.drawnIdx != null) return;
      const s = this.turn;
      if (this.legalPlays(s).length || this.canDraw(s)) return;
      if (this.pend) { this.pend = null; } // çəkiləsi kart yoxdur: cəza ləğv olunur
      this.event(s, 'pass');
      this.passStreak++;
      this.turn = this.adv(s, 1);
    }
  }

  endRound(kind, seat) {
    const totals = this.hands.map(handPoints);
    let winSeat = null, winUnit = null;
    if (kind === 'uno') { winSeat = seat; winUnit = seat; }
    else {
      this.hl.fish++;
      const min = Math.min(...totals);
      const w = totals.reduce((a, v, s) => (v === min ? a.concat(s) : a), []);
      if (w.length === 1) { winSeat = w[0]; winUnit = w[0]; }
    }
    let points = 0;
    if (winSeat != null) {
      points = totals.reduce((sum, v, s) => (s === winSeat ? sum : sum + v), 0);
      this.scores[winSeat] += points;
      const b = this.hl.best;
      if (!b || points > b.pts) this.hl.best = { seat: winSeat, pts: points, round: this.round };
    }
    this.result = {
      kind, winSeat, winUnit, points, add: points, r13: null, totals,
      hands: this.hands.map(h => h.map(c => Object.assign({}, c))),
    };
    this.vuln = null; this.pend = null; this.drawnIdx = null; this.mustColor = null;
    if (winSeat != null && this.scores[winSeat] >= this.target) {
      this.phase = 'over';
      this.winnerUnit = winSeat;
    } else {
      this.phase = 'roundEnd';
      this.nextStarter = winSeat;
    }
  }

  nextRound() {
    if (this.phase !== 'roundEnd') return false;
    this.startRound();
    return true;
  }

  view(seat) {
    const mine = this.phase === 'play' && seat === this.turn;
    const playable = mine ? this.legalPlays(seat) : [];
    const h = this.hands[seat] || [];
    return {
      game: 'uno', gid: this.gid, n: this.n, round: this.round, target: this.target,
      scores: this.scores.slice(), myUnit: seat,
      turn: this.turn, phase: this.phase, dir: this.dir,
      top: this.top, color: this.color, deck: this.deck.length,
      counts: this.hands.map(x => x.length),
      hand: h, playable,
      canDraw: this.canDraw(seat), canPass: this.canPass(seat),
      mustColor: this.mustColor, pend: this.pend,
      drawnIdx: mine ? this.drawnIdx : null,
      vuln: this.vuln, calledMe: this.called.has(seat),
      canUno: this.phase === 'play' && ((h.length === 1 && this.vuln === seat) || (h.length === 2 && this.turn === seat && !this.called.has(seat))),
      canCatch: this.phase === 'play' && this.vuln != null && this.vuln !== seat,
      result: this.result, winnerUnit: this.winnerUnit,
      lastEvent: this.lastEvent, log: this.log, rules: this.rules,
      hl: this.hl, handPts: handPoints(h), dealer: this.dealer,
    };
  }
}

module.exports = { UnoGame, cleanRules, buildDeck, cardPoints, handPoints, shuffle, COLORS, TARGETS };
