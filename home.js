'use strict';
// Ana səhifənin qabığı: yuxarı panel, alt naviqasiya, ayrı pəncərələr (Oyna, Masalar, Mağaza, Dostlar, Profil, Qaydalar, Ayarlar)
(() => {
  const $$ = (id) => document.getElementById(id);
  const C = window.CATALOG;
  const account = () => !['guest', null].includes(localStorage.getItem('dx_login'));
  const PAGES = ['play', 'tables', 'shop', 'friends', 'profile', 'clan', 'settings'];
  const MODES = { 7: 'mode7', 5: 'mode5', tel: 'modeTel' };
  let mode = localStorage.getItem('dx_mode'); if (!MODES[mode]) mode = '7';
  let max = +localStorage.getItem('dx_max') || 2;
  window.PLAY_MODE = mode;
  let cur = 'play', before = 'play';

  const ICON = {
    shop: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
    friends: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    play: '<polygon points="7 4 20 12 7 20 7 4"/>',
    profile: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    clan: '<path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z"/><path d="M9 12l2 2 4-4"/>',
  };
  const NAV = ['shop', 'friends', 'play', 'profile', 'clan'];

  // ---------- naviqasiya ----------
  function drawNav() {
    $$('bnav').innerHTML = NAV.map((k) => k === 'play'
      ? `<button class="center ${cur === 'play' ? 'on' : ''}" data-p="play"><span class="c"><svg viewBox="0 0 24 24">${ICON.play}</svg></span><span>${t('play')}</span></button>`
      : `<button class="${cur === k ? 'on' : ''}" data-p="${k}"><svg viewBox="0 0 24 24">${ICON[k]}</svg><span>${t(k)}</span></button>`).join('');
    $$('bnav').querySelectorAll('button').forEach((b) => { b.onclick = () => go(b.dataset.p); });
  }
  window.go = (p, opts = {}) => {
    if (!PAGES.includes(p)) p = 'play';
    if (p !== cur) before = cur;
    cur = p;
    PAGES.forEach((x) => { $$('pg-' + x).hidden = x !== p; });
    $$('pages').scrollTop = 0;
    if (p !== 'tables') stopPoll();
    drawNav();
    if (p === 'shop') renderShop();
    else if (p === 'friends') renderFriends();
    else if (p === 'clan') renderClan();
    else if (p === 'settings') drawSettings();
    else if (p === 'profile') drawProfile();
    else if (p === 'play') { drawPlay(); send({ t: 'tables' }); }
    else if (p === 'tables') {
      send({ t: 'tables' });
      const map = { pOpen: 'goOpen', pFriend: 'goFriend', pBots: 'goBots', pQuick: 'goQuick' };
      if (opts.open && $$(opts.open).hidden) $$(map[opts.open]).click();
    }
  };
  document.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => go(b.dataset.go, { open: b.dataset.open }); });
  document.querySelectorAll('[data-back]').forEach((b) => { b.onclick = () => go(cur === 'tables' ? 'play' : before === cur ? 'play' : before); });

  // ---------- yuxarı panel ----------
  const level = () => 1 + Math.floor(getStats().won / 3);
  function drawTop() {
    const nameV = $$('nameIn').value.trim() || localStorage.getItem('dx_name') || '';
    const img = account() && window.ME && window.ME.img;
    $$('tbAv').innerHTML = img ? `<img src="${img}" alt="">` : esc(S.avatar);
    $$('tbName').textContent = nameV || t('guestMode');
    $$('tbLvl').textContent = level();
    const s = getStats();
    let sub = $$('subtxt');
    if (!sub) { sub = document.createElement('span'); sub.id = 'subtxt'; $$('conn').before(sub); }
    sub.textContent = `🏆 ${s.won} · ${s.played ? Math.round(s.won * 100 / s.played) : 0}% `;
    $$('tbMoney').innerHTML = `<i>₼</i> ${Wallet.get().money} <i>+</i>`;
    $$('tbGame').querySelectorAll('[data-g]').forEach((x) => x.classList.toggle('on', x.dataset.g === GAME.get()));
    $$('tbGame').title = $$('tbGame').ariaLabel = t('switchGame');
  }
  // ---------- Oyun seçimi (Domino / UNO) ----------
  const sel = $$('gameSel');
  window.showGameSel = () => {
    localStorage.removeItem('dx_gamepick');
    applyI18n(sel);
    sel.querySelectorAll('.gcard').forEach((b) => b.classList.toggle('on', GAME.has() && b.dataset.game === GAME.get()));
    sel.hidden = false;
  };
  sel.querySelectorAll('.gcard').forEach((b) => { b.onclick = () => { GAME.set(b.dataset.game); sel.hidden = true; drawTop(); go('play'); }; });
  $$('tbGame').onclick = () => { const g = GAME.get() === 'uno' ? 'domino' : 'uno'; GAME.set(g); toast(t('switchedTo', { g: GAME.name(g) }), 1800); };
  // aktiv oyun dəyişəndə ana səhifə, açıq masalar siyahısı (shop.js və social-ui.js öz hissəsini özü yeniləyir)
  document.addEventListener('gamechange', () => { drawTop(); drawPlay(); if (cur === 'tables') send({ t: 'tables' }); });
  $$('tbAvatar').onclick = () => go('profile');
  $$('tbMoney').onclick = () => go('shop');
  $$('tbGear').onclick = () => go('settings');
  for (const ev of ['statschange', 'avchange', 'onlinechange']) document.addEventListener(ev, () => { drawTop(); if (cur === 'play') drawPlay(); });
  Wallet.onChange(() => { drawTop(); if (cur === 'play') drawBonus(); });
  // hesabın adı serverdə fərqlidirsə (məs. ilk dəfə ad seçilib) yerli adı da yenilə
  document.addEventListener('avchange', () => {
    if (account() && window.ME && window.ME.name && window.ME.name !== localStorage.getItem('dx_name')) {
      localStorage.setItem('dx_name', window.ME.name); $$('nameIn').value = window.ME.name;
      if (!S.room) send({ t: 'rename', name: window.ME.name, avatar: S.avatar });
    }
    drawTop();
  });

  // ---------- Oyna ----------
  function drawBonus() {
    const left = Wallet.bonusLeft(), box = $$('bonusCard');
    box.innerHTML = `<b>${t('freeTea')}</b><button id="bonusBtn" class="${left ? 'sec' : ''}">${left ? t('bonusIn', { t: left >= 3600000 ? Math.floor(left / 3600000) + 'h ' + Math.ceil(left % 3600000 / 60000) + 'm' : Math.ceil(left / 60000) + 'm' }) : t('claim', { n: C.BONUS })}</button>`;
    $$('bonusBtn').onclick = () => Wallet.claim().then(drawBonus);
  }
  function drawPlay() {
    drawBonus();
    $$('onlineTxt').textContent = t('onlineNow', { n: Math.max(1, S.online || 1) });
    $$('modeSeg').hidden = GAME.get() === 'uno'; // 7/5 daş və telefon rejimi yalnız Dominoya aiddir
    $$('modeSeg').innerHTML = ['7', '5', 'tel'].map((k) => [k, MODES[k]]).map(([k, v]) => `<button data-m="${k}" class="${k === mode ? 'on' : ''}">${t(v)}</button>`).join('');
    $$('modeSeg').querySelectorAll('button').forEach((b) => { b.onclick = () => { mode = b.dataset.m; window.PLAY_MODE = mode; localStorage.setItem('dx_mode', mode); drawPlay(); }; });
    $$('playTitle').textContent = `${GAME.get() === 'uno' ? 'UNO' : '101'} · ${t('pl2', { n: max })}`;
    $$('swapBtn').textContent = '⇄ ' + t('swap');
    $$('playSub').textContent = `${t('perGame')} +${C.REWARD_WIN} ₼`;
  }
  $$('swapBtn').onclick = () => { max = max === 4 ? 2 : max + 1; localStorage.setItem('dx_max', max); drawPlay(); };
  $$('playBtn').onclick = () => { if (needName()) send({ t: 'quick', max }); };

  // ---------- Profil ----------
  function drawProfile() {
    $$('nameIn').readOnly = account() && !!localStorage.getItem('dx_name');
    $$('photoBox').innerHTML = account() ? `<div class="lbl">${t('photo')}</div><label class="sec" style="display:block;text-align:center;padding:12px;border-radius:12px;border:1px solid var(--line)">${t('changePhoto')}<input type="file" accept="image/*" hidden id="photoIn"></label>` : '';
    if ($$('photoIn')) $$('photoIn').onchange = pickPhoto;
    renderAvatars(); renderStats();
  }
  $$('nameIn').addEventListener('change', () => {
    const v = $$('nameIn').value.trim();
    if (!v || $$('nameIn').readOnly) return;
    localStorage.setItem('dx_name', v);
    if (!S.room) send({ t: 'rename', name: v, avatar: S.avatar });
    drawTop();
  });

  // ---------- Qaydalar ----------
  function drawRules() {
    $$('pg-rules').innerHTML = `<div class="phead"><h2>${t('rulesTitle')}</h2></div><div class="card">${[1, 2, 3, 4, 5, 6, 7, 8].map((i) => `<div class="rule"><i>${i}</i><span>${t('rules' + i)}</span></div>`).join('')}</div>`;
  }

  // ---------- Ayarlar ----------
  const nameNow = () => $$('nameIn').value.trim() || localStorage.getItem('dx_name') || '';
  function drawSettings() {
    const acc = account(), pwd = localStorage.getItem('dx_login') === 'password';
    const row = (label, inner) => `<div class="setrow"><span>${label}</span>${inner}</div>`;
    $$('pg-settings').innerHTML = `<div class="phead"><button class="sec back" data-back>←</button><h2>${t('settings')}</h2></div>
      <div class="card"><h3>${t('language')}</h3><div class="langs">${Object.entries(I18N.LANGS).map(([k, v]) => `<button data-lang="${k}" class="${k === I18N.lang ? '' : 'sec'}">${v}</button>`).join('')}</div></div>
      <div class="card">${row(t('sound'), `<button id="stSnd" class="${sfx.on ? '' : 'sec'}">${sfx.on ? t('soundOn') : t('soundOff')}</button>`)}</div>
      <div class="card"><h3>${t('account')}</h3>
        <div class="sub" style="margin:0 0 6px">${acc ? t('loggedAs', { n: esc(nameNow()) }) : t('guestMode') + (nameNow() ? ' · ' + esc(nameNow()) : '')}</div>
        ${row(t('changeName'), '<button class="sec" id="stName">✎</button>')}
        ${acc ? row(pwd ? t('changePass') : t('setPass'), '<button class="sec" id="stPass">✎</button>') : ''}
        ${row(acc ? t('logout') : t('login'), `<button class="sec" id="stLogout">${acc ? '⎋' : '→'}</button>`)}
        ${acc ? row(t('deleteAcc'), `<button class="danger" id="stDel">🗑</button>`) : ''}
      </div>`;
    $$('pg-settings').querySelector('[data-back]').onclick = () => go(before === 'settings' ? 'play' : before);
    $$('pg-settings').querySelectorAll('[data-lang]').forEach((b) => { b.onclick = () => I18N.set(b.dataset.lang); });
    $$('stSnd').onclick = () => { toggleSound(); drawSettings(); };
    $$('stName').onclick = changeName;
    if ($$('stPass')) $$('stPass').onclick = () => changePass(pwd);
    $$('stLogout').onclick = () => { if (acc) logout(); else { localStorage.removeItem('dx_login'); location.reload(); } };
    if ($$('stDel')) $$('stDel').onclick = () => deleteAcc(pwd);
  }
  const done = (id) => { $$('dlg').hidden = true; };
  function changeName() {
    dialog(`<h2>${t('changeName')}</h2><input id="dIn" maxlength="18" value="${esc(nameNow())}" style="margin:8px 0"><div class="row"><button class="sec" id="dNo">${t('cancel')}</button><button id="dYes">${t('save')}</button></div>`, () => {
      $$('dNo').onclick = done;
      $$('dYes').onclick = async () => {
        const v = $$('dIn').value.trim();
        if (!v) return;
        try {
          if (account()) { const d = await api('rename', { name: v }); if (window.ME) window.ME.name = d.name; localStorage.setItem('dx_name', d.name); $$('nameIn').value = d.name; }
          else { localStorage.setItem('dx_name', v.slice(0, 18)); $$('nameIn').value = v.slice(0, 18); }
          if (!S.room) send({ t: 'rename', name: $$('nameIn').value, avatar: S.avatar });
          done(); toast(t('nameChanged')); drawTop(); drawSettings();
        } catch (_) { /* api özü xəta göstərdi */ }
      };
    });
  }
  function changePass(hasOld) {
    dialog(`<h2>${hasOld ? t('changePass') : t('setPass')}</h2>${hasOld ? `<input id="dOld" type="password" placeholder="${t('oldPass')}" style="margin:6px 0">` : ''}<input id="dNew" type="password" placeholder="${t('newPass')}" style="margin:6px 0 10px"><div class="row"><button class="sec" id="dNo">${t('cancel')}</button><button id="dYes">${t('save')}</button></div>`, () => {
      $$('dNo').onclick = done;
      $$('dYes').onclick = () => api('changepass', { pass: hasOld ? $$('dOld').value : '', newpass: $$('dNew').value }).then(() => { done(); toast(t('passChanged')); localStorage.setItem('dx_login', 'password'); drawSettings(); }).catch(() => {});
    });
  }
  function deleteAcc(hasPass) {
    dialog(`<h2>${t('deleteAcc')}</h2><p>${t('deleteWarn')}</p>${hasPass ? `<input id="dPw" type="password" placeholder="${t('pass')}" style="margin:6px 0 10px">` : ''}<div class="row"><button class="sec" id="dNo">${t('cancel')}</button><button class="danger" id="dYes">${t('delete')}</button></div>`, () => {
      $$('dNo').onclick = done;
      $$('dYes').onclick = () => api('delete', { pass: hasPass ? $$('dPw').value : '' }).then(() => { ['dx_wallet', 'dx_stats'].forEach((k) => localStorage.removeItem(k)); logout(); }).catch(() => {});
    });
  }

  // ---------- dil dəyişəndə hamısını yenilə ----------
  function relabel() {
    applyI18n(); drawNav(); drawTop(); renderTables(); renderStats(); renderAvatars();
    if (cur === 'play') drawPlay(); else if (cur === 'clan') renderClan(); else if (cur === 'settings') drawSettings(); else if (cur === 'profile') drawProfile();
  }
  document.addEventListener('langchange', relabel);

  // ana səhifə görünəndə açıq masalar / onlayn sayı vaxtaşırı yenilənir
  setInterval(() => { if (!$$('home').hidden && cur === 'play') send({ t: 'tables' }); }, 10000);

  relabel();
  go('play');
  loadMe();
  // girişdən (və ya qonaq kimi girişdən) sonra, yaxud oyun hələ seçilməyibsə ana menyudan əvvəl seçim ekranı
  if (localStorage.getItem('dx_login') && (localStorage.getItem('dx_gamepick') || !GAME.has())) showGameSel();
})();
