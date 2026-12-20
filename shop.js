'use strict';
// Mağaza pəncərəsi + pul kisəsi (hesabda server, qonaqda telefonun yaddaşı)
(() => {
  const C = window.CATALOG;
  const account = () => !['guest', null].includes(localStorage.getItem('dx_login'));
  const local = () => { try { return JSON.parse(localStorage.getItem('dx_wallet')) || {}; } catch (_) { return {}; } };
  let W = C.norm(account() ? {} : local());
  let tab = GAME.get() === 'uno' ? 'cardbacks' : 'tiles', timer = null;
  const TAB_SETS = { domino: ['tiles', 'tables', 'avatars', 'sounds', 'slams'], uno: ['cardbacks', 'unotables', 'avatars', 'unosounds', 'unofx'] };
  const tabsNow = () => TAB_SETS[GAME.get()];
  const subs = [];
  const nm = (o) => o.n[I18N.lang] || o.n.az;

  // daş və masa görünüşü üçün CSS (bir dəfə yaradılır)
  const st = document.head.appendChild(document.createElement('style'));
  st.textContent = Object.entries(C.tiles).filter(([, v]) => v.bg).map(([k, v]) =>
    `body[data-skin=${k}]{--tline:${v.line}}body[data-skin=${k}] .tile,.sw-${k}{background:${v.bg}}body[data-skin=${k}] .tile .h b{background:${v.pip};box-shadow:none}`).join('')
    + Object.entries(C.tables).map(([k, v]) => `body[data-table=${k}]{--board-bg:${v.bg};--board-size:${v.size || 'auto'}}`).join('')
    // UNO: kart arxası və masa (2-ci mərhələdə UNO lövhəsi bu dəyişənləri oxuyur)
    + Object.entries(C.cardbacks).map(([k, v]) => `body[data-cardback=${k}]{--cardback-bg:${v.bg}}`).join('')
    + Object.entries(C.unotables).map(([k, v]) => `body[data-unotable=${k}]{--uno-board-bg:${v.bg};--uno-board-size:${v.size || 'auto'}}`).join('')
    + '@keyframes unoFx{0%{transform:translate(-50%,-50%) scale(.3);opacity:0}25%{transform:translate(-50%,-50%) scale(1.25);opacity:1}100%{transform:translate(-50%,-90%) scale(1);opacity:0}}';

  const apply = () => {
    document.body.dataset.skin = W.skin; document.body.dataset.table = W.table;
    document.body.dataset.cardback = W.cardback; document.body.dataset.unotable = W.unotable; document.body.dataset.unosound = W.unosound; document.body.dataset.unofx = W.unofx;
    if (typeof sfx !== 'undefined') { sfx.pack = W.sound; sfx.slamFx = W.slam; } // seçilmiş səs paketi və çırpma effekti
    subs.forEach((f) => f());
  };

  async function call(a, kind, item) {
    if (account()) {
      const r = await fetch('/api', { method: 'POST', body: JSON.stringify({ a, kind, item, token: localStorage.getItem('dx_token') }) });
      const d = await r.json();
      if (d.wallet) W = C.norm(d.wallet);
      if (d.error) { const e = new Error(d.code ? t('err.' + d.error) : tServer(d.error)); e.left = d.bonusLeft; e.code = d.error; apply(); throw e; }
      if (!d.wallet) throw new Error(tServer(d.error || ''));
    } else {
      const r = C.apply(W, a, kind, item);
      W = r.w; localStorage.setItem('dx_wallet', JSON.stringify(W)); apply();
      if (r.err) { const e = new Error(t('err.' + r.err)); e.code = r.err; e.left = r.left; throw e; }
    }
    apply();
  }
  const run = (a, kind, item) => call(a, kind, item).then(() => {
    if (kind === 'avatar' && (a === 'equip' || a === 'buy') && C.has(W, 'avatar', item) && window.setAvatar) setAvatar(item);
    render();
  }).catch((e) => { toast(e.message); render(); });
  const fmt = (ms) => { const m = Math.ceil(ms / 60000); return m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + 'm'; };

  window.Wallet = {
    get: () => W,
    onChange: (f) => subs.push(f),
    refresh: () => call('wallet').catch(() => {}),
    ownedAvatars: () => Object.keys(C.avatars).filter((a) => C.has(W, 'avatar', a)),
    bonusLeft: () => C.bonusLeft(W),
    claim: () => call('bonus').then(() => toast(t('gotBonus', { n: C.BONUS }))).catch((e) => toast(e.code === 'wait' ? t('wait', { t: fmt(e.left || C.bonusLeft(W)) }) : e.message)),
    reward(m) { // oyun bitəndə server göndərir
      if (m.account) call('wallet').catch(() => {}); else { W.money += m.amount; localStorage.setItem('dx_wallet', JSON.stringify(W)); apply(); }
      toast(t('reward', { n: m.amount }), 3500);
    },
  };

  const coin = (n) => `<i style="font-style:normal;color:#c9a642">₼</i> <b>${n}</b>`;
  const tilePrev = (k) => {
    const v = C.tiles[k], pip = v.pip || '#e5e7eb', bg = v.bg || 'linear-gradient(155deg,#2c3a58,#141b2c)', ln = v.line || '#ffffff30';
    const half = (pos) => pos.map(([x, y]) => `<b style="left:${x}px;top:${y}px;background:${pip}"></b>`).join('');
    return `<span class="ptile" style="background:${bg};--tline:${ln}"><i>${half([[5, 5], [19, 19]])}</i><i>${half([[5, 5], [12, 12], [19, 19], [5, 19], [19, 5]])}</i></span>`;
  };
  const prev = (kind, k) => kind === 'tile' ? `<div class="prev" style="background:#12271f">${tilePrev(k)}</div>`
    : kind === 'table' ? `<div class="prev" style="background:${C.tables[k].bg};background-size:${C.tables[k].size || 'auto'}">${tilePrev(W.skin)}</div>`
    : kind === 'cardback' ? `<div class="prev"><span style="display:block;width:46px;height:68px;border-radius:8px;border:2px solid #fff;background:${C.cardbacks[k].bg}"></span></div>`
    : kind === 'unotable' ? `<div class="prev" style="background:${C.unotables[k].bg};background-size:${C.unotables[k].size || 'auto'}"><span style="display:block;width:34px;height:50px;border-radius:6px;border:2px solid #fff;background:${C.cardbacks[W.cardback].bg}"></span></div>`
    : ['sound', 'slam', 'unosound', 'unofx'].includes(kind) ? `<div class="prev big">${({ sound: C.sounds, slam: C.slams, unosound: C.unosounds, unofx: C.unofx })[kind][k].ic}</div>`
    : `<div class="prev big">${k}</div>`;
  // önizləmə: səs paketini dinlə / çırpma effektini göstər (index.html-dəki sfx və slamImpact)
  const preview = (kind, k) => {
    if (typeof sfx === 'undefined') return;
    sfx.init();
    if (kind === 'sound') sfx.demo(k);
    else if (kind === 'unosound') sfx.demo({ standart: 'standart', yumsaq: 'taxta', retro: 'retro' }[k] || 'standart'); // real UNO səsləri 2-ci mərhələdə
    else if (kind === 'unofx') unoFxPreview(k);
    else if (typeof slamImpact === 'function') slamImpact(k, innerWidth / 2, innerHeight * 0.35);
  };
  // “UNO!” effektinin sadə önizləməsi
  const FX_STYLE = { standart: 'color:#ffd23f;text-shadow:0 0 14px #ff3b3b', konfeti: 'color:#fff;text-shadow:0 0 12px #ff4d9d,0 0 24px #38bdf8', ildirim: 'color:#fff8b0;text-shadow:0 0 10px #fde047,0 0 28px #3b82f6', atesfeshan: 'color:#ffd23f;text-shadow:0 0 12px #f97316,0 0 30px #ef4444' };
  function unoFxPreview(k) {
    const d = document.body.appendChild(document.createElement('div'));
    d.textContent = (C.unofx[k].ic || '') + ' UNO! ' + (C.unofx[k].ic || '');
    d.style.cssText = `position:fixed;left:50%;top:38%;z-index:2000;font-size:46px;font-weight:900;pointer-events:none;animation:unoFx 1.3s ease-out forwards;${FX_STYLE[k] || FX_STYLE.standart}`;
    setTimeout(() => d.remove(), 1400);
  }
  const TABS = { tiles: ['tile', C.tiles, 'tileSkins'], tables: ['table', C.tables, 'tableSkins'], avatars: ['avatar', C.avatars, 'avatarSkins'], sounds: ['sound', C.sounds, 'soundSkins'], slams: ['slam', C.slams, 'slamSkins'],
    cardbacks: ['cardback', C.cardbacks, 'cardbackSkins'], unotables: ['unotable', C.unotables, 'unotableSkins'], unosounds: ['unosound', C.unosounds, 'unosoundSkins'], unofx: ['unofx', C.unofx, 'unofxSkins'] };

  function render() {
    const root = document.getElementById('pg-shop');
    if (!root || root.hidden) return;
    if (!tabsNow().includes(tab)) tab = tabsNow()[0];
    const [kind, src] = TABS[tab];
    const cur = { tile: W.skin, table: W.table, avatar: S.avatar, sound: W.sound, slam: W.slam, cardback: W.cardback, unotable: W.unotable, unosound: W.unosound, unofx: W.unofx }[kind];
    const fx = ['sound', 'slam', 'unosound', 'unofx'].includes(kind);
    const left = C.bonusLeft(W);
    root.innerHTML = `<div class="phead"><h2>${t('shop')}</h2><span class="pill" style="cursor:default">${coin(W.money)}</span></div>
      <div class="bonus"><b>${t('freeTea')}</b><button id="shBonus" ${left ? 'class="sec"' : ''}>${left ? t('bonusIn', { t: fmt(left) }) : t('claim', { n: C.BONUS })}</button></div>
      <div class="seg shopTabs" style="flex-wrap:wrap">${tabsNow().map((k) => [k, TABS[k]]).map(([k, v]) => `<button data-tab="${k}" style="min-width:30%" class="${k === tab ? 'on' : ''}">${t(v[2])}</button>`).join('')}</div>
      <div class="items">${Object.keys(src).map((k) => {
        const has = C.has(W, kind, k), sel = cur === k, p = C.price(kind, k);
        const name = kind === 'avatar' ? '' : nm(src[k]);
        return `<div class="item ${sel ? 'sel' : ''}">${prev(kind, k)}<div class="nm">${name}</div><div class="pr">${has ? t('owned') : coin(p)}</div>
          ${fx ? `<button class="sec pv" data-pv="${k}">${kind === 'sound' || kind === 'unosound' ? t('listen') : '▶ ' + t('preview')}</button>` : ''}
          <button class="act${has && !sel ? ' sec' : ''}" data-k="${k}" ${sel ? 'disabled' : ''}>${sel ? t('selected') : has ? t('select') : t('buy')}</button></div>`;
      }).join('')}</div><div class="sub" style="margin-top:12px">${t(GAME.get() === 'uno' ? 'unoHint' : fx ? 'soundHint' : 'shopHint')}</div>`;
    root.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { tab = b.dataset.tab; render(); }; });
    root.querySelectorAll('.item button.act').forEach((b) => { b.onclick = () => run(C.has(W, kind, b.dataset.k) ? 'equip' : 'buy', kind, b.dataset.k); });
    root.querySelectorAll('.item button.pv').forEach((b) => { b.onclick = () => preview(kind, b.dataset.pv); });
    const bb = root.querySelector('#shBonus'); if (bb) bb.onclick = () => Wallet.claim().then(render);
  }
  window.renderShop = () => { render(); call('wallet').then(render).catch(() => {}); clearInterval(timer); timer = setInterval(() => { if (!document.getElementById('pg-shop').hidden) render(); else clearInterval(timer); }, 30000); };
  document.addEventListener('langchange', render);
  document.addEventListener('gamechange', () => { tab = tabsNow()[0]; render(); });
  apply();
  call('wallet').catch(() => {});
})();
