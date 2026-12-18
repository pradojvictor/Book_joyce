// Detecção simples de idioma (português x inglês x espanhol) contando palavras muito comuns.
// Serve para decidir se uma sinopse precisa de tradução.

const PT = new Set([
  'de', 'que', 'não', 'uma', 'um', 'para', 'com', 'os', 'se', 'na', 'no', 'da', 'do', 'das', 'dos',
  'em', 'é', 'ao', 'mais', 'sua', 'seu', 'ele', 'ela', 'pelo', 'pela', 'são', 'foi', 'como', 'mas',
  'quando', 'também', 'livro', 'história', 'vida', 'nas', 'nos', 'já', 'será', 'muito', 'isso',
]);

const EN = new Set([
  'the', 'and', 'of', 'to', 'is', 'was', 'his', 'her', 'he', 'she', 'that', 'with', 'for', 'it',
  'on', 'by', 'from', 'they', 'this', 'are', 'be', 'has', 'have', 'who', 'which', 'their', 'an',
  'book', 'story', 'life', 'when', 'into', 'will', 'its', 'but', 'not', 'what', 'about',
  'over', 'him', 'had', 'were', 'been', 'after', 'there', 'would', 'only', 'one', 'must', 'can',
  'you', 'your', 'we', 'our', 'my', 'how', 'world', 'new', 'first', 'all', 'out', 'up', 'just',
]);

// Só palavras que não existem (ou quase não aparecem) em português.
const ES = new Set([
  'el', 'los', 'las', 'una', 'del', 'y', 'es', 'pero', 'muy', 'cuando', 'fue', 'hasta', 'su', 'sus',
  'historia', 'niño', 'niña', 'años', 'libro', 'también', 'cuenta', 'nuevo', 'nueva', 'hacia',
]);

/**
 * @param {string} text
 * @returns {'pt' | 'en' | 'es' | 'unknown'}
 */
export function detectLanguage(text) {
  const words = (text ?? '').toLowerCase().match(/[a-zà-ÿ']+/g) ?? [];
  let pt = 0;
  let en = 0;
  let es = 0;
  for (const word of words) {
    if (PT.has(word)) pt++;
    else if (EN.has(word)) en++;
    else if (ES.has(word)) es++;
  }
  // acentos típicos do português contam a favor
  pt += ((text ?? '').match(/ção|ções|ão|õe|ê|á|é|í|ó|ú|ç/gi) ?? []).length * 0.5;

  if (es >= 3 && es > pt && es > en) return 'es';
  if (pt + en < 2) return 'unknown';
  if (pt > en * 1.3) return 'pt';
  if (en > pt * 1.3) return 'en';
  return 'unknown';
}

// Códigos da Open Library (MARC, 3 letras) → ISO de 2 letras, como o Google usa.
const MARC = {
  eng: 'en', por: 'pt', spa: 'es', fre: 'fr', fra: 'fr', ger: 'de', deu: 'de', ita: 'it', jpn: 'ja',
  rus: 'ru', chi: 'zh', zho: 'zh', kor: 'ko', dut: 'nl', nld: 'nl', pol: 'pl', tur: 'tr', swe: 'sv',
  dan: 'da', nor: 'no', fin: 'fi', cze: 'cs', hun: 'hu', rum: 'ro', ron: 'ro', ukr: 'uk', gre: 'el',
  ell: 'el', ara: 'ar', heb: 'he', hin: 'hi', cat: 'ca', lat: 'la', glg: 'gl', ind: 'id', vie: 'vi',
};

const NAMES = {
  pt: 'Português', en: 'Inglês', es: 'Espanhol', fr: 'Francês', de: 'Alemão', it: 'Italiano',
  ja: 'Japonês', ru: 'Russo', zh: 'Chinês', ko: 'Coreano', nl: 'Holandês', pl: 'Polonês', tr: 'Turco',
  sv: 'Sueco', da: 'Dinamarquês', no: 'Norueguês', fi: 'Finlandês', cs: 'Tcheco', hu: 'Húngaro',
  ro: 'Romeno', uk: 'Ucraniano', el: 'Grego', ar: 'Árabe', he: 'Hebraico', hi: 'Híndi', ca: 'Catalão',
  la: 'Latim', gl: 'Galego', id: 'Indonésio', vi: 'Vietnamita',
};

/** "eng", "en", "pt-BR" → "en", "en", "pt". Desconhecido → null. */
export function toLanguageCode(code) {
  if (!code || typeof code !== 'string') return null;
  const c = code.toLowerCase().split(/[-_]/)[0];
  if (c.length === 3) return MARC[c] ?? null;
  return /^[a-z]{2}$/.test(c) ? c : null;
}

/** Nome do idioma em português ("en" → "Inglês"); null se não souber. */
export function languageName(code) {
  return NAMES[toLanguageCode(code)] ?? null;
}
