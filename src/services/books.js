// Junta as duas fontes de livros:
//
//   Open Library: busca por gênero ordenada pelos mais lidos, títulos e capas das edições em português.
//   Google Books: mais livros brasileiros, capas que faltam na Open Library e sinopses das editoras.
//
// O site chama só este módulo; cada API fica no seu arquivo.

import { bookKeys } from '../lib/bookKeys.js';
import * as gb from './googleBooks.js';
import * as ol from './openLibrary.js';

export { bookKeys };

/**
 * Busca nas duas APIs ao mesmo tempo e junta os resultados, sem repetir livros.
 * - Busca com texto (ordem de relevância): intercala os resultados (1º da OL, 1º do Google, ...).
 * - Busca por gênero/mais lidos: primeiro a Open Library (que sabe o que é popular), depois o Google.
 * - Livro que está nas duas: fica o da Open Library, com a capa do Google se faltar.
 * Se uma das APIs falhar, mostra o que a outra trouxe.
 *
 * @param {Object} options mesmos de searchBooks, mais:
 * @param {{ ol?: boolean, gb?: boolean }} [options.sources] quais APIs consultar (para "carregar mais")
 * @returns {Promise<{ books: object[], total: number, approximate: boolean, more: { ol: boolean, gb: boolean } }>}
 */
export async function searchAll({ query = '', subject = '', sort, portugueseOnly = true, page = 1, limit = 24, sources = {}, signal } = {}) {
  const useOl = sources.ol !== false;
  // Só por gênero o Google traz livros em inglês ou desconhecidos (o subject dele é em inglês);
  // a Open Library já traz os mais lidos daquele gênero. Então o Google entra quando há texto.
  const useGb = sources.gb !== false && Boolean(query.trim()) && gb.isGoogleBooksEnabled();

  const [olResult, gbResult] = await Promise.allSettled([
    useOl ? ol.searchBooks({ query, subject, sort, portugueseOnly, page, limit, signal }) : null,
    useGb ? gb.searchGoogleBooks({ query, subject, portugueseOnly, page, limit: Math.min(limit, 40), signal }) : null,
  ]);

  for (const r of [olResult, gbResult]) {
    if (r.status === 'rejected' && r.reason?.name === 'AbortError') throw r.reason;
  }
  const olData = olResult.status === 'fulfilled' ? olResult.value : null;
  const gbData = gbResult.status === 'fulfilled' ? gbResult.value : null;
  if (gbResult.status === 'rejected') console.warn('Google Books não respondeu:', gbResult.reason);
  if (olResult.status === 'rejected' && !gbData) throw olResult.reason;
  if (gbResult.status === 'rejected' && !olData) throw gbResult.reason;

  const relevance = (sort ?? (query.trim() ? 'relevance' : 'readinglog')) === 'relevance';
  const merged = mergeResults(olData?.books ?? [], gbData?.books ?? [], { interleave: relevance });
  return {
    books: portugueseOnly ? merged : preferReadableLanguages(merged),
    total: (olData?.total ?? 0) + (gbData?.total ?? 0),
    approximate: Boolean(gbData?.total), // o total do Google é estimado
    more: {
      ol: olData ? olData.page * olData.limit < olData.total : false,
      gb: gbData ? gbData.hasMore : false,
    },
  };
}

/**
 * Busca em português; se a busca digitada não achar nada, busca de novo em outros idiomas.
 * @param {Object} options os mesmos de searchAll, com `otherLanguages` no lugar de `portugueseOnly`
 * @returns {Promise<ReturnType<typeof searchAll> & { scope: 'pt'|'all', fallback: boolean }>}
 *   scope: em que idiomas os resultados foram buscados (use no "carregar mais");
 *   fallback: true quando não achou nada em português e buscou em outros idiomas sozinho.
 */
