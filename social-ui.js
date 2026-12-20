'use strict';
// Giriş forması, hesab API-si, Dostlar pəncərəsi (klan, mesajlar), profil şəkli
(() => {
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const account = () => !['guest', null].includes(localStorage.getItem('dx_login'));
  let chat = '', timer = null, last = '';
  const api = async (a, extra = {}, quiet) => {
    const r = await fetch('/api', { method: 'POST', body: JSON.stringify({ a, token: localStorage.getItem('dx_token'), chat, game: GAME.get(), ...extra }) });
    const d = await r.json();
    if (!r.ok) { if (!quiet) toast(tServer(d.error)); throw new Error(d.error); }
    return d;
  };
  window.api = api;
  const enter = (d) => { localStorage.setItem('dx_token', d.token); localStorage.setItem('dx_name', d.name); localStorage.setItem('dx_login', 'password'); localStorage.setItem('dx_gamepick', '1'); location.reload(); };

  // ad + şifrə ilə giriş (giriş ekranında)
  const nm = el('input', { placeholder: 'İstifadəçi adı', maxLength: 18 }), pw = el('input', { placeholder: 'Şifrə (ən azı 6)', type: 'password' });
  const btn = (text, f, cls = '') => el('button', { textContent: text, onclick: f, className: cls });
  const em = el('input', { placeholder: 'E-poçt (yalnız qeydiyyatda)', type: 'email', maxLength: 120 });
  const cd = el('input', { placeholder: 'E-poçta gələn 6 rəqəmli kod', inputMode: 'numeric', maxLength: 6, hidden: true });
  const cdBtn = btn('Kodu təsdiqlə', () => api('verify', { email: em.value, code: cd.value }).then(enter).catch(() => {}), '');
  cdBtn.hidden = true;
  const mkAcc = () => api('register', { name: nm.value, email: em.value, pass: pw.value }).then((d) => {
    cd.hidden = cdBtn.hidden = false; toast('Kod e-poçtuna göndərildi' + (d.devCode ? ' (test: ' + d.devCode + ')' : ''));
  }).catch(() => {});
  const rstBtn = btn('Parolu yenilə', () => api('reset', { email: em.value, code: cd.value, pass: pw.value }).then(enter).catch(() => {}), '');
  rstBtn.hidden = true;
  const forgot = btn('Parolu unutdum', () => api('forgot', { email: em.value }).then((d) => {
    cd.hidden = rstBtn.hidden = false; pw.placeholder = 'Yeni şifrə (ən azı 6)'; toast('E-poçt düzgündürsə, kod göndərildi' + (d.devCode ? ' (test: ' + d.devCode + ')' : ''));
  }).catch(() => {}), 'ghost');
  $('guestBtn').before(forgot, rstBtn);
  $('guestBtn').before(nm, pw, btn('Daxil ol', () => api('loginpw', { name: nm.value, pass: pw.value }).then(enter).catch(() => {})), em, btn('Hesab yarat', mkAcc, 'sec'), cd, cdBtn);
  for (const i of [nm, pw, em, cd, cdBtn, forgot, rstBtn]) i.style.width = '280px';
  $('toast').style.zIndex = 1001;

  // profil şəkli (yalnız hesabda saxlanır)
  window.pickPhoto = function (e) {
    const f = e.target.files[0]; if (!f) return;
    const img = new Image();
    img.onload = () => {
      const c = el('canvas', { width: 96, height: 96 }), s = Math.min(img.width, img.height);
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 96, 96);
      URL.revokeObjectURL(img.src);
      api('avatar', { img: c.toDataURL('image/jpeg', .8) }).then((d) => { window.ME = d.me; document.dispatchEvent(new Event('avchange')); toast(t('saved')); });
    };
    img.src = URL.createObjectURL(f);
  };
  // hesabın məlumatı (şəkil və ad) yuxarı panel üçün
  window.loadMe = () => account() ? api('me', {}, true).then((d) => { if (d.me) { window.ME = d.me; document.dispatchEvent(new Event('avchange')); } }).catch(() => {}) : Promise.resolve();

  const face = (p) => p.img ? el('img', { src: p.img, className: 'faceimg' }) : el('span', { textContent: '👤', style: 'font-size:26px' });
  const row = (p, ...extra) => el('div', { className: 'frow' }, face(p), el('span', { className: 'f', textContent: p.name }), ...extra);
  // ---------- Canlı status + “Masaya çağır” ----------
  const liveText = (l) => (!l || l.s === 'offline' ? t('stOffline') : l.s === 'online' ? t('stOnline') : l.s === 'lobby' ? t('stLobby', { pin: l.pin }) : t(l.game === 'uno' ? 'stInUno' : 'stInDomino'));
  const canInvite = () => !!(S.room && !S.room.started && !S.room.quick && S.room.players.length < S.room.max);
  const friendRow = (p, ...extra) => {
    const l = p.live || { s: 'offline' };
    const inv = canInvite() && l.s === 'online' ? [btn(t('inviteToTable'), () => send({ t: 'room-invite', toUid: p.id }), '')] : [];
    return el('div', { className: 'frow' }, face(p), el('span', { className: 'f' }, p.name, el('small', {}, el('i', { className: 'stdot ' + l.s }), liveText(l))), ...inv, ...extra);
  };
  let invT = null;
  const closeInvite = () => { clearTimeout(invT); const x = $('invPop'); if (x) x.remove(); };
  function acceptInvite(m) {
    if (S.room && S.room.pin === m.pin) return;
    GAME.set(m.game); // dəvət olunan oyuna keç
    $('dlg').hidden = true;
    if (S.room) { S.pendingJoin = m.pin; send({ t: 'leave' }); } else send({ t: 'join', pin: m.pin });
  }
  // 15 saniyəlik dəvət kartı: [Ad] səni [Domino/UNO] masasına dəvət edir
  window.showInvite = (m) => {
    closeInvite();
    const g = GAME.name(m.game === 'uno' ? 'uno' : 'domino');
    const pop = el('div', { id: 'invPop' }, el('div', { className: 't', textContent: t('inviteText', { n: m.from, g }) }), el('div', { className: 'bar' }, el('i')),
      el('div', { className: 'row' }, btn(t('invAccept'), () => { closeInvite(); acceptInvite(m); }), btn(t('invDecline'), closeInvite, 'sec')));
    document.body.append(pop);
    requestAnimationFrame(() => requestAnimationFrame(() => { const i = pop.querySelector('.bar i'); if (i) i.style.width = '0%'; }));
    invT = setTimeout(closeInvite, 15000);
    try { if (typeof sfx !== 'undefined') sfx.msg(); } catch (_) { /* səs vacib deyil */ }
  };
  // Lobbidən dostları çağırmaq üçün pəncərə
  window.openInviteDialog = () => {
    dialog(`<h2>${t('inviteFriends')}</h2><div class="invlist" id="invList"></div><div class="row"><button class="sec" id="invClose">${t('close')}</button></div>`, () => { $('invClose').onclick = () => { $('dlg').hidden = true; }; });
    const box = $('invList');
    if (!account()) { box.textContent = t('inviteGuest'); return; }
    const load = () => api('me', {}, true).then((d) => {
      if ($('dlg').hidden) return;
      box.replaceChildren(...(d.friends.length ? d.friends.map((p) => friendRow(p)) : [el('div', { className: 'sub', textContent: t('noFriendsInvite') })]));
    }).catch(() => {});
    load();
    const iv = setInterval(() => { if ($('dlg').hidden) clearInterval(iv); else load(); }, 3000);
  };
  const gIcon = () => (GAME.get() === 'uno' ? '🃏' : '🎲');
  const ask = (label, a, root, key = 'name') => {
    const i = el('input', { placeholder: label, maxLength: 18 });
    return el('div', { className: 'row', style: 'margin:8px 0' }, i, btn(t('confirm'), () => api(a, { [key]: i.value }).then((d) => draw(root, d)), ''));
  };

  function draw(root, d) {
    if (d.needName) { root.replaceChildren(el('div', { className: 'phead' }, el('h2', { textContent: t('friends') })), el('div', { className: 'card' }, el('h3', { textContent: t('yourName') }), ask(t('yourName'), 'setname', root))); return; }
    window.ME = d.me;
    const state = JSON.stringify([d.me, d.friends, d.req, d.clan, d.cinv, chat, GAME.get(), canInvite()]);
    if (state !== last) {
      last = state;
      const open = (id) => () => { chat = id; last = ''; refresh(root); };
      const people = d.friends.length ? d.friends.map((p) => friendRow(p, btn(t('write'), open(p.id), 'sec'))) : [el('div', { className: 'sub', textContent: t('noFriends') })];
      const clanBox = d.clan
        ? [el('h3', { textContent: gIcon() + ' ' + t('clan') + ': ' + d.clan.name }), ...d.clan.members.map((p) => row(p)),
          el('div', { className: 'row', style: 'margin-top:8px' }, btn(t('clanChat'), open('clan')), btn(t('leaveClan'), () => { chat = ''; last = ''; api('leaveclan').then((x) => draw(root, x)); }, 'sec'))]
        : [el('h3', { textContent: gIcon() + ' ' + t('clan') }), ask(t('clanName'), 'clan', root),
          ...(d.cinv && d.cinv.length ? [el('h3', { textContent: '📨 Klan dəvətləri' }), ...d.cinv.map((c) => el('div', { className: 'frow' }, el('span', { className: 'f', textContent: c.name }),
            btn('✓', () => api('clanaccept', { clan: c.id }).then((x) => draw(root, x))), btn('✕', () => api('clandecline', { clan: c.id }).then((x) => draw(root, x)), 'sec')))] : [])];
      if (d.clan) clanBox.splice(-1, 0, ask('➕ Klana oyunçu əlavə et (ad)', 'claninvite', root));
      const msgs = el('div', { className: 'msgbox' });
      const input = el('input', { placeholder: t('msgPh'), maxLength: 300 });
      const sendBox = el('div', { className: 'row' }, input, btn(t('send'), () => input.value.trim() && api('send', { to: chat, text: input.value }).then((x) => { input.value = ''; draw(root, x); })));
      const chatCard = chat ? [el('div', { className: 'card' }, btn('✕ ' + t('close'), () => { chat = ''; last = ''; refresh(root); }, 'sec'), msgs, sendBox)] : [];
      root.replaceChildren(
        el('div', { className: 'phead' }, el('h2', { textContent: t('friends') })),
        el('div', { className: 'card' }, el('div', { className: 'frow' }, face(d.me), el('b', { textContent: d.me.name }))),
        el('div', { className: 'card' }, el('h3', { textContent: t('addFriend') }), ask(t('friendName'), 'addfriend', root),
          ...(d.req.length ? [el('h3', { textContent: t('requests') }), ...d.req.map((p) => row(p, btn(t('accept'), () => api('addfriend', { name: p.name }).then((x) => draw(root, x)))))] : [])),
        el('div', { className: 'card' }, el('h3', { textContent: t('myFriends') }), ...people),
        dailyCard(), ratingCard(), achCard(),
        ...chatCard);
    }
    const box = root.querySelector('.msgbox');
    if (box) { box.replaceChildren(...(chat ? d.msgs.map((m) => el('p', { textContent: m.from + ': ' + m.text })) : [])); box.scrollTop = 1e9; }
  }
  // həftəlik mini-reytinq, qələbə seriyası, günün masası
  function ratingCard() {
    const box = el('div', { className: 'card' }, el('h3', { textContent: '🏆 Həftəlik reytinq' }), el('div', { className: 'sub', textContent: '…' }));
    const line = (r, i) => el('div', { className: 'frow' }, el('b', { textContent: i + 1 + '.' }), face(r), el('span', { className: 'f', textContent: r.name + (r.me ? ' (sən)' : '') }),
      el('span', { className: 'chip', textContent: r.wins + ' qələbə' }), r.streak > 1 ? el('span', { className: 'chip', textContent: '🔥' + r.streak }) : '');
    api('rating', {}, true).then((d) => {
      const list = d.friends.length > 1 ? d.friends : d.top;
      box.replaceChildren(el('h3', { textContent: '🏆 Həftəlik reytinq ' + (d.friends.length > 1 ? '(dostlar)' : '(ümumi)') }),
        el('div', { className: 'chips', style: 'margin:6px 0' }, el('span', { className: 'chip', textContent: '🔥 Seriyam: ' + d.streak }), el('span', { className: 'chip', textContent: '⭐ Rekord: ' + d.best })),
        ...(list.length ? list.map(line) : [el('div', { className: 'sub', textContent: 'Bu həftə hələ oyun yoxdur' })]),
        ...(d.clans && d.clans.length ? [el('h3', { textContent: '🛡️ Klan reytinqi', style: 'margin-top:10px' }), ...d.clans.map((c, i) => el('div', { className: 'frow' }, el('b', { textContent: i + 1 + '.' }), el('span', { className: 'f', textContent: c.name + (c.mine ? ' (klanın)' : '') }), el('span', { className: 'chip', textContent: c.wins + ' qələbə' })))] : []),
        el('h3', { textContent: '🌟 Günün Masası', style: 'margin-top:10px' }),
        ...(d.tables.length ? d.tables.map((x, i) => el('div', { className: 'frow' }, el('span', { textContent: ['🥇', '🥈', '🥉'][i] }), el('span', { className: 'f', textContent: x.n }), el('span', { className: 'chip', textContent: x.c + ' oyun' }))) : [el('div', { className: 'sub', textContent: 'Bu gün açıq masada oyun olmayıb' })]));
    }).catch(() => {});
    return box;
  }
  function dailyCard() {
    const box = el('div', { className: 'card' }, el('h3', { textContent: '📅 Gündəlik tapşırıqlar' }));
    const draw2 = (d) => box.replaceChildren(el('h3', { textContent: '📅 Gündəlik tapşırıqlar' }), ...d.tasks.map((x) => el('div', { className: 'frow' },
      el('span', { className: 'f', textContent: `${x.n} (${x.have}/${x.need})` }),
      x.claimed ? el('span', { className: 'chip', textContent: '✓' }) : btn('+' + x.rw + ' 💰', () => api('dailyclaim', { id: x.id }).then((r) => { toast('+' + x.rw + ' manat'); draw2(r); }).catch(() => {}), x.done ? '' : 'sec'))));
    api('daily', {}, true).then(draw2).catch(() => {});
    return box;
  }
  function achCard() {
    const box = el('div', { className: 'card' }, el('h3', { textContent: '🏅 Nişanlar' }));
    api('ach', {}, true).then((d) => box.replaceChildren(el('h3', { textContent: '🏅 Nişanlar' }), el('div', { className: 'chips' }, ...d.list.map((a) => el('span', { className: 'chip', textContent: a.n, style: a.ok ? 'border-color:#f5c04a;color:#f5c04a' : 'opacity:.4' }))))).catch(() => {});
    return box;
  }
  const refresh = (root) => api('me', {}, true).then((d) => draw(root, d)).catch(() => {});

  window.renderFriends = () => {
    const root = $('pg-friends');
    clearInterval(timer);
    if (!account()) {
      root.replaceChildren(el('div', { className: 'phead' }, el('h2', { textContent: t('friends') })),
        el('div', { className: 'card', style: 'text-align:center' }, el('p', { textContent: t('loginNeeded') }), btn(t('loginBtn'), () => { localStorage.removeItem('dx_login'); location.reload(); })));
      return;
    }
    chat = ''; last = ''; refresh(root);
    timer = setInterval(() => { if (root.hidden) clearInterval(timer); else refresh(root); }, 4000);
  };
  // ---------- Klan səhifəsi ----------
  let ctimer = null;
  window.renderClan = () => {
    const root = $('pg-clan');
    clearInterval(ctimer);
    const head = el('div', { className: 'phead' }, el('h2', { textContent: '🛡️ ' + t('clan') + ' · ' + gIcon() + ' ' + GAME.name(GAME.get()) }));
    if (!account()) {
      root.replaceChildren(head, el('div', { className: 'card', style: 'text-align:center' }, el('p', { textContent: t('loginNeeded') }), btn(t('loginBtn'), () => { localStorage.removeItem('dx_login'); location.reload(); })));
      return;
    }
    chat = 'clan';
    const mk = (label, a, key, okMsg) => {
      const i = el('input', { placeholder: label, maxLength: 18 });
      return el('div', { className: 'row', style: 'margin:8px 0' }, i, btn(t('confirm'), () => api(a, { [key]: i.value }).then((d) => { i.value = ''; if (okMsg) toast(okMsg); drawC(d, true); }).catch(() => {})));
    };
    const msgs = el('div', { className: 'msgbox' });
    const mi = el('input', { placeholder: t('msgPh'), maxLength: 300 });
    let key = '';
    function drawC(d, force) {
      const st = JSON.stringify([d.clan, d.cinv]);
      if (st !== key || force) {
        key = st;
        if (!d.clan) {
          root.replaceChildren(head,
            el('div', { className: 'card' }, el('h3', { textContent: 'Klan yarat' }), mk(t('clanName'), 'clan', 'name', 'Klan yaradıldı')),
            ...(d.cinv && d.cinv.length ? [el('div', { className: 'card' }, el('h3', { textContent: '📨 Klan dəvətləri' }), ...d.cinv.map((c) => el('div', { className: 'frow' }, el('span', { className: 'f', textContent: c.name }),
              btn('✓', () => api('clanaccept', { clan: c.id }).then((x) => drawC(x, true)).catch(() => {})), btn('✕', () => api('clandecline', { clan: c.id }).then((x) => drawC(x, true)).catch(() => {}), 'sec'))))] : []));
        } else {
          root.replaceChildren(head,
            el('div', { className: 'card' }, el('h3', { textContent: d.clan.name + ' (' + d.clan.members.length + ')' }), ...d.clan.members.map((p) => row(p)),
              el('h3', { textContent: '➕ Oyunçu əlavə et', style: 'margin-top:12px' }), mk('Oyunçunun adı', 'claninvite', 'name', 'Dəvət göndərildi'),
              btn(t('leaveClan'), () => api('leaveclan').then((x) => { chat = 'clan'; drawC(x, true); }).catch(() => {}), 'sec')),
            el('div', { className: 'card' }, el('h3', { textContent: t('clanChat') }), msgs,
              el('div', { className: 'row' }, mi, btn(t('send'), () => mi.value.trim() && api('send', { to: 'clan', text: mi.value }).then((x) => { mi.value = ''; drawC(x); }).catch(() => {})))));
        }
      }
      if (d.clan) { msgs.replaceChildren(...d.msgs.map((m) => el('p', { textContent: m.from + ': ' + m.text }))); msgs.scrollTop = 1e9; }
    }
    const poll = () => api('me', {}, true).then((d) => drawC(d)).catch(() => {});
    poll();
    ctimer = setInterval(() => { if (root.hidden) clearInterval(ctimer); else poll(); }, 4000);
  };
  document.addEventListener('gamechange', () => { last = ''; if (chat === 'clan') chat = ''; if (!$('pg-friends').hidden) window.renderFriends(); if (!$('pg-clan').hidden) window.renderClan(); });
  document.addEventListener('langchange', () => { last = ''; if (!$('pg-friends').hidden) window.renderFriends(); if (!$('pg-clan').hidden) window.renderClan(); });
})();
