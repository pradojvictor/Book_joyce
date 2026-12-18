import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cleanDescription,
  coverUrl,
  getBookDetails,
  isBrazilianEdition,
  searchBooks,
  toBookId,
  toWorkKey,
} from '../src/services/openLibrary.js';

// Recorte de respostas reais da Open Library (dez/2026).
const SEARCH_RESPONSE = {
  numFound: 546,
  docs: [
    {
      key: '/works/OL27482W',
      title: 'The Hobbit',
      author_name: ['J.R.R. Tolkien'],
      cover_i: 14627509,
      first_publish_year: 1937,
      editions: {
        docs: [{ key: '/books/OL43069192M', title: 'O Hobbit', language: ['por'], cover_i: 14849956 }],
      },
    },
    {
      key: '/works/OL219602W',
      title: 'The Hobbit',
      author_name: ['Charles Dixon', 'J.R.R. Tolkien'],
      cover_i: 8406766,
      first_publish_year: 1990,
      editions: {
        docs: [{ key: '/books/OL22039557M', title: 'The  Hobbit', language: ['eng'], cover_i: 8406778 }],
      },
    },
    {
      key: '/works/OL24141556W',
      title: 'Torto Arado',
      author_name: ['Itamar Vieira Junior', 'Itamar Vieira Júnior'],
      cover_i: 12369648,
    },
    {
      key: '/works/OL15450W',
      title: 'Phantastes',
      author_name: ['George MacDonald'],
      cover_i: 14358814,
      editions: { docs: [{ key: '/books/OL1M', title: 'Phantastes', language: ['por'] }] },
    },
  ],
};

