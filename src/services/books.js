// Junta as duas fontes de livros:
//
//   Open Library: busca por gênero ordenada pelos mais lidos, títulos e capas das edições em português.
//   Google Books: mais livros brasileiros, capas que faltam na Open Library e sinopses das editoras.
//
// O site chama só este módulo; cada API fica no seu arquivo.

import * as gb from './googleBooks.js';
import * as ol from './openLibrary.js';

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
 * Chaves para reconhecer o mesmo livro nas duas APIs: título (sem subtítulo) + sobrenome do autor.
 * Usa o título em português e o original.
 */
export function bookKeys(book) {
  const surname = normalize((book.authors?.[0] ?? '').trim().split(/\s+/).pop());
  const titles = new Set([book.title, book.originalTitle].filter(Boolean).map((t) => normalize(t.split(/[:(]|\s[-–—]\s/)[0])));
  return [...titles].filter(Boolean).map((t) => `${t}|${surname}`);
}

function normalize(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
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

/** De onde o livro veio, para o link: "Ver na Open Library" / "Ver no Google Books". */
export function sourceLabel(id) {
  return gb.isGoogleBookId(id) ? 'no Google Books' : 'na Open Library';
}

export function bookPageUrl(id) {
  return gb.isGoogleBookId(id) ? gb.googleBookPageUrl(id) : ol.bookPageUrl(id);
}