export async function searchWithFallback({ otherLanguages = false, ...options }) {
  if (otherLanguages) return { ...(await searchAll({ ...options, portugueseOnly: false })), scope: 'all', fallback: false };

  const inPortuguese = await searchAll({ ...options, portugueseOnly: true });
  if (inPortuguese.books.length > 0 || !options.query?.trim() || options.page > 1) {
    return { ...inPortuguese, scope: 'pt', fallback: false };
  }
  return { ...(await searchAll({ ...options, portugueseOnly: false })), scope: 'all', fallback: true };
}

/**
 * Em outros idiomas, livros que dá para ler em português ou inglês vêm primeiro
 * (a sinopse em inglês é traduzida). Dentro de cada grupo, mantém a ordem da busca.
 */
export function preferReadableLanguages(books) {
  const rank = (b) => (b.language === 'pt' || b.language === 'en' ? 0 : b.language ? 1 : 0);
  return books.map((b, i) => [rank(b), i, b]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map(([, , b]) => b);
}

/**
 * Junta os resultados das duas APIs (exportado para teste).
 * @param {object[]} olBooks
 * @param {object[]} gbBooks
 * @param {{ interleave: boolean }} options
 */
export function mergeResults(olBooks, gbBooks, { interleave }) {
  const olByKey = new Map();
  for (const book of olBooks) for (const key of bookKeys(book)) if (!olByKey.has(key)) olByKey.set(key, book);

  const extras = new Map(); // id do livro da OL -> dados do Google que completam
  const gbOnly = [];
  const gbSeen = new Set();
  for (const g of gbBooks) {
    const keys = bookKeys(g);
    const match = keys.map((k) => olByKey.get(k)).find(Boolean);
    if (match) {
      if (!extras.has(match.id)) {
        extras.set(match.id, {
          gbVolumeId: g.volumeId,
          isbns: g.isbns,
          ...(!match.coverId && !match.coverUrl && g.coverUrl ? { coverUrl: g.coverUrl } : {}),
        });
      }
      continue;
    }
    if (keys.some((k) => gbSeen.has(k))) continue; // outra edição do mesmo livro
    keys.forEach((k) => gbSeen.add(k));
    gbOnly.push(g);
  }

  const olOut = olBooks.map((b) => (extras.has(b.id) ? { ...b, ...extras.get(b.id) } : b));
  if (!interleave) return [...olOut, ...gbOnly];

  const out = [];
  for (let i = 0; i < Math.max(olOut.length, gbOnly.length); i++) {
    if (olOut[i]) out.push(olOut[i]);
    if (gbOnly[i]) out.push(gbOnly[i]);
  }
  return out;
}

/**
 * Detalhes do livro para a ficha. Sinopse em português, nesta ordem:
 *   1. Open Library: edição brasileira, sinopse da obra em português, outra edição brasileira
 *   2. Google Books: edição brasileira (pelo ISBN ou por título + autor)
 *   3. Open Library: edição em português de outro país
 *   4. sinopse em inglês (descriptionLang 'en': a tela traduz)
 * Livro que só existe no Google Books usa a sinopse de lá.
 */
export async function getDetails(book, { signal } = {}) {
  if (isManualId(book.id)) {
    return { title: book.title, description: '', descriptionLang: null, subjects: [], source: 'manual', pageUrl: null };
  }
  if (gb.isGoogleBookId(book.id)) {
    const details = await gb.getGoogleBookDetails(book.id, { signal });
    return { ...details, source: 'gb', pageUrl: gb.googleBookPageUrl(book.id) };
  }

  const details = await ol.getBookDetails(book.id, { editionKey: book.editionKey, signal });
  const result = { ...details, source: 'ol', pageUrl: ol.bookPageUrl(book.id) };
  const goodPortuguese = details.descriptionLang === 'pt' && details.descriptionOrigin !== 'pt-other';
  if (goodPortuguese || !gb.isGoogleBooksEnabled()) return result;

  try {
    const text = await gb.findPortugueseDescription({
      isbns: [...(details.isbns ?? []), ...(book.isbns ?? [])],
      title: book.title,
      authors: book.authors,
      signal,
    });
    if (text) return { ...result, description: text, descriptionLang: 'pt', descriptionOrigin: 'google' };
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    console.warn('Google Books não respondeu:', error);
  }
  return result;
}

/** Endereço da imagem da capa (Open Library ou Google), ou null. */
export function coverSrc(book, size = 'M') {
  if (book.coverId) return ol.coverUrl(book.coverId, size);
  if (book.coverUrl) return gb.googleCoverSrc(book.coverUrl, size);
  return null;
}

/** De onde o livro veio, para o link: "Ver na Open Library" / "Ver no Google Books". null: adicionado à mão. */
export function sourceLabel(id) {
  if (isManualId(id)) return null;
  return gb.isGoogleBookId(id) ? 'no Google Books' : 'na Open Library';
}

export function bookPageUrl(id) {
  if (isManualId(id)) return null;
  return gb.isGoogleBookId(id) ? gb.googleBookPageUrl(id) : ol.bookPageUrl(id);
}

/** Livro adicionado à mão (não existe em nenhuma das duas fontes). */
export function isManualId(id) {
  return typeof id === 'string' && id.startsWith('mn:');
}

/**
 * ISBN-13 de um texto ("978-85-359-1484-9", ISBN-10 ou o número lido no código de barras),
 * ou null se não for um ISBN válido (confere o dígito verificador).
 */
export function normalizeIsbn(text) {
  const raw = String(text ?? '').toUpperCase().replace(/[^0-9X]/g, '');
  if (/^97[89]\d{10}$/.test(raw)) return isbn13CheckDigit(raw.slice(0, 12)) === raw[12] ? raw : null;
  if (/^\d{9}[\dX]$/.test(raw)) {
    const sum = [...raw].reduce((acc, ch, i) => acc + (ch === 'X' ? 10 : Number(ch)) * (10 - i), 0);
    if (sum % 11 !== 0) return null;
    const body = `978${raw.slice(0, 9)}`;
    return body + isbn13CheckDigit(body);
  }
  return null;
}

function isbn13CheckDigit(first12) {
  const sum = [...first12].reduce((acc, ch, i) => acc + Number(ch) * (i % 2 ? 3 : 1), 0);
  return String((10 - (sum % 10)) % 10);
}

/**
 * O livro de um ISBN (ex.: lido pela câmera). Procura nas duas fontes ao mesmo tempo;
 * prefere a Open Library (com a capa do Google se faltar). null se nenhuma conhece.
 */
export async function findByIsbn(isbn, { signal } = {}) {
  const query = `isbn:${isbn}`;
  const [olResult, gbResult] = await Promise.allSettled([
    ol.searchBooks({ query, portugueseOnly: false, limit: 1, signal }),
    gb.isGoogleBooksEnabled() ? gb.searchGoogleBooks({ query, portugueseOnly: false, limit: 1, signal }) : null,
  ]);
  for (const r of [olResult, gbResult]) {
    if (r.status === 'rejected' && r.reason?.name === 'AbortError') throw r.reason;
  }
  const olBook = olResult.status === 'fulfilled' ? olResult.value?.books[0] : null;
  const gbBook = gbResult.status === 'fulfilled' ? gbResult.value?.books[0] : null;
  if (olBook) {
    return !olBook.coverId && !olBook.coverUrl && gbBook?.coverUrl ? { ...olBook, coverUrl: gbBook.coverUrl } : olBook;
  }
  if (gbBook) return gbBook;
  if (olResult.status === 'rejected' && gbResult.status !== 'fulfilled') throw olResult.reason;
  return null;
}

/** Onde comprar: busca do livro (título + autor) nas lojas. Só links, sem custo. */
export function buyLinks(book) {
  const q = encodeURIComponent([book.title, book.authors?.[0]].filter(Boolean).join(' '));
  return [
    { id: 'amazon', label: 'Amazon', url: `https://www.amazon.com.br/s?k=${q}&i=stripbooks` },
    { id: 'estante', label: 'Estante Virtual', url: `https://www.estantevirtual.com.br/busca?q=${q}` },
  ];
}