function mockFetch(body, { ok = true, status = 200 } = {}) {
  const fetch = vi.fn(async () => ({ ok, status, json: async () => body }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function calledUrl(fetch) {
  return new URL(fetch.mock.calls[0][0]);
}

afterEach(() => vi.unstubAllGlobals());

describe('searchBooks', () => {
  it('busca só por gênero: mais lidos, só edições em português', async () => {
    const fetch = mockFetch(SEARCH_RESPONSE);
    await searchBooks({ subject: 'fantasy' });

    const url = calledUrl(fetch);
    expect(url.origin + url.pathname).toBe('https://openlibrary.org/search.json');
    expect(url.searchParams.get('subject')).toBe('fantasy');
    expect(url.searchParams.has('q')).toBe(false);
    expect(url.searchParams.get('language')).toBe('por');
    expect(url.searchParams.get('lang')).toBe('pt');
    expect(url.searchParams.get('sort')).toBe('readinglog');
    expect(url.searchParams.get('page')).toBe('1');
    expect(url.searchParams.get('limit')).toBe('20');
    expect(url.searchParams.get('fields')).toContain('editions.title');
  });

  it('busca por texto usa relevância e pode incluir livros sem edição em português', async () => {
    const fetch = mockFetch(SEARCH_RESPONSE);
    await searchBooks({ query: '  torto arado ', portugueseOnly: false, page: 3, limit: 10 });

    const url = calledUrl(fetch);
    expect(url.searchParams.get('q')).toBe('torto arado');
    expect(url.searchParams.has('sort')).toBe(false);
    expect(url.searchParams.has('language')).toBe(false);
    expect(url.searchParams.get('lang')).toBe('pt');
    expect(url.searchParams.get('page')).toBe('3');
    expect(url.searchParams.get('limit')).toBe('10');
  });

  it('texto + gênero + ordem escolhida', async () => {
    const fetch = mockFetch(SEARCH_RESPONSE);
    await searchBooks({ query: 'dragão', subject: 'fantasy', sort: 'rating' });

    const url = calledUrl(fetch);
    expect(url.searchParams.get('q')).toBe('dragão');
    expect(url.searchParams.get('subject')).toBe('fantasy');
    expect(url.searchParams.get('sort')).toBe('rating');
  });

  it('usa título e capa da edição em português quando existe', async () => {
    mockFetch(SEARCH_RESPONSE);
    const { total, books } = await searchBooks({ subject: 'fantasy' });

    expect(total).toBe(546);
    expect(books[0]).toEqual({
      id: 'ol:OL27482W',
      workKey: 'OL27482W',
      editionKey: 'OL43069192M',
      title: 'O Hobbit',
      originalTitle: 'The Hobbit',
      authors: ['J.R.R. Tolkien'],
      coverId: 14849956,
      year: 1937,
      language: 'pt',
    });
  });

  it('idioma do livro: português se tem edição; senão inglês; senão o primeiro que houver', async () => {
    mockFetch({
      numFound: 3,
      docs: [
        { key: '/works/OL1W', title: 'A', language: ['spa', 'eng'] },
        { key: '/works/OL2W', title: 'B', language: ['jpn', 'fre'] },
        { key: '/works/OL3W', title: 'C' },
      ],
    });
    const { books } = await searchBooks({ query: 'x', portugueseOnly: false });
    expect(books.map((b) => b.language)).toEqual(['en', 'ja', null]);
  });

  it('ignora edição que não é em português', async () => {
    mockFetch(SEARCH_RESPONSE);
    const { books } = await searchBooks({ query: 'hobbit' });

    expect(books[1].title).toBe('The Hobbit');
    expect(books[1].editionKey).toBeNull();
    expect(books[1].coverId).toBe(8406766);
  });

  it('sem edição: usa a obra; tira autor repetido com acento diferente', async () => {
    mockFetch(SEARCH_RESPONSE);
    const { books } = await searchBooks({ query: 'torto arado' });

    expect(books[2].title).toBe('Torto Arado');
    expect(books[2].authors).toEqual(['Itamar Vieira Junior']);
    expect(books[2].year).toBeNull();
  });

  it('edição em português sem capa: usa a capa da obra', async () => {
    mockFetch(SEARCH_RESPONSE);
    const { books } = await searchBooks({ subject: 'fantasy' });

    expect(books[3].coverId).toBe(14358814);
  });

  it('exige texto ou gênero', async () => {
    const fetch = mockFetch(SEARCH_RESPONSE);
    await expect(searchBooks({ query: '   ' })).rejects.toThrow('Informe um texto ou um gênero');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('erro HTTP vira exceção', async () => {
    mockFetch({}, { ok: false, status: 503 });
    await expect(searchBooks({ subject: 'fantasy' })).rejects.toThrow('503');
  });

  it('repassa o AbortSignal para cancelar buscas antigas', async () => {
    const fetch = mockFetch(SEARCH_RESPONSE);
    const controller = new AbortController();
    await searchBooks({ query: 'x', signal: controller.signal });
    expect(fetch.mock.calls[0][1].signal).toBe(controller.signal);
  });
});

// Responde cada URL da Open Library com um objeto diferente (404 se não estiver na lista).
function mockRoutes(routes) {
  const fetch = vi.fn(async (url) => {
    const path = new URL(url).pathname;
    if (!(path in routes)) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => routes[path] };
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const EN_TEXT =
  'The Hobbit is a tale of high adventure, undertaken by a company of dwarves in search of the treasure that was stolen.';
const PT_TEXT = 'Bilbo Bolseiro era um dos mais respeitáveis hobbits de todo o Condado, até que um dia a sua vida mudou.';
const PT_TEXT_2 = 'Uma aventura que começa no Condado e não termina como ele esperava, com dragões e anões.';

const por = [{ key: '/languages/por' }];
const edition = (overrides) => ({ languages: por, ...overrides });

describe('getBookDetails', () => {
  it('assuntos, capas e descrição em objeto { value }', async () => {
    const fetch = mockRoutes({
      '/works/OL27482W.json': {
        title: 'The Hobbit',
        description: { type: '/type/text', value: PT_TEXT },
        subjects: ['Fantasy', 'Dragons'],
        covers: [14627509, -1],
      },
    });
    const details = await getBookDetails('ol:OL27482W');

    expect(new URL(fetch.mock.calls[0][0]).pathname).toBe('/works/OL27482W.json');
    expect(details).toEqual({
      id: 'ol:OL27482W',
      title: 'The Hobbit',
      description: PT_TEXT,
      descriptionLang: 'pt',
      descriptionOrigin: 'work',
      isbns: [],
      subjects: ['Fantasy', 'Dragons'],
      coverIds: [14627509],
    });
  });

  it('1º: sinopse da edição brasileira escolhida na busca', async () => {
    const fetch = mockRoutes({
      '/works/OL27482W.json': { title: 'The Hobbit', description: EN_TEXT },
      '/books/OL43069192M.json': edition({ description: PT_TEXT, isbn_13: ['9788595086081'] }),
    });
    const details = await getBookDetails('ol:OL27482W', { editionKey: 'OL43069192M' });

    expect(details).toMatchObject({ description: PT_TEXT, descriptionLang: 'pt', descriptionOrigin: 'brazil' });
    expect(details.isbns).toEqual(['9788595086081']); // para achar a mesma edição no Google Books
    expect(fetch.mock.calls.some(([u]) => u.includes('/editions.json'))).toBe(false); // nem precisou
  });

  it('2º: sinopse da obra que já está em português', async () => {
    mockRoutes({ '/works/OL24141556W.json': { title: 'Torto Arado', description: PT_TEXT } });
    const details = await getBookDetails('ol:OL24141556W');
    expect(details).toMatchObject({ description: PT_TEXT, descriptionLang: 'pt' });
  });

  it('3º: outra edição brasileira, antes de edição de Portugal', async () => {
    mockRoutes({
      '/works/OL27482W.json': { title: 'The Hobbit', description: EN_TEXT },
      '/books/OL1M.json': edition({ description: PT_TEXT_2, isbn_13: ['9789722365543'] }), // Portugal
      '/works/OL27482W/editions.json': {
        entries: [
          edition({ description: 'Ignorada: edição em português com sinopse em inglês. ' + EN_TEXT, isbn_13: ['9788532511010'] }),
          { languages: [{ key: '/languages/eng' }], description: EN_TEXT },
          edition({ description: { value: PT_TEXT }, isbn_10: ['8595086087'] }), // Brasil
        ],
      },
    });
    const details = await getBookDetails('ol:OL27482W', { editionKey: 'OL1M' });
    expect(details).toMatchObject({ description: PT_TEXT, descriptionLang: 'pt', descriptionOrigin: 'brazil' });
  });

  it('4º: edição em português de Portugal quando não há do Brasil', async () => {
    mockRoutes({
      '/works/OL27482W.json': { title: 'The Hobbit', description: EN_TEXT },
      '/books/OL1M.json': edition({ description: PT_TEXT_2, isbn_13: ['9789722365543'] }),
      '/works/OL27482W/editions.json': { entries: [] },
    });
    const details = await getBookDetails('ol:OL27482W', { editionKey: 'OL1M' });
    expect(details).toMatchObject({ description: PT_TEXT_2, descriptionLang: 'pt', descriptionOrigin: 'pt-other' });
  });

  it('5º: só em inglês → descriptionLang "en" (a tela traduz)', async () => {
    mockRoutes({
      '/works/OL82563W.json': { title: 'Harry Potter', description: EN_TEXT },
      '/works/OL82563W/editions.json': { entries: [edition({ isbn_13: ['9788532530783'] })] },
    });
    const details = await getBookDetails('ol:OL82563W', { editionKey: 'OL404M' }); // edição some (404)
    expect(details).toMatchObject({ description: EN_TEXT, descriptionLang: 'en', descriptionOrigin: 'original' });
  });

  it('sem sinopse nenhuma', async () => {
    mockRoutes({ '/works/OL2W.json': { title: 'B' }, '/works/OL2W/editions.json': { entries: [] } });
    expect(await getBookDetails('ol:OL2W')).toMatchObject({ description: '', descriptionLang: null });
  });

  it('se a lista de edições falhar, segue com a sinopse da obra', async () => {
    mockRoutes({ '/works/OL3W.json': { title: 'C', description: EN_TEXT } });
    expect(await getBookDetails('ol:OL3W')).toMatchObject({ description: EN_TEXT, descriptionLang: 'en' });
  });
});

describe('cleanDescription e edição brasileira', () => {
  it('tira notas de fonte, links e negrito', () => {
    expect(cleanDescription("[Publishing House's site] Primeiro volume da saga.")).toBe('Primeiro volume da saga.');
    expect(cleanDescription('Veja [o site](https://x.com) ([source][1])\n\n[1]: https://x.com')).toBe('Veja o site');
    expect(cleanDescription('***A Game of Thrones*** is the first.\n----------\nContains: x')).toBe(
      'A Game of Thrones is the first.',
    );
  });

  it('reconhece ISBN e país do Brasil', () => {
    expect(isBrazilianEdition({ isbn_13: ['978-85-325-1101-0'] })).toBe(true);
    expect(isBrazilianEdition({ isbn_13: ['9786586733501'] })).toBe(true);
    expect(isBrazilianEdition({ isbn_10: ['8595086087'] })).toBe(true);
    expect(isBrazilianEdition({ publish_country: 'bl ' })).toBe(true);
    expect(isBrazilianEdition({ isbn_13: ['9789722365543'] })).toBe(false);
    expect(isBrazilianEdition({})).toBe(false);
  });
});

describe('IDs e capas', () => {
  it('converte entre ID salvo e chave da obra', () => {
    expect(toBookId('/works/OL27482W')).toBe('ol:OL27482W');
    expect(toBookId('OL27482W')).toBe('ol:OL27482W');
    expect(toWorkKey('ol:OL27482W')).toBe('OL27482W');
    expect(() => toWorkKey('gb:abc')).toThrow('inválido');
  });

  it('monta a URL da capa sem chamar a API', () => {
    expect(coverUrl(14849956)).toBe('https://covers.openlibrary.org/b/id/14849956-M.jpg');
    expect(coverUrl(14849956, 'L')).toBe('https://covers.openlibrary.org/b/id/14849956-L.jpg');
    expect(coverUrl(null)).toBeNull();
    expect(coverUrl(-1)).toBeNull();
  });
});
