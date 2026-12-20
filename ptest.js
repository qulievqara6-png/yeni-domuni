'use strict';
// Mağaza (səs paketləri, çırpma effektləri) və söyüş filtri testləri
const assert = require('assert');
const CAT = require('./catalog');
const pf = require('./profanity');

// ---- katalog ----
assert.strictEqual(CAT.price('sound', 'standart'), 0);
assert.strictEqual(CAT.price('sound', 'retro'), 150);
assert.strictEqual(CAT.price('slam', 'klasik'), 0);
assert.strictEqual(CAT.price('slam', 'ildirim'), 220);
assert.strictEqual(CAT.price('sound', 'yoxdur'), null);
assert.strictEqual(CAT.price('sound', '__proto__'), null);
assert.strictEqual(CAT.price('avatar', '🐉'), 60, 'avatar qiyməti dəyişməməlidir');
assert.strictEqual(CAT.price('tile', 'qizil'), 500);
for (const k of ['sounds', 'slams']) for (const [id, v] of Object.entries(CAT[k])) for (const l of ['az', 'en', 'ru', 'tr']) assert(v.n[l], `${k}.${id} ${l} tərcüməsi yoxdur`);

let w = CAT.norm({});
assert.strictEqual(w.sound, 'standart'); assert.strictEqual(w.slam, 'klasik');
// köhnə pul kisəsi (sound/slam yoxdur) düzgün açılır
w = CAT.norm({ v: 2, money: 50, owned: ['tile:qoz'], skin: 'qoz' });
assert.strictEqual(w.sound, 'standart'); assert.deepStrictEqual(w.owned, ['tile:qoz']);
// korlanmış dəyərlər düzəlir
w = CAT.norm({ v: 2, sound: 'zzz', slam: 5, owned: 'x' });
assert.strictEqual(w.sound, 'standart'); assert.strictEqual(w.slam, 'klasik'); assert(Array.isArray(w.owned));

// pulsuz element: equip
let r = CAT.apply({}, 'equip', 'sound', 'standart'); assert(!r.err); assert.strictEqual(r.w.sound, 'standart');
// ödənişli: pul çatmır
r = CAT.apply({ money: 10 }, 'buy', 'sound', 'taxta'); assert.strictEqual(r.err, 'nomoney'); assert.strictEqual(r.w.sound, 'standart');
// alma → avtomatik seçilir
r = CAT.apply({ money: 100 }, 'buy', 'sound', 'taxta'); assert(!r.err);
assert.strictEqual(r.w.money, 30); assert.strictEqual(r.w.sound, 'taxta'); assert(r.w.owned.includes('sound:taxta'));
// iki dəfə almaq pul çəkmir
r = CAT.apply(r.w, 'buy', 'sound', 'taxta'); assert.strictEqual(r.w.money, 30);
// sahib olmadığını seçmək olmaz
r = CAT.apply({ money: 999 }, 'equip', 'slam', 'alov'); assert.strictEqual(r.w.slam, 'klasik');
// slam al + seç, sonra geri klassikə qayıt
r = CAT.apply({ money: 300 }, 'buy', 'slam', 'alov'); assert.strictEqual(r.w.slam, 'alov'); assert.strictEqual(r.w.money, 140);
r = CAT.apply(r.w, 'equip', 'slam', 'klasik'); assert.strictEqual(r.w.slam, 'klasik');
r = CAT.apply(r.w, 'equip', 'slam', 'alov'); assert.strictEqual(r.w.slam, 'alov');
// sound və slam bir-birinə qarışmır, digər kateqoriyalar toxunulmaz qalır
assert.strictEqual(r.w.skin, 'sumuk'); assert.strictEqual(r.w.table, 'yasil'); assert.strictEqual(r.w.sound, 'standart');
// naməlum element
assert.strictEqual(CAT.apply({}, 'buy', 'slam', 'nope').err, 'noitem');
assert.strictEqual(CAT.apply({}, 'buy', 'sound', 'ildirim').err, 'noitem', 'sound kateqoriyasında slam id-si olmaz');
// eyni id müxtəlif kateqoriyada (taxta / mermer həm masa, həm səs) toqquşmur
r = CAT.apply({ money: 500 }, 'buy', 'table', 'taxta'); assert(r.w.owned.includes('table:taxta')); assert(!CAT.has(r.w, 'sound', 'taxta'));
console.log('OK: katalog (sound / slam)');

// ---- söyüş filtri ----
for (const t of ['siktir git', 'SIKTIR', 's i k', 'f.u.c.k', 'fuuuuck', '5iktir', 'Ты хуй', 'пиздец', 'orospu', 'qəhbə', 'AMCIQ', 'bitch', 'nigga', 'NIGGER', 'sh1t']) assert(pf.has(t), 'tutulmalı idi: ' + t);
for (const t of ['Salam', 'sık sık gelirim', 'sıkıntı yok', 'Scunthorpe', 'classic', 'assist', 'Elnur', 'Əli', 'Hüseyn', 'Nigar', 'Vüqar', 'Fidan', 'Leyla', 'Niger', 'Amina', 'pickup', 'Əla gediş!', 'Bir də oynayaq', 'хлеб', 'Bot Kamran', 'Zaureasy0000', 'Q1']) assert(!pf.has(t), 'yanlış tutuldu: ' + t);
assert.strictEqual(pf.mask('sən siktir get'), 'sən ****** get');
assert.strictEqual(pf.clean('Salam dostlar'), 'Salam dostlar');
assert.strictEqual(pf.clean('s i k t i r'), null, 'hərf-hərf yazılış rədd edilməlidir');
assert.strictEqual(pf.clean('nə siktir'), 'nə ******');
console.log('OK: söyüş filtri');
