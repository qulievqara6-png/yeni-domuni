'use strict';
// Hesablar, dostlar, klanlar, mesajlar, profil şəkli.
const crypto = require('crypto');
const fs = require('fs');
const auth = require('./auth');
const pf = require('./profanity');
const CAT = require('./catalog');
const FILE = process.env.DATA_FILE || __dirname + '/data.json';
const R = process.env.UPSTASH_REDIS_REST_URL, RT = process.env.UPSTASH_REDIS_REST_TOKEN;
let db = { users: {}, names: {}, clans: {}, dm: {}, emails: {}, tday: { d: '', t: {} } }, timer = null;
const GAMES = ['domino', 'uno'];
const gameOf = (g) => (g === 'uno' ? 'uno' : 'domino');
const resets = new Map(), pending = new Map(); // e-poçt təsdiqi gözləyən qeydiyyatlar

const redis = async (cmd) => {
  const r = await fetch(R, { method: 'POST', headers: { Authorization: 'Bearer ' + RT }, body: JSON.stringify(cmd) });
  if (!r.ok) throw new Error('redis');
  return (await r.json()).result;
};
const ready = (async () => {
  if (R) { const s = await redis(['GET', 'domino']); if (s) db = JSON.parse(s); }
  else if (fs.existsSync(FILE)) db = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  db.emails = db.emails || {}; db.tday = db.tday || { d: '', t: {} };
  if (migrateAll()) save();
})();
ready.catch((e) => console.error('Məlumat oxunmadı', e.message));
function save() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    const s = JSON.stringify(db);
    if (R) redis(['SET', 'domino', s]).catch((e) => console.error(e.message));
    else fs.writeFile(FILE, s, () => {});
  }, 1000);
}

