'use strict';
// UNO ekranı (klient). Domino kodlarına toxunmur: öz <section id="uno"> yaradır, qlobal funksiyaları
// (show, handleState, renderRoom) bükür və yalnız m.game === 'uno' olanda işləyir.
(() => {
  const $$ = (id) => document.getElementById(id);
  const COLS = ['r', 'y', 'g', 'b'];
  const MARK = { r: '▲', y: '◆', g: '●', b: '■', w: '★' }; // rəng korluğu üçün işarələr
  const SYM = { skip: '⊘', rev: '⇄', d2: '+2', wild: '★', wd4: '+4' };
  const CNAME = { r: 'uCr', y: 'uCy', g: 'uCg', b: 'uCb' };
  const SOUND_PACK = { standart: 'standart', yumsaq: 'taxta', retro: 'retro' };
  const UNO_REACTIONS = ['😂', '👏', '🔥', '😡', '😱', '🤝', '😎', '🙈', '⏳ Tez ol', '🎉 Təbrik', '✋ Gözlə', '🤔 Düşünürəm', '😅 Şans!', '🃏 UNO!', '😈 Al +4!', '🔄 Geri!', '🎨 Rəng?', '🙏 Xahiş', '😤 Niyə mənə?'];
  const UNO_QUICK = ['Salam 👋', 'Əla gediş!', 'Tez ol 😄', 'Bir də oynayaq', 'UNO! 🃏', 'Rəngi dəyiş 🎨', 'Mənə +4 atma 🙏', 'Şanslısan 😅', 'Sağ ol'];
  const U = { gid: null, lastN: 0, fresh: [], over: '', counted: false, wasMyTurn: false, flyFrom: null, flyAt: 0, hold: 0, active: false, opt: { target: 200, stack: 0 }, pickIdx: null, panels: null };

  // ---------- CSS ----------
  const css = document.createElement('style');
  css.textContent = `
#uno{position:relative;background:var(--uno-board-bg,radial-gradient(ellipse at center,#27407a,#14234a 70%,#0b1430));background-size:var(--uno-board-size,auto);overflow:hidden}
#uno[hidden]{display:none}
#uno .utop{display:flex;align-items:center;gap:6px;margin-bottom:6px}
#uno .utop .sp{flex:1}
#uScore{display:flex;gap:5px;justify-content:center;flex-wrap:wrap;font-size:13px;flex:1}
#uScore span{background:rgba(0,0,0,.38);padding:4px 9px;border-radius:10px;white-space:nowrap}
#uScore span.me{outline:2px solid var(--gold)}
#uScore b.flash{animation:flash .9s}
#uOpps{display:flex;gap:6px;justify-content:center;margin-bottom:6px}
#uOpps .opp{padding:3px 6px;min-width:0}
#uOpps .opp .cn{display:flex;align-items:center;justify-content:center;gap:5px;font-weight:800;font-size:13px}
#uOpps .opp .cn i{width:15px;height:21px;border-radius:3px;border:1.5px solid #fff;background:var(--cardback-bg,linear-gradient(145deg,#d62f2f,#7d0f0f));display:block}
#uOpps .opp .sc{font-size:10px;color:var(--mut)}
#uOpps .opp .ub{position:absolute;right:-4px;top:-8px;background:#e5383b;color:#fff;font-weight:900;font-size:10px;border-radius:8px;padding:1px 6px;box-shadow:0 0 10px #e5383b;animation:pulse 1s infinite}
#uMid{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;gap:18px;position:relative}
.ucard{position:relative;flex:none;width:var(--cw,54px);height:calc(var(--cw,54px)*1.5);border-radius:calc(var(--cw,54px)*.15);border:3px solid #fff;background:var(--cc,#444);box-shadow:0 3px 8px #000a;color:#fff;font-weight:900;display:flex;align-items:center;justify-content:center;font-size:calc(var(--cw,54px)*.5);user-select:none;overflow:hidden;text-shadow:0 2px 0 #0006}
.ucard::before{content:"";position:absolute;width:76%;height:56%;border-radius:50%;background:#fff;opacity:.92;transform:rotate(-24deg)}
.ucard .ct{position:relative;color:var(--cc);text-shadow:none;font-size:calc(var(--cw,54px)*.46)}
.ucard .tl,.ucard .br{position:absolute;font-size:calc(var(--cw,54px)*.2);line-height:1;text-shadow:none;color:#fff}
.ucard .tl{left:4px;top:3px}.ucard .br{right:4px;bottom:3px;transform:rotate(180deg)}
.ucard.cr{--cc:#e5383b}.ucard.cy{--cc:#f4b400}.ucard.cg{--cc:#2fa84f}.ucard.cb{--cc:#2b6cd4}
.ucard.cw{--cc:#1b1b1f;background:conic-gradient(#e5383b 0 25%,#f4b400 0 50%,#2fa84f 0 75%,#2b6cd4 0)}
.ucard.cw .ct{color:#111}
.ucard.sym .ct{font-size:calc(var(--cw,54px)*.4)}
.ucard.back{background:var(--cardback-bg,linear-gradient(145deg,#d62f2f,#7d0f0f))}
.ucard.back::before{background:#fff2;width:60%;height:44%}
.ucard.back::after{content:"UNO";position:absolute;font-size:calc(var(--cw,54px)*.26);letter-spacing:1px;color:#fff;transform:rotate(-24deg);text-shadow:0 1px 0 #0008}
.ucard.mini{--cw:22px;border-width:1.5px;border-radius:4px}.ucard.mini .tl,.ucard.mini .br{display:none}
#uPile{display:flex;flex-direction:column;align-items:center;gap:4px}
#uDeck{--cw:60px;padding:0;position:relative;cursor:default;overflow:visible}
#uDeck.can{cursor:pointer;animation:slp .9s infinite}
#uDeck .cnt{position:absolute;left:50%;bottom:-4px;transform:translateX(-50%);background:#000b;border-radius:9px;padding:0 7px;font-size:11px;z-index:2}
#uDisc{--cw:74px;border-radius:12px;box-shadow:0 0 0 5px var(--ring,#fff5),0 0 26px var(--ring,#fff5),0 4px 10px #000a;transition:box-shadow .3s}
#uInfo{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:12px;color:#fff}
#uInfo .dir{font-size:26px;line-height:1;opacity:.9}
#uInfo .cc{padding:2px 10px;border-radius:12px;background:var(--ring,#555);color:#fff;font-weight:800;text-shadow:0 1px 0 #0006}
#uInfo .pend{background:#e5383b;color:#fff;border-radius:12px;padding:3px 10px;font-weight:900;animation:pulse 1s infinite}
#uTm{position:absolute;right:0;top:0;width:58px;text-align:center;font-size:12px;color:var(--mut)}
#uTm .bar{height:5px;border-radius:5px;background:rgba(255,255,255,.14);margin-top:3px;overflow:hidden}
#uTm .bar i{display:block;height:100%;background:#4ade80;transition:width .25s linear}
#uStatus{text-align:center;font-weight:700;min-height:22px;margin:4px 0 2px;font-size:15px}
#uStatus.mine{color:var(--gold)}
#uActions{display:flex;gap:8px;justify-content:center;min-height:6px;margin-bottom:4px}
#uActions button{flex:1;max-width:170px;font-size:17px}
#uActions .unob{background:linear-gradient(135deg,#ef4444,#f59e0b);color:#fff}
#uActions .unob.pulse{animation:slp .7s infinite}
#uActions .catchb{background:linear-gradient(135deg,#7c3aed,#db2777);color:#fff;animation:slp .7s infinite}
#uMe{display:flex;align-items:center;gap:8px;padding:4px 6px;margin-bottom:4px;background:rgba(0,0,0,.28);border-radius:12px;border-left:4px solid var(--pc);font-size:13px;transition:box-shadow .15s}
#uMe .av{font-size:22px}#uMe .nm{font-weight:700}#uMe .pts{color:var(--mut);font-size:12px}
#uMe .sp{flex:1}#uMe button{padding:6px 12px;font-size:18px}
#uMe.turn{box-shadow:0 0 0 2px var(--pc)}
#uHand{display:flex;justify-content:center;align-items:flex-end;padding:14px 4px 6px;min-height:calc(var(--cw,54px)*1.5 + 24px);--cw:54px}
#uHand .ucard{cursor:default;opacity:.5;transition:transform .14s,opacity .2s,margin .2s}
#uHand .ucard.ok{opacity:1;cursor:pointer;outline:2px solid var(--gold);box-shadow:0 3px 8px #000a,0 0 14px #f5c04a88}
#uHand .ucard.ok:hover{transform:translateY(-12px)}
#uHand .ucard.drawn{outline-color:#fff;transform:translateY(-14px)}
#uHand .ucard.deal{animation:udeal .5s cubic-bezier(.2,.8,.2,1) both}
@keyframes udeal{from{transform:translateY(-140px) scale(.4) rotate(-25deg);opacity:0}to{transform:none}}
#uPick{position:fixed;inset:0;z-index:70;background:rgba(3,8,16,.7);display:flex;align-items:center;justify-content:center}
#uPick[hidden]{display:none}
#uPick .box{background:#142640;border:1px solid var(--line);border-radius:20px;padding:16px;text-align:center}
#uPick .cols{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}
#uPick button{width:92px;height:70px;font-size:26px;color:#fff;border:3px solid #fff;text-shadow:0 2px 0 #0006}
#uPick button small{display:block;font-size:11px}
#uOver{z-index:60}
#uOver .rh{display:flex;align-items:center;gap:3px;flex-wrap:wrap;margin:4px 0;font-size:12px}
#uOver .rh b{margin-right:4px}
.ubanner{position:fixed;left:50%;top:38%;z-index:2000;font-size:46px;font-weight:900;pointer-events:none;animation:unoFx 1.3s ease-out forwards;color:#ffd23f;text-shadow:0 0 14px #ff3b3b}
html[data-game=uno] .dom-only{display:none!important}
`;
  document.head.appendChild(css);

  // ---------- Bölmə ----------
  const sec = document.createElement('section');
  sec.id = 'uno'; sec.hidden = true;
  sec.innerHTML = `
  <div class="utop">
    <button class="sec" id="uLeave" style="padding:9px 11px;font-size:14px">←</button>
    <div id="uScore"></div>
    <button class="ib sec" id="uRules">?</button>
    <button class="ib sec" id="uMic">🎤</button>
    <button class="ib sec" id="uChat">💬<span class="badge" hidden></span></button>
  </div>
  <div id="uOpps"></div>
  <div id="uMid">
    <div id="uPile"><button id="uDeck" class="ucard back" aria-label="Deck"><span class="cnt">0</span></button></div>
    <div id="uDisc" class="ucard"></div>
    <div id="uInfo"></div>
    <div id="uTm"></div>
  </div>
  <div id="uStatus"></div>
  <div id="uActions"></div>
  <div id="uMe"></div>
  <div id="uHand"></div>
  <div id="uPick" hidden></div>
  <div id="uOver" class="overlay" hidden></div>`;
  $$('game').after(sec);

  // ---------- Kart HTML ----------
  const cardHtml = (c, cls = '', attrs = '') => {
    const sym = SYM[c.v] || c.v, big = !!SYM[c.v];
    return `<div class="ucard c${c.c} ${big ? 'sym' : ''} ${cls}" ${attrs}><span class="tl">${sym}${MARK[c.c]}</span><span class="ct">${sym}</span><span class="br">${sym}${MARK[c.c]}</span></div>`;
  };
  const colName = (c) => t(CNAME[c] || 'uCr');
  const COLV = { r: '#e5383b', y: '#f4b400', g: '#2fa84f', b: '#2b6cd4' };
  const nm = (seat) => (typeof nameOfSeat === 'function' ? nameOfSeat(seat) : '?');
  const mySeat = () => S.seat;

  // ---------- Vəziyyətin qəbulu ----------
  function unoState(m) {
    const first = U.gid !== m.gid;
    S.g = m; S.seat = m.seat;
    S.timerSec = m.timerSec || 0; S.timerEnd = m.timerLeft ? performance.now() + m.timerLeft : 0;
    const log = m.log || [];
    let deal = false;
    if (first) {
      U.gid = m.gid; U.lastN = log.length ? log[log.length - 1].n : 0; U.fresh = [];
      deal = log.length === 1 && log[0].type === 'start' && m.phase === 'play';
      U.over = ''; U.counted = false; U.wasMyTurn = false;
    } else {
      U.fresh = log.filter((e) => e.n > U.lastN);
      if (U.fresh.length) U.lastN = U.fresh[U.fresh.length - 1].n;
      deal = U.fresh.some((e) => e.type === 'start');
    }
    if (m.phase !== 'play') U.hold = Date.now() + 1300;
    show('uno');
    render(m, deal, first);
  }

  function render(g, deal, first) {
    const n = g.n, my = g.seat, r = S.room;
    if (!r) return;
    // xal paneli
    $$('uScore').innerHTML = g.scores.map((v, s) => `<span class="${s === my ? 'me' : ''}">${esc(nm(s))} <b data-u="${s}">${v}</b></span>`).join('') + `<span>/${g.target}</span>`;
    $$('uScore').querySelectorAll('b').forEach((b) => { const k = 'us' + b.dataset.u, v = +b.textContent; if (U[k] != null && U[k] < v) b.classList.add('flash'); U[k] = v; });
    // rəqiblər
    let opps = '';
    for (let k = 1; k < n; k++) {
      const seat = (my + k) % n, pl = playerAt(seat) || {}, cnt = g.counts[seat];
      opps += `<div class="opp ${g.turn === seat && g.phase === 'play' ? 'turn' : ''}" id="uopp${seat}" data-pid="${pl.id || ''}" style="--pc:${colorOf(seat)}">${cnt === 1 ? '<span class="ub">UNO</span>' : ''}<div class="av">${esc(pl.avatar || '🙂')}</div><div class="nm">${esc(pl.name || '?')}${pl.online === false ? ' ⚠️' : ''}</div><div class="cn"><i></i>${cnt}</div><div class="sc">${g.scores[seat]}</div></div>`;
    }
    $$('uOpps').innerHTML = opps;
    // dəst + atılan kart
    const myTurn = g.phase === 'play' && g.turn === my;
    const deck = $$('uDeck');
    deck.querySelector('.cnt').textContent = g.deck;
    const canDraw = myTurn && g.mustColor == null && (g.canDraw || (g.pend && true)) && g.drawnIdx == null;
    deck.classList.toggle('can', !!canDraw);
    const disc = $$('uDisc');
    disc.className = 'ucard c' + g.top.c + (SYM[g.top.v] ? ' sym' : '');
    disc.style.setProperty('--ring', g.color ? COLV[g.color] : '#fff5');
    const sym = SYM[g.top.v] || g.top.v;
    disc.innerHTML = `<span class="tl">${sym}${MARK[g.top.c]}</span><span class="ct">${sym}</span><span class="br">${sym}${MARK[g.top.c]}</span>`;
    const ringC = g.color ? COLV[g.color] : '#555';
    $$('uInfo').style.setProperty('--ring', ringC);
    $$('uInfo').innerHTML = `<div class="dir">${g.dir === 1 ? '↻' : '↺'}</div>${g.color ? `<div class="cc">${MARK[g.color]} ${colName(g.color)}</div>` : ''}${g.pend ? `<div class="pend">+${g.pend.n}</div>` : ''}<div style="color:var(--mut)">${t('uRound', { n: g.round })}</div>`;
    // status
    const st = $$('uStatus');
    st.className = myTurn ? 'mine' : '';
    if (g.phase !== 'play') st.textContent = '';
    else if (g.mustColor === my) st.textContent = t('uStartColor');
    else if (myTurn) st.textContent = g.pend ? t('uPend', { n: g.pend.n }) : g.drawnIdx != null ? t('uDrawn') : g.playable.length ? t('uYourTurn') : t('uNoCard');
    else st.textContent = t('uPlays', { n: nm(g.turn) });
    if (myTurn && !U.wasMyTurn) { if (navigator.vibrate) navigator.vibrate(70); if (!first && !deal) sfx.turn(); }
    U.wasMyTurn = myTurn;
    // mən
    const mp = playerAt(my) || {};
    const me = $$('uMe');
    me.style.setProperty('--pc', colorOf(my)); me.dataset.pid = S.me; me.className = myTurn ? 'turn' : '';
    me.innerHTML = `<span class="av">${esc(mp.avatar || S.avatar)}</span><span><span class="nm">${esc(mp.name || S.myName)}</span><br><span class="pts">${t('uPts', { n: g.handPts })}</span></span><span class="sp"></span><button class="sec" id="uReact">😊</button>`;
    $$('uReact').onclick = () => { const p = $$('rpick'); p.hidden = !p.hidden; };
    renderHand(g, deal, myTurn);
    renderActions(g, myTurn);
    if (!myTurn) U.pickIdx = null;
    if (g.mustColor === my) openPicker(null); else if (U.pickIdx == null) $$('uPick').hidden = true;
    applySpeaking();
    handleEvents(g, deal);
    renderOver(g);
    tickTimer();
  }

  function renderHand(g, deal, myTurn) {
    const idx = g.hand.map((c, i) => i);
    const order = { r: 0, y: 1, g: 2, b: 3, w: 4 };
    const val = (c) => (SYM[c.v] ? 20 + ['skip', 'rev', 'd2', 'wild', 'wd4'].indexOf(c.v) : +c.v);
    idx.sort((a, b) => { const x = g.hand[a], y = g.hand[b]; return order[x.c] - order[y.c] || val(x) - val(y); });
    const ok = new Set(g.playable);
    const hand = $$('uHand');
    const W = hand.clientWidth || innerWidth, cw = W < 360 ? 46 : 54, h = cw * 1.5;
    hand.style.setProperty('--cw', cw + 'px');
    const need = idx.length * cw;
    const ov = idx.length > 1 && need > W - 8 ? Math.min(0, (W - 8 - cw) / (idx.length - 1) - cw) : 4 - 0;
    hand.innerHTML = idx.map((i, k) => cardHtml(g.hand[i], (ok.has(i) ? 'ok' : '') + (g.drawnIdx === i ? ' drawn' : '') + (deal ? ' deal' : ''), `data-i="${i}" style="${k && ov < 0 ? 'margin-left:' + ov + 'px;' : k ? 'margin-left:4px;' : ''}${deal ? 'animation-delay:' + (k * 80 + 150) + 'ms' : ''}"`)).join('');
    hand.style.minHeight = (h + 24) + 'px';
    hand.querySelectorAll('.ucard').forEach((el) => { el.onclick = () => tapCard(+el.dataset.i, el); });
  }

  function tapCard(i, el) {
    const g = S.g; if (!g || g.phase !== 'play') return;
    if (g.turn !== S.seat) { sfx.bad(); return; }
    if (g.mustColor != null) return;
    if (!g.playable.includes(i)) { sfx.bad(); toast(t('uBadCard'), 1200); if (el && el.animate) el.classList.add('shake'), setTimeout(() => el.classList.remove('shake'), 320); return; }
    U.flyFrom = rectOf(el); U.flyAt = Date.now();
    const c = g.hand[i];
    if (c.c === 'w') { U.pickIdx = i; openPicker(i); return; }
    send({ t: 'uplay', i });
  }

  function openPicker(i) {
    const p = $$('uPick');
    p.innerHTML = `<div class="box"><b>${t('uPickColor')}</b><div class="cols">${COLS.map((c) => `<button data-c="${c}" style="background:${COLV[c]}">${MARK[c]}<small>${colName(c)}</small></button>`).join('')}</div>${i != null ? `<button class="sec" id="uPickNo" style="margin-top:10px;width:auto;height:auto;font-size:14px;padding:8px 14px">${t('cancel')}</button>` : ''}</div>`;
    p.hidden = false;
    p.querySelectorAll('[data-c]').forEach((b) => {
      b.onclick = () => {
        const color = b.dataset.c;
        if (S.g && S.g.mustColor === S.seat) send({ t: 'ucolor', color });
        else if (U.pickIdx != null) send({ t: 'uplay', i: U.pickIdx, color });
        U.pickIdx = null; p.hidden = true;
      };
    });
    const no = $$('uPickNo'); if (no) no.onclick = () => { U.pickIdx = null; p.hidden = true; };
  }

  function renderActions(g, myTurn) {
    const a = $$('uActions'); a.innerHTML = '';
    const add = (cls, txt, f) => { const b = document.createElement('button'); b.className = cls; b.textContent = txt; b.onclick = f; a.appendChild(b); return b; };
    if (g.phase !== 'play') return;
    if (g.canUno) add('unob' + (myTurn && g.hand.length === 2 ? ' pulse' : ''), t('uUno'), () => send({ t: 'uuno' }));
    if (g.canCatch) add('catchb', `${t('uCatch')} ${nm(g.vuln)}`, () => send({ t: 'ucatch' }));
    if (myTurn && g.canPass) add('sec', t('uPass'), () => send({ t: 'upass' }));
    if (myTurn && g.mustColor == null && g.drawnIdx == null && (g.canDraw || g.pend)) add('sec', g.pend ? `${t('uDraw')} +${g.pend.n}` : t('uDraw'), () => send({ t: 'udraw' }));
  }
  $$('uDeck').onclick = () => {
    const g = S.g; if (!g || g.phase !== 'play' || g.turn !== S.seat || g.mustColor != null || g.drawnIdx != null) return;
    if (g.canDraw || g.pend) send({ t: 'udraw' });
  };

  // ---------- Hadisələr: animasiya, səs, mesajlar ----------
  const deckRect = () => rectOf($$('uDeck'));
  const seatRect = (seat) => (seat === S.seat ? rectOf($$('uMe')) : rectOf($$('uopp' + seat)));
  function dealFly() {
    const from = deckRect() || { left: innerWidth / 2 - 15, top: innerHeight / 2 - 23, width: 30, height: 46 };
    const targets = [rectOf($$('uHand'))];
    document.querySelectorAll('#uOpps .opp').forEach((o) => targets.push(rectOf(o)));
    targets.forEach((to, k) => { for (let j = 0; j < 4; j++) setTimeout(() => flyBack(from, to), (j * targets.length + k) * 70); });
    for (let i = 0; i < 4; i++) setTimeout(() => sfx.draw(), i * 140);
  }
  function unoBanner(seat) {
    const W = window.Wallet ? Wallet.get() : {}, fxId = W.unofx || 'standart';
    const rc = seatRect(seat) || { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };
    const x = rc.left + rc.width / 2, y = rc.top + rc.height / 2;
    const d = document.createElement('div');
    d.className = 'ubanner'; d.textContent = (window.CATALOG && CATALOG.unofx[fxId] ? CATALOG.unofx[fxId].ic : '📣') + ' UNO! ';
    document.body.appendChild(d); setTimeout(() => d.remove(), 1400);
    try {
      if (fxId === 'konfeti') confetti(45);
      else if (fxId === 'ildirim' && typeof slamImpact === 'function') slamImpact('ildirim', x, y);
      else if (fxId === 'atesfeshan' && typeof emojiBurst === 'function') { emojiBurst(x, y, '🎆', 10, 140); emojiBurst(innerWidth / 2, innerHeight * 0.35, '✨', 12, 120); }
    } catch (_) { /* effekt vacib deyil */ }
    sfx.win();
  }
  function handleEvents(g, deal) {
    if (deal) dealFly();
    const my = S.seat;
    for (const e of U.fresh) {
      if (e.type === 'play') {
        const el = $$('uDisc');
        const from = e.seat === my ? ((U.flyFrom && Date.now() - U.flyAt < 3000) ? U.flyFrom : seatRect(my)) : seatRect(e.seat);
        if (e.seat === my) U.flyFrom = null;
        flyIn(el, from, { s: 1.5, rot: e.seat === my ? 0 : -18, d: 480 });
        setTimeout(() => sfx.place(), 380);
        if (e.skip != null) toast(t('uEvSkip', { n: nm(e.skip) }), 1400);
        if (e.rev) toast(t('uEvRev'), 1200);
        if (e.card && e.card.c === 'w' && e.color) toast(t('uEvColor', { c: colName(e.color) }), 1300);
      } else if (e.type === 'draw') {
        flyBack(deckRect(), seatRect(e.seat));
        sfx.draw();
        if (e.seat !== my) toast(t('uEvDraw', { n: nm(e.seat) }), 1100);
      } else if (e.type === 'penalty') {
        const v = e.victim != null ? e.victim : e.seat;
        for (let k = 0; k < Math.min(e.cnt || 0, 5); k++) setTimeout(() => { flyBack(deckRect(), seatRect(v)); sfx.draw(); }, 120 + k * 110);
        toast(t('uEvPen', { n: nm(v), c: e.cnt }), 1800);
      } else if (e.type === 'pass') {
        sfx.pass();
        if (e.seat !== my) { const pp = playerAt(e.seat); if (pp && pp.id) floatReact(pp.id, '🙅 Pas!'); }
      } else if (e.type === 'uno') {
        unoBanner(e.seat);
      } else if (e.type === 'catch') {
        toast(t('uEvCatch', { a: nm(e.seat), b: nm(e.victim), c: e.cnt }), 2200);
        for (let k = 0; k < (e.cnt || 0); k++) setTimeout(() => flyBack(deckRect(), seatRect(e.victim)), k * 110);
        sfx.bad();
      } else if (e.type === 'reshuffle') {
        toast(t('uEvShuf'), 1400);
      } else if (e.type === 'color') {
        toast(t('uEvColor', { c: colName(e.color) }), 1300);
      }
    }
    U.fresh = [];
  }

  function tickTimer() {
    const g = S.g, tm = $$('uTm'); if (!g || g.game !== 'uno' || $$('uno').hidden) return;
    if (g.phase === 'play' && S.timerSec && S.timerEnd) {
      const left = Math.max(0, (S.timerEnd - performance.now()) / 1000), sec = Math.ceil(left);
      tm.innerHTML = `⏱ ${sec}<div class="bar"><i style="width:${Math.min(100, left * 100 / S.timerSec)}%;background:${left <= 5 ? '#ef4444' : '#4ade80'}"></i></div>`;
      if (g.turn === S.seat && left <= 5 && left > 0 && tickTimer.last !== sec) { tickTimer.last = sec; sfx.tick(); }
    } else tm.innerHTML = '';
  }
  setInterval(tickTimer, 250);

  // ---------- Raund / oyun sonu ----------
  function renderOver(g) {
    const o = $$('uOver');
    if (g.phase === 'play' || !g.result) { o.hidden = true; U.over = ''; U.counted = false; return; }
    const wait = U.hold - Date.now();
    if (wait > 0) { o.hidden = true; clearTimeout(U.holdT); U.holdT = setTimeout(() => { if (S.g === g || (S.g && S.g.game === 'uno')) renderOver(S.g); }, wait + 20); return; }
    const r = g.result, isHost = S.room.host === S.me;
    const humansOn = S.room.players.filter((p) => !p.bot && p.online);
    const iReady = (g.ready || []).includes(S.me);
    const rdyTxt = t('uContinue') + (humansOn.length > 1 ? ` (${(g.ready || []).length}/${humansOn.length})` : '');
    const rmN = (g.rematch || []).length, rmOn = (g.rematch || []).includes(S.me);
    const key = `${g.phase}:${g.round}:${g.winnerUnit}`;
    if (U.over === key) {
      const rb = $$('uRm'); if (rb) { rb.textContent = rmOn ? `${t('uWaiting')} (${rmN}/${humansOn.length})` : `${t('uRematch')} (${rmN}/${humansOn.length})`; rb.disabled = rmOn; }
      const b = $$('uRdy'); if (b) { b.textContent = iReady ? t('uWaiting') : rdyTxt; b.disabled = iReady; }
      return;
    }
    U.over = key;
    const title = g.phase === 'over' ? t('uGameWon', { n: esc(nm(g.winnerUnit)) }) : r.winSeat == null ? t('uTie') : t('uWon', { n: esc(nm(r.winSeat)) });
    const kind = r.kind === 'uno' ? t('uUnoTxt') : t('uBlockTxt');
    const hands = r.hands.map((h, s) => `<div class="rh"><b style="color:${colorOf(s)}">${esc(nm(s))}:</b>${h.length ? h.map((c) => cardHtml(c, 'mini')).join('') : '—'}</div>`).join('');
    const scores = g.scores.map((v, s) => `${esc(nm(s))} ${v}`).join(' · ');
    let foot;
    if (g.phase === 'over') foot = `<button class="big" id="uRm" ${rmOn ? 'disabled' : ''}>${t('uRematch')} (${rmN}/${humansOn.length})</button>` + (isHost ? `<button class="big" id="uAgain" style="margin-top:8px">${t('uAgain')}</button>` : `<div class="sub">${t('uWaitHost')}</div>`) + `<button class="sec big" id="uExit" style="margin-top:8px">${t('uExit')}</button>`;
    else foot = `<button class="big" id="uRdy" ${iReady ? 'disabled' : ''}>${iReady ? t('uWaiting') : rdyTxt}</button><div class="sub" style="margin:6px 0 0">${t('uAutoNext')}</div>`;
    o.innerHTML = `<div class="modal"><h2>${title}</h2><div style="color:var(--mut)">${kind}</div>${r.winSeat != null ? `<div class="big-n">+${r.add}</div>` : ''}<div style="margin:8px 0;text-align:left">${hands}</div><div style="margin:6px 0 10px">${scores} / ${g.target}</div>${foot}</div>`;
    o.hidden = false;
    if ($$('uRm')) $$('uRm').onclick = () => send({ t: 'rematch' });
    if ($$('uAgain')) $$('uAgain').onclick = () => send({ t: 'start' });
    if ($$('uExit')) $$('uExit').onclick = () => send({ t: 'leave' });
    if ($$('uRdy')) $$('uRdy').onclick = () => send({ t: 'ready' });
    if (g.phase === 'over') {
      const won = g.winnerUnit === g.myUnit;
      if (!U.counted) { U.counted = true; const s = getStats(); s.played++; if (won) s.won++; localStorage.setItem('dx_stats', JSON.stringify(s)); }
      if (won) { sfx.win(); confetti(110); } else sfx.lose();
    } else if (r.winSeat === g.myUnit) { sfx.win(); confetti(30); }
  }

  // ---------- Qaydalar pəncərəsi ----------
  function rulesDialog() {
    dialog(`<h2>${t('uRulesTitle')}</h2>${[1, 2, 3, 4, 5, 6, 7, 8].map((i) => `<p>• ${t('uR' + i)}</p>`).join('')}<div class="row"><button id="dlgOk">OK</button></div>`);
  }
  $$('uRules').onclick = rulesDialog;
  $$('uLeave').onclick = () => leave();
  $$('uChat').onclick = () => openChat();
  $$('uMic').onclick = async () => { await toggleMic(); const b = $$('uMic'); b.classList.toggle('on', micOn); b.textContent = micOn ? '🎙️' : '🎤'; };

  // ---------- Reaksiya / sürətli çat panelləri (UNO üçün) ----------
  function swapPanels(on) {
    const rp = $$('rpick'), qk = $$('quick');
    if (on) {
      if (!U.panels) U.panels = { rp: rp.innerHTML, qk: qk.innerHTML };
      rp.innerHTML = UNO_REACTIONS.map((e) => `<button${e.length > 2 ? ' class="txt"' : ''}>${e}</button>`).join('');
      rp.querySelectorAll('button').forEach((b, i) => { b.onclick = () => { send({ t: 'react', e: UNO_REACTIONS[i] }); rp.hidden = true; }; });
      qk.innerHTML = UNO_QUICK.map((q) => `<button>${q}</button>`).join('');
      qk.querySelectorAll('button').forEach((b, i) => { b.onclick = () => send({ t: 'chat', text: UNO_QUICK[i] }); });
    } else if (U.panels) {
      rp.innerHTML = REACTIONS.map((e) => `<button${e.length > 2 ? ' class="txt"' : ''}>${e}</button>`).join('');
      rp.querySelectorAll('button').forEach((b, i) => { b.onclick = () => { send({ t: 'react', e: REACTIONS[i] }); rp.hidden = true; }; });
      qk.innerHTML = QUICK.map((q) => `<button>${q}</button>`).join('');
      qk.querySelectorAll('button').forEach((b, i) => { b.onclick = () => send({ t: 'chat', text: QUICK[i] }); });
      U.panels = null;
    }
    rp.hidden = true;
  }
  function applyPack() {
    if (!U.active) return;
    const w = window.Wallet ? Wallet.get() : {};
    sfx.pack = SOUND_PACK[w.unosound] || 'standart';
  }
  if (window.Wallet) Wallet.onChange(applyPack);

  function enterUno() {
    if (!U.active) { U.active = true; swapPanels(true); }
    applyPack();
  }
  function leaveUno() {
    if (!U.active) return;
    U.active = false; U.gid = null; U.pickIdx = null;
    $$('uno').hidden = true; $$('uOver').hidden = true; $$('uPick').hidden = true; U.over = '';
    swapPanels(false);
    if (window.Wallet) sfx.pack = Wallet.get().sound || 'standart';
  }

  // ---------- Qlobal funksiyaları bükmək ----------
  const origShow = window.show, origHandleState = window.handleState, origRenderRoom = window.renderRoom;
  window.show = function (id) {
    if (id === 'uno') {
      for (const s of ['home', 'lobby', 'game']) $$(s).hidden = true;
      $$('uno').hidden = false;
      if (typeof stopPoll === 'function') stopPoll();
      enterUno();
      return;
    }
    leaveUno();
    return origShow.apply(this, arguments);
  };
  window.handleState = function (m) {
    if (m && m.game === 'uno') { unoState(m); return; }
    return origHandleState.apply(this, arguments);
  };
  const origShare = $$('shareBtn').onclick;
  window.renderRoom = function () {
    const r = S.room;
    if (r && r.game === 'uno') {
      if (GAME.get() !== 'uno') GAME.set('uno');
      if (r.started) { if (S.g && S.g.game === 'uno') show('uno'); return; }
      U.gid = null;
      origRenderRoom.apply(this, arguments);
      lobbyUno(r);
      return;
    }
    $$('shareBtn').onclick = origShare;
    return origRenderRoom.apply(this, arguments);
  };
  function lobbyUno(r) {
    const stack = r.uno && r.uno.stack;
    $$('roomChips').innerHTML = `<span class="chip">${t('uTargetChip', { n: r.target })}</span><span class="chip">${r.timer ? '⏱ ' + r.timer + ' s' : '⏱ ∞'}</span><span class="chip">${r.pub ? '🌐' : '🔒 PİN'}</span>${stack ? `<span class="chip">${t('uStackChip')}</span>` : ''}<span class="chip">🃏 UNO</span>`;
    $$('plist').querySelectorAll('.team').forEach((e) => e.remove());
    $$('plist').querySelectorAll('[data-mate]').forEach((e) => e.remove());
    $$('shareBtn').onclick = async () => {
      const text = `${t('uUnoShare', { pin: S.room.pin })}\n${location.origin}/?pin=${S.room.pin}`;
      try { if (navigator.share) { await navigator.share({ text }); return; } } catch (_) { return; }
      try { await navigator.clipboard.writeText(text); toast('✓'); } catch (_) { toast('PİN: ' + S.room.pin); }
    };
  }
  // oyun masasında 'left' / başqa ekran: üstdəki wrapper leaveUno-nu çağırır

  // ---------- Masalar səhifəsi: UNO üçün uyğunlaşdırma ----------
  const seg = (k, labelKey, vals) => {
    const lbl = document.createElement('div'); lbl.className = 'lbl'; lbl.dataset.unoOnly = '1'; lbl.textContent = t(labelKey);
    const d = document.createElement('div'); d.className = 'seg'; d.dataset.unoOnly = '1'; d.dataset.uk = k;
    d.innerHTML = vals.map(([v, txt, on]) => `<button data-v="${v}" class="${on ? 'on' : ''}">${txt}</button>`).join('');
    d.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      d.querySelectorAll('button').forEach((x) => x.classList.remove('on')); b.classList.add('on');
      U.opt[k.slice(1)] = +b.dataset.v;
      document.querySelectorAll(`[data-uk="${k}"]`).forEach((o) => { if (o !== d) o.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.v === b.dataset.v)); });
    };
    return [lbl, d];
  };
  const DOMONLY_SEGS = ['br13', 'bbazar', 'fr13', 'fbazar', 'btarget', 'ftarget'];
  function buildUnoSegs() {
    for (const [panel, tag] of [['pBots', 'b'], ['pFriend', 'f']]) {
      const host = $$(panel), anchor = host.querySelector(`[data-k="${tag}target"]`);
      const t1 = seg('t' + 'target', 'target', [[200, '200', 1], [500, '500', 0]]);
      const t2 = seg('s' + 'stack', 'uStack', [[0, t('uStackOff'), 1], [1, t('uStackOn'), 0]]);
      anchor.previousElementSibling.before(...t1, ...t2);
    }
    for (const k of DOMONLY_SEGS) {
      const s = document.querySelector(`[data-k="${k}"]`);
      if (!s) continue;
      s.classList.add('dom-only'); if (s.previousElementSibling && s.previousElementSibling.classList.contains('lbl')) s.previousElementSibling.classList.add('dom-only');
    }
    $$('fbazarHint').classList.add('dom-only');
    // CSS qaydası: UNO seçilməyibsə UNO seg-ləri gizli
    css.textContent += `html:not([data-game=uno]) [data-uno-only]{display:none!important}`;
  }
  function adaptTables() {
    const uno = GAME.get() === 'uno';
    const swap = [['[data-k="bmax"] [data-v="4"]', 'pairs3', 'uVs3'], ['[data-k="fmax"] [data-v="4"]', 'pl2n4', 'uPl4']];
    for (const [sel, dom, un] of swap) { const b = document.querySelector(sel); if (b) { b.dataset.i18n = uno ? un : dom; b.textContent = t(b.dataset.i18n); } }
    document.querySelectorAll('[data-uno-only]').forEach((e) => {
      if (e.classList.contains('lbl')) e.textContent = t(e.nextElementSibling.dataset.uk === 'ttarget' ? 'target' : 'uStack');
    });
    document.querySelectorAll('[data-uk="sstack"]').forEach((d) => { const bs = d.querySelectorAll('button'); bs[0].textContent = t('uStackOff'); bs[1].textContent = t('uStackOn'); });
  }
  buildUnoSegs(); adaptTables();
  document.addEventListener('gamechange', adaptTables);
  document.addEventListener('langchange', adaptTables);

  const origCreate = $$('doCreate').onclick, origBots = $$('doBots').onclick;
  $$('doCreate').onclick = (e) => {
    if (GAME.get() !== 'uno') return origCreate.call($$('doCreate'), e);
    if (needName()) send({ t: 'create', max: S.opt.fmax, timer: S.opt.ftimer, pub: !!S.opt.fpub, target: U.opt.target, uno: { stack: !!U.opt.stack } });
  };
  $$('doBots').onclick = (e) => {
    if (GAME.get() !== 'uno') return origBots.call($$('doBots'), e);
    if (needName()) send({ t: 'practice', max: S.opt.bmax, level: S.opt.blevel, target: U.opt.target, uno: { stack: !!U.opt.stack } });
  };

  document.addEventListener('langchange', () => { if (U.active && S.g && S.g.game === 'uno' && !$$('uno').hidden) { U.over = ''; U.fresh = []; render(S.g, false, false); } });
  window.addEventListener('resize', () => { if (S.g && S.g.game === 'uno' && !$$('uno').hidden) renderHand(S.g, false, S.g.turn === S.seat); });
})();
