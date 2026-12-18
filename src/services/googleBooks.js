// Google Books (https://developers.google.com/books/docs/v1/using): complementa a Open Library
// com mais livros brasileiros e sinopses das editoras.
// Grátis, mas precisa de uma chave (VITE_GOOGLE_BOOKS_API_KEY). Sem chave, o site usa só a Open Library.
// Limite padrão: 1.000 consultas por dia no projeto.

import { detectLanguage, toLanguageCode } from '../lib/language.js';

const API_URL = 'https://www.googleapis.com/books/v1/volumes';
const ID_PREFIX = 'gb:';

const SEARCH_FIELDS =
  'totalItems,items(id,volumeInfo(title,subtitle,authors,publishedDate,industryIdentifiers,imageLinks/thumbnail,language))';
const LOOKUP_FIELDS =
  'items(id,volumeInfo(title,subtitle,authors,publisher,description,language,industryIdentifiers))';
const VOLUME_FIELDS =
  'id,volumeInfo(title,subtitle,authors,publisher,publishedDate,description,industryIdentifiers,pageCount,categories,imageLinks/thumbnail,language,infoLink)';

export function googleBooksKey() {
  return import.meta.env?.VITE_GOOGLE_BOOKS_API_KEY?.trim() || '';
}

export function isGoogleBooksEnabled() {
  return Boolean(googleBooksKey());
}

export function isGoogleBookId(id) {
  return typeof id === 'string' && id.startsWith(ID_PREFIX);
}

/** "gb:zyTCAlFPjgYC" -> "zyTCAlFPjgYC" */
export function toVolumeId(id) {
  if (!isGoogleBookId(id)) throw new Error(`ID de livro inválido: ${id}`);
  return id.slice(ID_PREFIX.length);
}

/** Link do livro no site do Google Books. */
export function googleBookPageUrl(id) {
  return `https://books.google.com/books?id=${encodeURIComponent(toVolumeId(id))}`;
}

/**
 * Busca por texto e/ou gênero.
 * @param {Object} options
 * @param {string} [options.query]
 * @param {string} [options.subject] gênero em inglês (o mesmo da Open Library)
 * @param {boolean} [options.portugueseOnly] só livros em português (padrão: true)
 * @param {number} [options.page] começa em 1
 * @param {number} [options.limit] até 40
 * @param {AbortSignal} [options.signal]
 */
export async function searchGoogleBooks({ query = '', subject = '', portugueseOnly = true, page = 1, limit = 20, signal } = {}) {
  const q = buildQuery(query, subject);
  if (!q) throw new Error('Informe um texto ou um gênero para buscar.');
  const size = Math.min(40, limit);

  const params = new URLSearchParams({ q, printType: 'books', maxResults: String(size) });
  params.set('startIndex', String((page - 1) * size));
  if (portugueseOnly) params.set('langRestrict', 'pt');
  params.set('fields', SEARCH_FIELDS);

  const data = await getJson(params, signal);
  const items = data.items ?? [];
  // o langRestrict do Google não é rigoroso: tira o que veio marcado com outro idioma
  const wanted = portugueseOnly ? items.filter((i) => !i.volumeInfo?.language || /^pt/i.test(i.volumeInfo.language)) : items;
  return {
    total: data.totalItems ?? 0,
    page,
    limit: size,
    // a última página costuma vir incompleta; o totalItems do Google é só uma estimativa
    hasMore: items.length >= size && page * size < (data.totalItems ?? 0),
    books: wanted.map(toBook),
  };
}

/**
 * Detalhes de um livro do Google Books (sinopse, categorias).
 * @param {string} id ex.: "gb:zyTCAlFPjgYC"
 */
export async function getGoogleBookDetails(id, { signal } = {}) {
  const volumeId = toVolumeId(id);
  const url = `${API_URL}/${encodeURIComponent(volumeId)}?${new URLSearchParams({ fields: VOLUME_FIELDS, key: googleBooksKey() })}`;
  const item = await fetchJson(url, signal);
  const v = item.volumeInfo ?? {};
  const description = htmlToText(v.description);
  return {
    id,
    title: v.title ?? '',
    description,
    descriptionLang: description ? languageOf(description, v.language) : null,
    subjects: categoriesOf(v.categories),
    coverIds: [],
    publisher: v.publisher ?? null,
    pageCount: v.pageCount ?? null,
  };
}

/**
 * Procura no Google Books uma sinopse em português de um livro da Open Library:
 * primeiro pelo ISBN da edição brasileira, depois por título + autor.
 * Entre os resultados, escolhe a melhor sinopse de verdade: descarta trechos do
 * próprio livro, adaptações (quadrinhos) e texto de outro idioma; tira o anúncio
 * da edição do começo ("capa dura…"); e prefere o português do Brasil ao de Portugal.
 * @returns {Promise<string>} '' quando não encontra
 */
