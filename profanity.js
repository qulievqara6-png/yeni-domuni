'use strict';
// Söyüş filtri (az / tr / ru / en). Xarici paket yoxdur.
// Yanlış tutulmanı azaltmaq üçün söz-söz yoxlanılır (alt sətirlə yox): "Scunthorpe" kimi sözlər keçir.
// Siyahını dəyişmək üçün aşağıdakı EXACT (tam söz) və PREFIX (söz bu ilə başlayır) massivlərinə bax.

// ı (nöqtəsiz) saxlanılır: türkcədə "sık", "sıkıntı" kimi adi sözlər söyüş sayılmasın
const MAP = { ə: 'e' };
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };

// diakritikləri sil, kiçik hərfə çevir (az), təkrarlanan hərfləri birləşdir: "siiiik" -> "sik"
function norm(s) {
  return String(s).normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('az')
    .replace(/ə/g, MAP['ə']).replace(/(.)\1+/gu, '$1');
}
const leet = (s) => s.replace(/[013457@$]/g, (c) => LEET[c]);

const EXACT_RAW = [
  // az / tr
  'sik', 'pust', 'amk', 'pox', 'gavat', 'qancıq', 'qanciq', 'orospu', 'oruspu',
  // en
  'fuck', 'fck', 'shit', 'cunt', 'dick', 'whore', 'slut', 'bitch', 'faggot', 'asshole',
  // ru
  'сука', 'суки', 'хуй', 'хуя', 'пизда', 'блядь', 'блять', 'пидор', 'пидар', 'мудак', 'гандон', 'ебать', 'ебал', 'чмо',
];
const PREFIX_RAW = [
  // az / tr
  'siktir', 'sixtir', 'siqtir', 'sikeyim', 'sikerim', 'sikecem',
  'amciq', 'amcik', 'amcıq', 'qehbe', 'kahpe', 'kehpe', 'qanciq', 'peyser', 'dalbayop', 'dalbayob', 'dayyus',
  'gotveren', 'gotun', 'gotlu', 'orospu', 'oruspu', 'yarrak', 'yarak', 'pezevenk', 'ibne', 'pickurusu', 'picoglu', 'piclik',
  'kopekoglu', 'poxlu', 'poxun',
  // en
  'fuck', 'motherfuck', 'bitch', 'asshole', 'cunt', 'faggot', 'whore', 'slut', 'shithead', 'shitty', 'dickhead',
  // ru
  'хуй', 'хуя', 'хуе', 'хули', 'пизд', 'бляд', 'блят', 'ебат', 'ебан', 'ебал', 'ебуч', 'ебл', 'пидор', 'пидар', 'мудак', 'мудил',
  'залуп', 'гандон', 'шлюх', 'долбоеб', 'сучк', 'сучар',
];
// təkrarlanan hərfləri birləşdirmədən yoxlanan sözlər ("nigga" -> "niga" olsa, "Nigar" adı da tutulardı)
const NOCOL = new Set(['nigga', 'niggas', 'nigger', 'niggers']);
const EXACT = new Set(EXACT_RAW.map((w) => norm(w)));
const PREFIX = PREFIX_RAW.map((w) => norm(w));

function badToken(tok) {
  if (tok.length < 2) return false;
  // HAMISI BÖYÜK hərflə yazılıbsa ("SIKTIR"), az-lokalda I -> ı olur; ona görə adi kiçiltmə də yoxlanılır
  const vars = [tok];
  if (tok.length >= 4 && tok === tok.toUpperCase() && tok !== tok.toLowerCase()) vars.push(tok.toLowerCase());
  for (const v of vars) {
    const raw = leet(String(v).normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('az'));
    if (NOCOL.has(raw)) return true;
    const n = leet(norm(v));
    if (EXACT.has(n)) return true;
    for (const p of PREFIX) if (n.startsWith(p)) return true;
  }
  return false;
}

const CHUNK = /[\p{L}\p{N}@$]+/gu;

// mətndə söyüş varmı? ("s i k", "s.i.k" kimi hərf-hərf yazılışlar da tutulur)
function has(text) {
  const s = String(text || '');
  for (const m of s.matchAll(CHUNK)) if (badToken(m[0])) return true;
  // ardıcıl tək hərflər (3 və daha çox) birləşdirilib yoxlanılır
  let run = '';
  const flush = () => { const r = run; run = ''; return r.length >= 3 && badToken(r); };
  for (const m of s.matchAll(CHUNK)) {
    if ([...m[0]].length === 1) run += m[0];
    else if (flush()) return true;
  }
  return flush();
}

// söyüş olan sözləri ulduzlarla əvəz edir
function mask(text) {
  return String(text || '').replace(CHUNK, (w) => (badToken(w) ? '*'.repeat([...w].length) : w));
}

// çat / mesaj üçün: maskalanmış mətni qaytarır; maskadan sonra da söyüş qalırsa (hərf-hərf yazılış) null
function clean(text) {
  const m = mask(text);
  return has(m) ? null : m;
}

module.exports = { has, mask, clean };
