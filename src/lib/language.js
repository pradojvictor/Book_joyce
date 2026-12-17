// Detecção simples de idioma (português x inglês) contando palavras muito comuns.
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

/**
 * @param {string} text
 * @returns {'pt' | 'en' | 'unknown'}
 */
export function detectLanguage(text) {
  const words = (text ?? '').toLowerCase().match(/[a-zà-ÿ']+/g) ?? [];
  let pt = 0;
  let en = 0;
  for (const word of words) {
    if (PT.has(word)) pt++;
    else if (EN.has(word)) en++;
  }
  // acentos típicos do português contam a favor
  pt += ((text ?? '').match(/ção|ções|ão|õe|ê|á|é|í|ó|ú|ç/gi) ?? []).length * 0.5;

  if (pt + en < 2) return 'unknown';
  if (pt > en * 1.3) return 'pt';
  if (en > pt * 1.3) return 'en';
  return 'unknown';
}