export async function findPortugueseDescription({ isbns = [], title = '', authors = [], signal } = {}) {
  const isbn = isbns.map(cleanIsbn).find((i) => i.length === 13 || i.length === 10);
  const surname = (authors[0] ?? '').trim().split(/\s+/).pop();
  const shortTitle = title.split(/[:(]/)[0].trim();
  const queries = [];
  if (isbn) queries.push({ q: `isbn:${isbn}`, max: '5' });
  if (shortTitle) queries.push({ q: `intitle:"${shortTitle}"${surname ? ` inauthor:"${surname}"` : ''}`, max: '10' });

  for (const { q, max } of queries) {
    const params = new URLSearchParams({ q, printType: 'books', maxResults: max, langRestrict: 'pt', fields: LOOKUP_FIELDS });
    const data = await getJson(params, signal);
    const best = pickSynopsis(data.items ?? [], { title: shortTitle, surname, isbn });
    if (best) return best;
  }
  return '';
}

/** Escolhe, entre volumes do Google, a melhor sinopse em português do livro. */
export function pickSynopsis(items, { title = '', surname = '', isbn = null } = {}) {
  let best = null;
  for (const item of items) {
    const v = item.volumeInfo ?? {};
    if (v.language && !/^pt/i.test(v.language)) continue;
    if (!sameBook(v, title, surname, isbn)) continue;
    const raw = htmlToText(v.description);
    if (looksLikeBookText(raw) || isAdaptation(`${v.title ?? ''} ${v.subtitle ?? ''} ${raw}`)) continue;

    const text = withoutEditionBlurb(raw);
    if (text.length < 80 || languageOf(text, v.language) !== 'pt') continue;

    let score = 0;
    if (isbn && isbnsOf(v).includes(isbn)) score += 4; // a mesma edição da Open Library
    if (normalize(v.title) === normalize(title)) score += 3;
    if (v.publisher) score += 1;
    if (text.length >= 200 && text.length <= 2000) score += 1;
    if (text.length > 3000) score -= 1;
    if (text !== raw) score -= 1; // tinha anúncio da edição no começo
    if (PT_PT.test(text)) score -= 3; // português de Portugal: só se não houver do Brasil
    if (!best || score > best.score) best = { score, text };
  }
  return best?.text ?? '';
}

// Palavras que quase só aparecem no português de Portugal.
// (\b não funciona com letras acentuadas, por isso as bordas são feitas à mão)
const PT_PT = /(?<!\p{L})(miúdos?|miúdas?|raparigas?|facto|autocarro|comboio|telemóvel|equipa|ecrã|pequeno-almoço|casa de banho|muggles)(?!\p{L})/iu;

// Adaptações (quadrinhos, mangá) têm outra sinopse.
function isAdaptation(text) {
  return /(?<!\p{L})(quadrinhos|graphic novel|mang[áa]|hq|banda desenhada|adaptad[oa] para)(?!\p{L})/iu.test(text);
}

// Às vezes a "descrição" é o começo do próprio livro: dedicatória em maiúsculas, capítulo 1…
function looksLikeBookText(text) {
  if (/lorem ipsum/i.test(text)) return true;
  // dedicatória em maiúsculas seguida do capítulo ("A LÉON WERTH QUANDO ELE ERA PEQUENINO I Certa vez…")
  if (/^\s*(?:[A-ZÀ-ÝÇ'’-]+\s+){4,}(?:[IVX]+\s|CAP[ÍI]TULO)/.test(text)) return true;
  if (/^\s*(?:[A-ZÀ-ÝÇ'’-]+\s+){8}/.test(text)) return true;
  return /^\s*(?:cap[íi]tulo\s+(?:1|um|i)(?!\p{L})|pr[óo]logo(?!\p{L}))/iu.test(text);
}

// Tira do começo as frases que só falam da edição (capa dura, fitilho, nova tradução…).
const EDITION_SENTENCE =
  /(capa dura|edi[çc][ãa]o|edi[çc][õo]es|fitilho|box\b|brinde|pintura trilateral|conte[úu]do (?:editorial )?extra|nova tradu[çc][ãa]o|ilustra[çc][õo]es originais)/i;

function withoutEditionBlurb(text) {
  // separa frases sem quebrar abreviações como "J.K." ou "Dr."
  const sentences = text.split(/(?<=[a-zà-ÿ0-9)"”»]{2}[.!?])\s+(?=[A-ZÀ-Ý"“«—–-])/);
  let start = 0;
  while (start < sentences.length - 1 && EDITION_SENTENCE.test(sentences[start])) start++;
  if (!start) return text;
  // corta no texto original, para manter os parágrafos
  let pos = 0;
  for (let i = 0; i < start; i++) pos = text.indexOf(sentences[i], pos) + sentences[i].length;
  return text.slice(pos).trim();
}

/** Sinopses do Google vêm em HTML (<p>, <br>, <b>): vira texto com parágrafos. */
export function htmlToText(html) {
  return decodeEntities(
    String(html ?? '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h\d)>/gi, '\n\n')
      .replace(/<li[^>]*>/gi, '• ')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Capa em tamanho maior (o Google redimensiona pelo parâmetro fife). */
export function googleCoverSrc(url, size = 'M') {
  if (!url) return null;
  const width = { S: 120, M: 400, L: 800 }[size] ?? 400;
  return `${url}&fife=w${width}`;
}

// --- internos ---------------------------------------------------------------

function buildQuery(query, subject) {
  const parts = [];
  const text = query.trim();
  if (text) parts.push(/^[\d\-\sXx]{10,17}$/.test(text) && cleanIsbn(text).length >= 10 ? `isbn:${cleanIsbn(text)}` : text);
  const s = subject.trim();
  if (s) parts.push(/\s/.test(s) ? `subject:"${s}"` : `subject:${s}`);
  return parts.join(' ');
}

function toBook(item) {
  const v = item.volumeInfo ?? {};
  return {
    id: ID_PREFIX + item.id,
    source: 'gb',
    volumeId: item.id,
    editionKey: null,
    title: v.title?.trim() || 'Sem título',
    originalTitle: null,
    authors: dedupe(v.authors ?? []),
    coverId: null,
    coverUrl: coverUrlOf(v.imageLinks?.thumbnail, item.id),
    year: Number.parseInt(v.publishedDate, 10) || null,
    isbns: isbnsOf(v),
    language: toLanguageCode(v.language),
  };
}

// O Google manda http:// e com "edge=curl" (efeito de página dobrada): troca por https e tira o efeito.
function coverUrlOf(thumbnail, volumeId) {
  if (!thumbnail) return null;
  try {
    const url = new URL(thumbnail);
    if (url.hostname !== 'books.google.com' || !url.pathname.startsWith('/books/')) throw new Error('outro host');
    url.protocol = 'https:';
    url.searchParams.delete('edge');
    const out = url.toString();
    if (out.length <= 300) return out;
  } catch {
    // monta a partir do ID
  }
  return `https://books.google.com/books/content?id=${encodeURIComponent(volumeId)}&printsec=frontcover&img=1&zoom=1&source=gbs_api`;
}

function isbnsOf(v) {
  return (v.industryIdentifiers ?? []).filter((i) => /^ISBN_1[03]$/.test(i.type)).map((i) => cleanIsbn(i.identifier));
}

function cleanIsbn(text) {
  return String(text).replace(/[^0-9X]/gi, '').toUpperCase();
}

function categoriesOf(categories = []) {
  const out = new Set();
  for (const c of categories) for (const part of c.split('/')) {
    const t = part.trim();
    if (t && t.toLowerCase() !== 'general' && t.toLowerCase() !== 'geral') out.add(t);
  }
  return [...out].slice(0, 15);
}

function languageOf(text, declared) {
  const detected = detectLanguage(text);
  if (detected !== 'unknown') return detected;
  return toLanguageCode(declared) ?? 'unknown';
}

function normalize(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Confere se o resultado é o mesmo livro (a busca por título traz parecidos).
function sameBook(v = {}, title, surname, isbn) {
  if (isbn && isbnsOf(v).includes(isbn)) return true;
  const a = normalize(v.title);
  const b = normalize(title);
  const titleOk = a && b && (a === b || a.startsWith(b) || b.startsWith(a));
  const authorOk = !surname || (v.authors ?? []).some((name) => normalize(name).includes(normalize(surname)));
  return Boolean(titleOk && authorOk);
}

function dedupe(names) {
  const seen = new Set();
  return names.filter((name) => {
    const key = normalize(name);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', laquo: '«', raquo: '»', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’' };

function decodeEntities(text) {
  return text
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m);
}

export class GoogleBooksError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'GoogleBooksError';
    this.status = status;
    this.quota = status === 429 || /quota|rate limit/i.test(message);
  }
}

function getJson(params, signal) {
  params.set('key', googleBooksKey());
  return fetchJson(`${API_URL}?${params}`, signal);
}

async function fetchJson(url, signal) {
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) {
    let message = `Google Books respondeu ${res.status}`;
    try {
      message = (await res.json())?.error?.message || message;
    } catch {
      // sem corpo
    }
    throw new GoogleBooksError(res.status, message);
  }
  return res.json();
}
