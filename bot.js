'use strict';
// Bot oyunçu: 'easy' təsadüfi, 'mid' ən ağır daşı qoyur, 'hard' rəqibin əlində olmayan rəqəmləri də nəzərə alır.

function otherHalf(tile, v) { return tile[0] === v ? tile[1] : tile[0]; }

// Qaytarır: { type: 'play', i, side } və ya { type: 'draw' } və ya null
function botAction(g, seat, level = 'mid') {
  const mv = g.moves(seat);
  if (!mv.length) return g.canDraw(seat) ? { type: 'draw' } : null;
  const hand = g.hands[seat];
  const options = [];
  for (const m of mv) for (const side of m.sides) options.push({ i: m.i, side });
  if (level === 'easy') {
    const o = options[Math.floor(g.rnd() * options.length)];
    return { type: 'play', i: o.i, side: o.side };
  }
  const myUnit = g.unitOf(seat);
  let best = null, bestScore = -Infinity;
  for (const o of options) {
    const t = hand[o.i];
    const pips = t[0] + t[1];
    let score = pips + (t[0] === t[1] ? 2 : 0);
    if (level === 'hard') {
      let newEnds;
      if (!g.ends) newEnds = [t[0], t[1]];
      else if (o.side === 'l') newEnds = [otherHalf(t, g.ends[0]), g.ends[1]];
      else newEnds = [g.ends[0], otherHalf(t, g.ends[1])];
      for (const e of newEnds) {
        for (let s = 0; s < g.n; s++) {
          if (s === seat) continue;
          if (g.lacks[s].has(e)) score += g.unitOf(s) === myUnit ? -3 : 4; // rəqibi tıxa, tərəfdaşı yox
        }
        for (let k = 0; k < hand.length; k++) if (k !== o.i && (hand[k][0] === e || hand[k][1] === e)) score += 1.5;
      }
    } else score += g.rnd() * 2;
    if (score > bestScore) { bestScore = score; best = o; }
  }
  return { type: 'play', i: best.i, side: best.side };
}

module.exports = { botAction };
