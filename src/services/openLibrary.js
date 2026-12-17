// Busca de livros na Open Library (https://openlibrary.org/dev/docs/api/search).
// Grátis, sem chave e com CORS liberado: dá para chamar direto do navegador.

const BASE_URL = 'https://openlibrary.org';
const COVERS_URL = 'https://covers.openlibrary.org';
const ID_PREFIX = 'ol:';

// Só os campos que a gente usa: deixa a resposta bem menor.
// `editions.*` traz a edição que melhor bate com `lang` (ex.: "O Hobbit" em vez de "The Hobbit").
const SEARCH_FIELDS = [
  'key',
  'title',
  'author_name',
  'cover_i',
  'first_publish_year',
  'editions',
  'editions.key',
  'editions.title',
  'editions.language',
  'editions.cover_i',
].join(',');

/**
 * @typedef {Object} Book
 * @property {string} id            ID que salvamos no Firestore, ex.: "ol:OL27482W"
 * @property {string} workKey       Obra na Open Library, ex.: "OL27482W"
 * @property {string|null} editionKey Edição em português, se houver, ex.: "OL43069192M"
 * @property {string} title         Título (da edição em português quando existe)
 * @property {string} originalTitle Título da obra
 * @property {string[]} authors
 * @property {number|null} coverId  Use com coverUrl()
 * @property {number|null} year     Ano da primeira publicação
 */

/**
 * Busca livros por texto, por gênero, ou pelos dois juntos.
 * Sem texto e só com gênero (ex.: subject "fantasy") retorna os mais populares do gênero.
 *
 * @param {Object} options
 * @param {string} [options.query]           Título, autor, ISBN...
 * @param {string} [options.subject]         Gênero da Open Library (veja src/data/genres.js)
 * @param {boolean} [options.portugueseOnly] Só obras com edição em português (padrão: true)
 * @param {'relevance'|'readinglog'|'rating'|'trending'|'new'} [options.sort]
 *        Padrão: 'readinglog' (mais lidos) quando não há texto; relevância quando há texto.
 * @param {number} [options.page]  Começa em 1
 * @param {number} [options.limit] Livros por página (padrão: 20)
 * @param {AbortSignal} [options.signal] Para cancelar a busca anterior enquanto a pessoa digita
 * @returns {Promise<{ total: number, page: number, limit: number, books: Book[] }>}
 */
export async function searchBooks({
  query = '',
  subject = '',
  portugueseOnly = true,
  sort,
  page = 1,
  limit = 20,
  signal,
} = {}) {
  const q = query.trim();
  const s = subject.trim();
  if (!q && !s) {
    throw new Error('Informe um texto ou um gênero para buscar.');
  }

  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (s) params.set('subject', s);
  if (portugueseOnly) params.set('language', 'por');
  params.set('lang', 'pt'); // prefere título e capa da edição em português

  const order = sort ?? (q ? 'relevance' : 'readinglog');
  if (order !== 'relevance') params.set('sort', order);

  params.set('fields', SEARCH_FIELDS);
  params.set('page', String(page));
  params.set('limit', String(limit));

  const data = await getJson(`${BASE_URL}/search.json?${params}`, signal);
  return {
    total: data.numFound ?? 0,
    page,
    limit,
    books: (data.docs ?? []).map(toBook),
  };
}

/**
 * Detalhes extras de um livro (sinopse, assuntos). Use na tela de detalhe;
 * as listas não precisam disso porque guardam título/autor/capa no Firestore.
 *
 * @param {string} id ex.: "ol:OL27482W"
 * @param {{ signal?: AbortSignal }} [options]
 * @returns {Promise<{ id: string, title: string, description: string, subjects: string[], coverIds: number[] }>}
 */
export async function getBookDetails(id, { signal } = {}) {
  const workKey = toWorkKey(id);
  const work = await getJson(`${BASE_URL}/works/${workKey}.json`, signal);
  const description =
    typeof work.description === 'string' ? work.description : work.description?.value ?? '';
  return {
    id: toBookId(workKey),
    title: work.title ?? '',
    description,
    subjects: (work.subjects ?? []).slice(0, 15),
    coverIds: (work.covers ?? []).filter((c) => c > 0),
  };
}

/**
 * URL da capa. Não gasta chamada de API: é só uma imagem.
 * @param {number|null|undefined} coverId
 * @param {'S'|'M'|'L'} [size] S ≈ 45px, M ≈ 180px, L ≈ 500px de largura
 * @returns {string|null} null quando o livro não tem capa
 */
export function coverUrl(coverId, size = 'M') {
  if (!coverId || coverId <= 0) return null;
  return `${COVERS_URL}/b/id/${coverId}-${size}.jpg`;
}

/** Link do livro no site da Open Library. */
export function bookPageUrl(id) {
  return `${BASE_URL}/works/${toWorkKey(id)}`;
}

/** "OL27482W" ou "/works/OL27482W" -> "ol:OL27482W" */
export function toBookId(workKey) {
  return ID_PREFIX + workKey.replace(/^\/works\//, '');
}

/** "ol:OL27482W" -> "OL27482W" */
export function toWorkKey(id) {
  if (!id?.startsWith(ID_PREFIX)) {
    throw new Error(`ID de livro inválido: ${id}`);
  }
  return id.slice(ID_PREFIX.length);
}

// --- internos ---------------------------------------------------------------

function toBook(doc) {
  const workKey = doc.key.replace(/^\/works\//, '');
  const edition = doc.editions?.docs?.[0];
  // Só troca pelo título/capa da edição se ela for mesmo em português;
  // senão a Open Library às vezes devolve uma edição qualquer em inglês.
  const ptEdition = edition?.language?.includes('por') ? edition : null;

  return {
    id: toBookId(workKey),
    workKey,
    editionKey: ptEdition ? ptEdition.key.replace(/^\/books\//, '') : null,
    title: ptEdition?.title?.trim() || doc.title,
    originalTitle: doc.title,
    authors: dedupe(doc.author_name ?? []),
    coverId: ptEdition?.cover_i ?? doc.cover_i ?? null,
    year: doc.first_publish_year ?? null,
  };
}

// A Open Library às vezes repete o autor com grafia diferente ("Junior" / "Júnior").
function dedupe(names) {
  const seen = new Set();
  return names.filter((name) => {
    const key = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function getJson(url, signal) {
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) {
    throw new Error(`Open Library respondeu ${res.status} para ${url}`);
  }
  return res.json();
}
