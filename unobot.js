'use strict';
// UNO botu. Səviyyələr: easy = təsadüfi, mid = ağır kartları atır / wild saxlayır, hard = rəqibin vəziyyətini də nəzərə alır.
// Qaytarır: {type:'color',color} | {type:'catch'} | {type:'play',i,color,uno} | {type:'draw'} | {type:'pass'} | null
const COLORS = ['r', 'y', 'g', 'b'];
const CATCH_P = { easy: 0.15, mid: 0.5, hard: 0.95 };
const FORGET_P = { easy: 0.3, mid: 0.1, hard: 0 };

function pts(c) { return c.c === 'w' ? 50 : (c.v === 'skip' || c.v === 'rev' || c.v === 'd2') ? 20 : Number(c.v); }

// ən çox olan rəngi seç (wild çıxarılmaqla); bərabərlikdə təsadüfi
function bestColor(hand, skipIdx, rnd, avoid) {
  const cnt = { r: 0, y: 0, g: 0, b: 0 };
  hand.forEach((c, i) => { if (i !== skipIdx && c.c !== 'w') cnt[c.c]++; });
  let best = [], bv = -1;
  for (const c of COLORS) {
    const v = cnt[c] - (avoid && avoid.has(c) ? 0.5 : 0);
    if (v > bv) { bv = v; best = [c]; } else if (v === bv) best.push(c);
  }
  return best[Math.floor(rnd() * best.length)];
}

function botAction(g, seat, level = 'mid', opts = {}) {
  if (g.phase !== 'play') return null;
  const rnd = g.rnd;
  const hand = g.hands[seat];
  if (g.mustColor === seat) return { type: 'color', color: bestColor(hand, -1, rnd) };
  if (g.turn !== seat) return null;
  // UNO deməyən rəqibi tut (yalnız insan olmayan botlar; insanın avtomatik gedişi tutmur)
  if (!opts.human && g.vuln != null && g.vuln !== seat && rnd() < (CATCH_P[level] || 0.5)) return { type: 'catch' };
  const plays = g.legalPlays(seat);
  if (!plays.length) {
    if (g.canPass(seat)) return { type: 'pass' };
    return g.canDraw(seat) || g.pend ? { type: 'draw' } : null;
  }
  const forget = opts.human ? 0 : (FORGET_P[level] || 0);
  const uno = hand.length === 2 && rnd() >= forget;
  const nextSeat = g.adv(seat, 1);
  const nextCount = g.hands[nextSeat].length;
  let pick;
  if (level === 'easy') {
    pick = plays[Math.floor(rnd() * plays.length)];
  } else {
    let bestS = -Infinity;
    for (const i of plays) {
      const c = hand[i];
      let s = pts(c);
      if (c.c === 'w') s = -30 + (hand.length <= 2 ? 80 : 0); // wild-ı sonraya saxla (son kartdırsa at)
      if (c.v === 'wd4') s -= 10;
      if (['skip', 'rev', 'd2'].includes(c.v)) s += 6;
      if (level === 'hard') {
        if (nextCount <= 2 && (c.v === 'skip' || c.v === 'd2' || c.v === 'wd4' || (c.v === 'rev' && g.n > 2))) s += 40; // rəqib UNO-ya yaxındır: dayandır
        if (c.c !== 'w' && g.lacks[nextSeat].has(c.c)) s += 8; // növbəti oyunçuda bu rəng yoxdur
        // əlimdə çox olan rəngi saxla
        const same = hand.filter(x => x.c === c.c).length;
        s -= same * 0.5;
        if (g.pend) s += 5;
      }
      s += rnd() * 0.01;
      if (s > bestS) { bestS = s; pick = i; }
    }
  }
  const card = hand[pick];
  let color;
  if (card.c === 'w') color = bestColor(hand, pick, rnd, level === 'hard' ? g.lacks[nextSeat] : null);
  return { type: 'play', i: pick, color, uno };
}

module.exports = { botAction };