const fail = (m) => { const e = new Error(m); e.user = true; throw e; };
const key = (s) => String(s || '').trim().toLocaleLowerCase('az');
const okName = (s) => {
  /^[\p{L}\p{N}_]{3,18}$/u.test(String(s || '').trim()) || fail('Ad 3-18 hərf və ya rəqəm olmalıdır');
  if (pf.has(String(s).replace(/_/g, ' '))) fail('Uyğunsuz söz işlətmək olmaz'); // istifadəçi, klan adı
  return true;
};
const own = (o, k) => Object.hasOwn(o, k) ? o[k] : null;
// klan açarı: oyun + '#' + ad  (Dominoda və UNO-da eyni adlı klanlar toqquşmasın)
const ckey = (game, name) => game + ':' + '#' + key(name);
// Köhnə format: u.clan = '#ad', u.cinv = ['#ad'], db.clans['#ad'] → Domino klanı. Dəyişiklik olubsa true qaytarır.
function migUser(u) {
  let ch = false;
  const cl = u.clans && typeof u.clans === 'object' && !Array.isArray(u.clans) ? u.clans : null;
  if (!cl) ch = true;
  const clans = { domino: (cl && typeof cl.domino === 'string' && cl.domino) || '', uno: (cl && typeof cl.uno === 'string' && cl.uno) || '' };
  if (typeof u.clan === 'string' && u.clan) { if (!clans.domino) clans.domino = u.clan[0] === '#' ? 'domino:' + u.clan : u.clan; }
  if ('clan' in u) { delete u.clan; ch = true; }
  const ci = u.cinv, old = Array.isArray(ci) ? ci : [];
  const nw = ci && typeof ci === 'object' && !Array.isArray(ci) ? ci : {};
  if (Array.isArray(ci) || !ci || typeof nw.domino === 'undefined' || typeof nw.uno === 'undefined') ch = true;
  const cinv = {
    domino: (Array.isArray(nw.domino) ? nw.domino : []).concat(old.map((x) => (String(x)[0] === '#' ? 'domino:' + x : x))).filter((x) => typeof x === 'string'),
    uno: (Array.isArray(nw.uno) ? nw.uno : []).filter((x) => typeof x === 'string'),
  };
  u.clans = clans; u.cinv = cinv;
  return ch;
}
function migrateAll() {
  let ch = false;
  for (const k of Object.keys(db.clans)) {
    const c = db.clans[k];
    if (k[0] === '#') { // köhnə açar
      const nk = 'domino:' + k;
      if (!db.clans[nk]) db.clans[nk] = c; else db.clans[nk].members = [...new Set(db.clans[nk].members.concat(c.members))];
      delete db.clans[k]; ch = true;
    }
  }
  for (const [k, c] of Object.entries(db.clans)) { const g = k.startsWith('uno:') ? 'uno' : 'domino'; if (c.game !== g) { c.game = g; ch = true; } }
  for (const u of Object.values(db.users)) if (migUser(u)) ch = true;
  return ch;
}
const hash = (p, salt) => crypto.scryptSync(String(p), salt, 32).toString('hex');
const tries = new Map();
const okMail = (s) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(String(s || '').trim()) || fail('E-poçt düzgün deyil');
async function sendMail(to, code) {
  const e = process.env;
  if (e.RESEND_API_KEY) {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + e.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: e.MAIL_FROM || 'Domino <onboarding@resend.dev>', to: [to], subject: 'Domino təsdiq kodu: ' + code, text: `Təsdiq kodun: ${code}\nKod 10 dəqiqə keçərlidir.` }), signal: AbortSignal.timeout(8000) });
    if (!r.ok) fail('Kod göndərilmədi, e-poçtu yoxla');
    return null;
  }
  if (e.MAIL_DEV) { console.log('[DEV] kod', to, code); return code; }
  fail('E-poçt xidməti qurulmayıb (RESEND_API_KEY)');
}
const weekNo = () => Math.floor((Date.now() + 3 * 864e5) / 6048e5);
const today = () => new Date().toISOString().slice(0, 10);
const TASKS = [{ id: 'p3', n: '3 oyun oyna', key: 'played', need: 3, rw: 15 }, { id: 'w1', n: '1 oyun qazan', key: 'wins', need: 1, rw: 20 }, { id: 'w3', n: '3 oyun qazan', key: 'wins', need: 3, rw: 50 }];
const ACH = [
  { id: 'w1', n: '🥇 İlk qələbə', f: (s) => s.tw >= 1 }, { id: 'w10', n: '🏅 10 qələbə', f: (s) => s.tw >= 10 }, { id: 'w50', n: '🏆 50 qələbə', f: (s) => s.tw >= 50 },
  { id: 's3', n: '🔥 3 qələbə seriyası', f: (s) => s.best >= 3 }, { id: 's5', n: '⚡ 5 qələbə seriyası', f: (s) => s.best >= 5 }, { id: 's10', n: '👑 10 qələbə seriyası', f: (s) => s.best >= 10 },
  { id: 'p25', n: '🎲 25 oyun', f: (s) => s.tp >= 25 }, { id: 'fish', n: '🐟 Balıq ustası (oyunda 2+ balıq)', f: (s) => !!s.fishA },
];
function record(uid, won, info) {
  const u = own(db.users, uid); if (!u) return;
  const s = u.st = u.st || { wk: 0, wins: 0, played: 0, streak: 0, best: 0 };
  if (s.wk !== weekNo()) { s.wk = weekNo(); s.wins = 0; s.played = 0; }
  s.played++; s.tp = (s.tp || 0) + 1;
  if (won) { s.wins++; s.tw = (s.tw || 0) + 1; s.streak++; s.best = Math.max(s.best, s.streak); } else s.streak = 0;
  if (info && info.fish >= 2) s.fishA = 1;
  const d = u.dy = u.dy && u.dy.d === today() ? u.dy : { d: today(), played: 0, wins: 0, claimed: [] };
  d.played++; if (won) d.wins++;
  migUser(u);
  const c = db.clans[u.clans[gameOf(info && info.game)]];
  if (c) { if (c.wk !== weekNo()) { c.wk = weekNo(); c.wins = 0; c.played = 0; } c.played++; if (won) c.wins++; }
  save();
}
function recordTable(label) {
  const d = new Date().toISOString().slice(0, 10);
  if (db.tday.d !== d) db.tday = { d, t: {} };
  db.tday.t[label] = (db.tday.t[label] || 0) + 1; save();
}

function setName(uid, name) {
  okName(name);
  const k = '#' + key(name);
  if (db.names[k]) fail('Bu ad tutulub');
  db.users[uid] = { name: name.trim(), img: '', friends: [], req: [], clans: { domino: '', uno: '' }, cinv: { domino: [], uno: [] } };
  db.names[k] = uid;
}
const card = (id) => ({ id, name: db.users[id].name, img: db.users[id].img });
const text = (t) => {
  const raw = String(t || '').trim().slice(0, 300) || fail('Mesaj boşdur');
  const c = pf.clean(raw); // söyüş ulduzlanır, yayınma halında rədd edilir
  if (c === null) fail('Uyğunsuz söz işlətmək olmaz');
  return c;
};
const push = (list, m) => { list.push(m); if (list.length > 60) list.shift(); };

async function api(m) {
  await ready;
  if (m.a === 'forgot' || m.a === 'reset') {
      const em = String(m.email || '').trim().toLowerCase();
      if (m.a === 'forgot') {
        const uid = own(db.emails, em), old = resets.get(em);
        if (uid && !(old && Date.now() - old.sent < 60000)) { const code = String(crypto.randomInt(100000, 1000000)), dev = await sendMail(em, code); resets.set(em, { uid, code, sent: Date.now(), n: 0 }); return { sent: true, devCode: dev }; }
        return { sent: true }; // e-poçtun mövcudluğu açıqlanmır
      }
      const r = resets.get(em);
      if (!r || Date.now() - r.sent > 600000) fail('Kodun vaxtı bitib');
      if (++r.n > 5) { resets.delete(em); fail('Çox yanlış cəhd'); }
      if (String(m.code).trim() !== r.code) fail('Kod səhvdir');
      const pass = String(m.pass || '');
      if (pass.length < 6 || pass.length > 100) fail('Şifrə ən azı 6 simvol olmalıdır');
      const u = db.users[r.uid]; u.salt = crypto.randomBytes(16).toString('hex'); u.hash = hash(pass, u.salt);
      resets.delete(em); save();
      return { token: auth.sign(r.uid), name: u.name };
    }
    if (m.a === 'register' || m.a === 'verify' || m.a === 'loginpw') {
    const k = '#' + key(m.name), pass = String(m.pass || '');
    if (m.a === 'register') { // 1-ci addım: kod e-poçta gedir
      okName(m.name); okMail(m.email);
      const em = String(m.email).trim().toLowerCase();
      if (pass.length < 6 || pass.length > 100) fail('Şifrə ən azı 6 simvol olmalıdır');
      if (db.names[k]) fail('Bu ad tutulub');
      if (db.emails[em]) fail('Bu e-poçt artıq istifadə olunur');
      const old = pending.get(em);
      if (old && Date.now() - old.sent < 60000) fail('Kod artıq göndərilib, 1 dəqiqə gözlə');
      const code = String(crypto.randomInt(100000, 1000000)), salt = crypto.randomBytes(16).toString('hex');
      const dev = await sendMail(em, code);
      pending.set(em, { name: String(m.name).trim(), salt, hash: hash(pass, salt), code, sent: Date.now(), n: 0 });
      return { codeSent: true, devCode: dev };
    }
    if (m.a === 'verify') { // 2-ci addım: kodu yoxla, hesab yarat
      const em = String(m.email || '').trim().toLowerCase(), p = pending.get(em);
      if (!p || Date.now() - p.sent > 600000) fail('Kodun vaxtı bitib, yenidən qeydiyyat et');
      if (++p.n > 5) { pending.delete(em); fail('Çox yanlış cəhd, yenidən başla'); }
      if (String(m.code).trim() !== p.code) fail('Kod səhvdir');
      const uid = 'p' + crypto.randomBytes(10).toString('hex');
      setName(uid, p.name);
      Object.assign(db.users[uid], { salt: p.salt, hash: p.hash, email: em });
      db.emails[em] = uid; pending.delete(em); save();
      return { token: auth.sign(uid), name: db.users[uid].name };
    }
    const t = tries.get(k) || { n: 0, at: Date.now() };
    if (Date.now() - t.at > 600000) { t.n = 0; t.at = Date.now(); }
    if (++t.n > 8) fail('Çox cəhd etdin, 10 dəqiqə gözlə');
    tries.set(k, t);
    const uid = own(db.names, k), u = uid && db.users[uid];
    if (!u || !u.hash || hash(pass.slice(0, 100), u.salt) !== u.hash) fail('Ad və ya şifrə səhvdir');
    tries.delete(k);
    return { token: auth.sign(uid), name: u.name };
  }
  const uid = auth.verify(m.token);
  if (!uid) fail('Hesaba yenidən daxil ol');
  let u = own(db.users, uid);
  if (m.a === 'setname' && !u) { setName(uid, m.name); u = db.users[uid]; save(); }
  if (!u) return { needName: true };
  const game = gameOf(m.game);
  if (migUser(u)) save();
  if (['wallet', 'buy', 'equip', 'skin', 'bonus'].includes(m.a)) {
    const kind = m.kind || 'tile';
    const r = CAT.apply(u.wallet, m.a === 'skin' ? 'equip' : m.a, kind, m.item);
    u.wallet = r.w;
    if (r.err) return { error: r.err, wallet: r.w, bonusLeft: CAT.bonusLeft(r.w), code: true };
    save();
    return { wallet: r.w, bonusLeft: CAT.bonusLeft(r.w) };
  }
  if (m.a === 'rename') {
    okName(m.name);
    const k = '#' + key(m.name), old = '#' + key(u.name), other = own(db.names, k);
    if (other && other !== uid) fail('Bu ad tutulub');
    delete db.names[old]; db.names[k] = uid; u.name = String(m.name).trim();
    save();
    return { name: u.name };
  }
  if (m.a === 'changepass') {
    const np = String(m.newpass || '');
    if (np.length < 6 || np.length > 100) fail('Şifrə ən azı 6 simvol olmalıdır');
    if (u.hash && hash(String(m.pass || '').slice(0, 100), u.salt) !== u.hash) fail('Köhnə şifrə səhvdir');
    u.salt = crypto.randomBytes(16).toString('hex'); u.hash = hash(np, u.salt);
    save();
    return { ok: true };
  }
  if (m.a === 'delete') {
    if (u.hash && hash(String(m.pass || '').slice(0, 100), u.salt) !== u.hash) fail('Şifrə səhvdir');
    for (const id of u.friends.concat(u.req)) { const o = own(db.users, id); if (o) { o.friends = o.friends.filter((x) => x !== uid); o.req = o.req.filter((x) => x !== uid); } }
    for (const o of Object.values(db.users)) { o.friends = o.friends.filter((x) => x !== uid); o.req = o.req.filter((x) => x !== uid); }
    for (const g of GAMES) { const ck = u.clans[g], c = ck && db.clans[ck]; if (c) { c.members = c.members.filter((x) => x !== uid); if (!c.members.length) delete db.clans[ck]; } }
    if (u.email) delete db.emails[u.email];
    delete db.names['#' + key(u.name)]; delete db.users[uid];
    save();
    return { deleted: true };
  }
  const chatKey = (other) => [uid, other].sort().join(':');
  if (m.a === 'avatar') {
    if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(m.img) || m.img.length > 30000) fail('Şəkil uyğun deyil');
    u.img = m.img; save();
  } else if (m.a === 'addfriend') {
    const id = own(db.names, '#' + key(m.name));
    if (!id || id === uid) fail('Belə istifadəçi tapılmadı');
    const o = db.users[id];
    if (u.friends.includes(id)) fail('Artıq dostsunuz');
    if (u.req.includes(id)) { u.req = u.req.filter((x) => x !== id); u.friends.push(id); o.friends.push(uid); }
    else if (!o.req.includes(uid)) o.req.push(uid);
    save();
  } else if (m.a === 'clan') {
    okName(m.name);
    if (u.clans[game]) fail('Əvvəlcə klandan çıx');
    const k = ckey(game, m.name);
    (db.clans[k] = db.clans[k] || { name: m.name.trim(), game, members: [], msgs: [] }).members.push(uid);
    u.clans[game] = k; save();
  } else if (m.a === 'claninvite') {
    if (!u.clans[game]) fail('Əvvəlcə klana qoşul');
    const id = own(db.names, '#' + key(m.name));
    if (!id || id === uid) fail('Belə istifadəçi tapılmadı');
    const o = db.users[id];
    migUser(o);
    if (o.clans[game]) fail('Bu oyunçu artıq klandadır');
    if (!o.cinv[game].includes(u.clans[game])) o.cinv[game].push(u.clans[game]);
    save();
  } else if (m.a === 'clanaccept') {
    const k = String(m.clan || ''), c = own(db.clans, k);
    if (!c || c.game !== game || !u.cinv[game].includes(k)) fail('Dəvət tapılmadı');
    if (u.clans[game]) fail('Əvvəlcə klandan çıx');
    if (c.members.length >= 30) fail('Klan doludur');
    c.members.push(uid); u.clans[game] = k; u.cinv[game] = []; save();
  } else if (m.a === 'clandecline') {
    u.cinv[game] = u.cinv[game].filter((x) => x !== m.clan); save();
  } else if (m.a === 'daily' || m.a === 'dailyclaim') {
    const d = u.dy = u.dy && u.dy.d === today() ? u.dy : { d: today(), played: 0, wins: 0, claimed: [] };
    if (m.a === 'dailyclaim') {
      const t = TASKS.find((x) => x.id === m.id);
      if (!t || d[t.key] < t.need || d.claimed.includes(t.id)) fail('Tapşırıq hələ tamamlanmayıb');
      d.claimed.push(t.id); u.wallet = CAT.norm(u.wallet); u.wallet.money += t.rw; save();
    }
    return { tasks: TASKS.map((t) => ({ id: t.id, n: t.n, rw: t.rw, need: t.need, have: Math.min(d[t.key], t.need), done: d[t.key] >= t.need, claimed: d.claimed.includes(t.id) })), reward: m.a === 'dailyclaim' };
  } else if (m.a === 'ach') {
    const s = u.st || {}; if (u.clans.domino || u.clans.uno) s.clanOk = 1;
    return { list: ACH.map((a) => ({ n: a.n, ok: !!a.f({ tw: 0, tp: 0, best: 0, ...s }) })).concat([{ n: '🛡️ Klan üzvü', ok: !!(u.clans.domino || u.clans.uno) }]) };
  } else if (m.a === 'rating') {
    const wk = weekNo(), live = (x) => x.st && x.st.wk === wk;
    const row = (id, x) => ({ name: x.name, img: x.img, wins: x.st.wins, played: x.st.played, streak: x.st.streak, me: id === uid });
    const sort = (a, b) => b.wins - a.wins || a.played - b.played;
    const all = Object.entries(db.users).filter(([, x]) => live(x)).map(([id, x]) => row(id, x)).sort(sort);
    const ids = new Set(u.friends.concat(uid));
    const fr = Object.entries(db.users).filter(([id, x]) => ids.has(id) && live(x)).map(([id, x]) => row(id, x)).sort(sort);
    const today = db.tday.d === new Date().toISOString().slice(0, 10) ? db.tday.t : {};
    const tables = Object.entries(today).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, c]) => ({ n, c }));
    const clans = Object.values(db.clans).filter((c) => c.game === game && c.wk === wk).sort((a, b) => b.wins - a.wins || a.played - b.played).slice(0, 5).map((c) => ({ name: c.name, wins: c.wins, played: c.played, mine: !!u.clans[game] && db.clans[u.clans[game]] === c }));
    return { clans, top: all.slice(0, 10), friends: fr, streak: (u.st && u.st.streak) || 0, best: (u.st && u.st.best) || 0, tables };
  } else if (m.a === 'leaveclan' && u.clans[game]) {
    const ck = u.clans[game], c = db.clans[ck];
    if (c) { c.members = c.members.filter((x) => x !== uid); if (!c.members.length) delete db.clans[ck]; }
    u.clans[game] = ''; save();
  } else if (m.a === 'send') {
    const msg = { from: u.name, text: text(m.text) };
    if (m.to === 'clan') { const c = db.clans[u.clans[game]]; if (!c) fail('Klanın yoxdur'); push(c.msgs, msg); }
    else { if (!u.friends.includes(m.to)) fail('Yalnız dostlara yaza bilərsən'); push(db.dm[chatKey(m.to)] = db.dm[chatKey(m.to)] || [], msg); }
    save();
  }
  const c = db.clans[u.clans[game]];
  return {
    me: card(uid), friends: u.friends.map(card), req: u.req.map(card), game,
    clan: c ? { name: c.name, game, members: c.members.map(card) } : null,
    cinv: u.cinv[game].filter((k) => db.clans[k] && db.clans[k].game === game).map((k) => ({ id: k, name: db.clans[k].name })),
    msgs: m.chat === 'clan' ? (c ? c.msgs : []) : u.friends.includes(m.chat) ? db.dm[chatKey(m.chat)] || [] : [],
  };
}
// Oyun bitəndə server tərəfindən mükafat (yalnız hesabı olan oyunçulara)
async function reward(uid, amount) {
  await ready;
  const u = own(db.users, uid);
  if (!u || !(amount > 0)) return null;
  u.wallet = CAT.norm(u.wallet); u.wallet.money += amount; save();
  return u.wallet.money;
}
const areFriends = (a, b) => { const u = own(db.users, a); return !!u && u.friends.includes(b) && a !== b; };
module.exports = { api, reward, record, recordTable, areFriends, ready };
