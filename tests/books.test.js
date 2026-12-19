import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bookKeys,
  bookPageUrl,
  buyLinks,
  coverSrc,
  findByIsbn,
  getDetails,
  isManualId,
  normalizeIsbn,
  mergeResults,
  preferReadableLanguages,
  searchAll,
  searchWithFallback,
  sourceLabel,
} from '../src/services/books.js';

const ol = (id, title, author, extra = {}) => ({ id: `ol:${id}`, title, originalTitle: title, authors: [author], coverId: 1, editionKey: null, ...extra });
const gb = (id, title, author, extra = {}) => ({
  id: `gb:${id}`,
  source: 'gb',
  volumeId: id,
  title,
  authors: [author],
  coverId: null,
  coverUrl: `https://books.google.com/books/content?id=${id}`,
  isbns: [],
  ...extra,
});

describe('mergeResults', () => {
  const hp = ol('OL82563W', 'Harry Potter e a Pedra Filosofal', 'J. K. Rowling', {
    originalTitle: "Harry Potter and the Philosopher's Stone",
  });
  const hobbit = ol('OL27482W', 'O Hobbit', 'J.R.R. Tolkien', { coverId: null });
  const dune = ol('OL893415W', 'Duna', 'Frank Herbert');

  it('livro repetido fica o da Open Library, completado com capa e ID do Google', () => {
    const books = mergeResults(
      [hp, hobbit],
      [
        gb('hpPT', 'Harry Potter e a pedra filosofal', 'J.K. Rowling'),
        gb('hob1', 'O hobbit: ou lá e de volta outra vez', 'J. R. R. Tolkien', { isbns: ['9788595084742'] }),
        gb('torto', 'Torto arado', 'Itamar Vieira Junior'),
      ],
      { interleave: false },
    );

    expect(books.map((b) => b.id)).toEqual(['ol:OL82563W', 'ol:OL27482W', 'gb:torto']);
    expect(books[0]).toMatchObject({ coverId: 1, gbVolumeId: 'hpPT' });
    expect(books[0].coverUrl).toBeUndefined(); // já tinha capa da Open Library
    expect(books[1]).toMatchObject({ coverUrl: 'https://books.google.com/books/content?id=hob1', isbns: ['9788595084742'] });
    expect(hobbit.coverUrl).toBeUndefined(); // não altera o original
  });

  it('busca por texto intercala; por gênero, Open Library primeiro', () => {
    const olBooks = [hp, dune];
    const gbBooks = [gb('a', 'Torto arado', 'Itamar Vieira Junior'), gb('b', 'Quarto de despejo', 'Carolina Maria de Jesus')];
    expect(mergeResults(olBooks, gbBooks, { interleave: true }).map((b) => b.id)).toEqual([
      'ol:OL82563W',
      'gb:a',
      'ol:OL893415W',
      'gb:b',
    ]);
    expect(mergeResults(olBooks, gbBooks, { interleave: false }).map((b) => b.id)).toEqual([
      'ol:OL82563W',
      'ol:OL893415W',
      'gb:a',
      'gb:b',
    ]);
  });

  it('várias edições do mesmo livro no Google viram uma só', () => {
    const books = mergeResults([], [gb('e1', 'Torto Arado', 'Itamar Vieira Junior'), gb('e2', 'Torto arado (Edição especial)', 'Itamar Vieira Júnior')], {
      interleave: true,
    });
    expect(books.map((b) => b.id)).toEqual(['gb:e1']);
  });

  it('chaves por título (sem subtítulo) e sobrenome', () => {
    expect(bookKeys(hp)).toEqual(['harry potter e a pedra filosofal|rowling', 'harry potter and the philosopher s stone|rowling']);
    expect(bookKeys({ title: 'Duna: edição de luxo', authors: [] })).toEqual(['duna|']);
  });
});

// --- com as APIs de mentira -------------------------------------------------

function mockApis(routes) {
  const fetch = vi.fn(async (input) => {
    const url = new URL(input);
    const route = routes.find(([match]) => match(url));
    if (!route) return { ok: false, status: 404, json: async () => ({}) };
    const body = typeof route[1] === 'function' ? route[1](url) : route[1];
    if (body?.status) return { ok: false, status: body.status, json: async () => ({ error: { message: 'erro' } }) };
    return { ok: true, status: 200, json: async () => body };
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
const isOl = (path) => (u) => u.hostname === 'openlibrary.org' && u.pathname === path;
const isGb = (u) => u.hostname === 'www.googleapis.com';

const PT = 'Bilbo Bolseiro era um dos mais respeitáveis hobbits de todo o Condado, até que um dia o mago Gandalf bateu à sua porta.';
const EN = 'Bilbo Baggins is a hobbit who enjoys a comfortable life, rarely travelling any further than the pantry of his hobbit-hole.';

beforeEach(() => vi.stubEnv('VITE_GOOGLE_BOOKS_API_KEY', 'chave-teste'));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('searchAll', () => {
  const olDoc = { key: '/works/OL27482W', title: 'The Hobbit', author_name: ['J.R.R. Tolkien'], cover_i: 5 };
  const gbItem = { id: 'torto123abc', volumeInfo: { title: 'Torto arado', authors: ['Itamar Vieira Junior'] } };

  it('junta as duas APIs e soma os totais (o do Google é estimado)', async () => {
    mockApis([
      [isOl('/search.json'), { numFound: 30, docs: [olDoc] }],
      [isGb, { totalItems: 70, items: [gbItem] }],
    ]);
    const r = await searchAll({ query: 'tolkien', limit: 24 });
    expect(r.books.map((b) => b.id)).toEqual(['ol:OL27482W', 'gb:torto123abc']);
    expect(r).toMatchObject({ total: 100, approximate: true, more: { ol: true, gb: false } });
  });

  it('se o Google falhar, mostra só a Open Library (e vice-versa)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockApis([
      [isOl('/search.json'), { numFound: 1, docs: [olDoc] }],
      [isGb, { status: 429 }],
    ]);
    expect((await searchAll({ query: 'x' })).books.map((b) => b.id)).toEqual(['ol:OL27482W']);

    mockApis([
      [isOl('/search.json'), { status: 500 }],
      [isGb, { totalItems: 1, items: [gbItem] }],
    ]);
    expect((await searchAll({ query: 'x' })).books.map((b) => b.id)).toEqual(['gb:torto123abc']);

    mockApis([[isOl('/search.json'), { status: 500 }], [isGb, { status: 500 }]]);
    await expect(searchAll({ query: 'x' })).rejects.toThrow();
    warn.mockRestore();
  });

  it('sem chave do Google, nem chama o Google', async () => {
    vi.stubEnv('VITE_GOOGLE_BOOKS_API_KEY', '');
    const fetch = mockApis([[isOl('/search.json'), { numFound: 1, docs: [olDoc] }]]);
    const r = await searchAll({ subject: 'fantasy' });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ total: 1, approximate: false });
  });

  it('só por gênero: fica com a Open Library (o Google traz livros em inglês)', async () => {
    const fetch = mockApis([[isOl('/search.json'), { numFound: 1, docs: [olDoc] }]]);
    const r = await searchAll({ subject: 'fantasy' });
    expect(fetch.mock.calls.some(([u]) => u.includes('googleapis'))).toBe(false);
    expect(r.more.gb).toBe(false);
  });

  it('carregar mais: só pede a quem ainda tem', async () => {
    const fetch = mockApis([[isGb, { totalItems: 0 }]]);
    await searchAll({ query: 'x', page: 2, sources: { ol: false, gb: true } });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(new URL(fetch.mock.calls[0][0]).hostname).toBe('www.googleapis.com');
  });
});

describe('outros idiomas', () => {
  const willOfMany = { key: '/works/OL31088394W', title: 'The Will of the Many', author_name: ['James Islington'], language: ['eng'] };
  const spanish = { id: 'es1abc', volumeInfo: { title: 'La voluntad de muchos', authors: ['James Islington'], language: 'es' } };
  const english = { id: 'en1abc', volumeInfo: { title: 'The Will of the Many', authors: ['James Islington'], language: 'en' } };

  it('busca digitada sem nada em português: busca de novo em outros idiomas, inglês primeiro', async () => {
    const fetch = mockApis([
      [isOl('/search.json'), (u) => (u.searchParams.get('language') === 'por' ? { numFound: 0, docs: [] } : { numFound: 1, docs: [willOfMany] })],
      [isGb, (u) => (u.searchParams.get('langRestrict') === 'pt' ? { totalItems: 0 } : { totalItems: 2, items: [spanish, english] })],
    ]);
    const r = await searchWithFallback({ query: 'the will of the many' });

    expect(r).toMatchObject({ scope: 'all', fallback: true });
    expect(r.books.map((b) => `${b.language} ${b.title}`)).toEqual(['en The Will of the Many', 'es La voluntad de muchos']);
    expect(fetch).toHaveBeenCalledTimes(4); // português (2) + outros idiomas (2)
  });

  it('achou em português: não busca em outros idiomas', async () => {
    const fetch = mockApis([
      [isOl('/search.json'), { numFound: 1, docs: [{ ...willOfMany, language: ['por', 'eng'] }] }],
      [isGb, { totalItems: 0 }],
    ]);
    expect(await searchWithFallback({ query: 'x' })).toMatchObject({ scope: 'pt', fallback: false });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('só por gênero não cai para outros idiomas sozinho; com o interruptor ligado, busca em todos', async () => {
    const fetch = mockApis([[isOl('/search.json'), { numFound: 0, docs: [] }]]);
    expect(await searchWithFallback({ subject: 'fantasy' })).toMatchObject({ scope: 'pt', fallback: false });
    expect(fetch).toHaveBeenCalledTimes(1);

    const all = mockApis([[isOl('/search.json'), { numFound: 0, docs: [] }]]);
    expect(await searchWithFallback({ subject: 'fantasy', otherLanguages: true })).toMatchObject({ scope: 'all', fallback: false });
    expect(new URL(all.mock.calls[0][0]).searchParams.has('language')).toBe(false);
  });

  it('português e inglês primeiro, sem bagunçar a ordem de cada grupo', () => {
    const b = (id, language) => ({ id, language });
    const out = preferReadableLanguages([b(1, 'es'), b(2, 'en'), b(3, 'ja'), b(4, 'pt'), b(5, null), b(6, 'en')]);
    expect(out.map((x) => x.id)).toEqual([2, 4, 5, 6, 1, 3]);
  });
});

describe('getDetails', () => {
  const book = { id: 'ol:OL27482W', title: 'O Hobbit', authors: ['J.R.R. Tolkien'], editionKey: 'OL1M' };

  it('sinopse brasileira da Open Library: nem consulta o Google', async () => {
    const fetch = mockApis([
      [isOl('/works/OL27482W.json'), { title: 'The Hobbit', description: EN }],
      [isOl('/books/OL1M.json'), { languages: [{ key: '/languages/por' }], description: PT, isbn_13: ['9788595084742'] }],
    ]);
    const d = await getDetails(book);
    expect(d).toMatchObject({ description: PT, descriptionLang: 'pt', source: 'ol', pageUrl: 'https://openlibrary.org/works/OL27482W' });
    expect(fetch.mock.calls.some(([u]) => u.includes('googleapis'))).toBe(false);
  });

  it('só em inglês na Open Library: usa a sinopse brasileira do Google (pelo ISBN da edição)', async () => {
    const fetch = mockApis([
      [isOl('/works/OL27482W.json'), { title: 'The Hobbit', description: EN }],
      [isOl('/books/OL1M.json'), { languages: [{ key: '/languages/por' }], isbn_13: ['9788595084742'] }],
      [isOl('/works/OL27482W/editions.json'), { entries: [] }],
      [isGb, { items: [{ id: 'v', volumeInfo: { title: 'O Hobbit', description: `<p>${PT}</p>`, industryIdentifiers: [{ type: 'ISBN_13', identifier: '9788595084742' }] } }] }],
    ]);
    const d = await getDetails(book);
    expect(d).toMatchObject({ description: PT, descriptionLang: 'pt', descriptionOrigin: 'google' });
    const gbCall = fetch.mock.calls.map(([u]) => new URL(u)).find(isGb);
    expect(gbCall.searchParams.get('q')).toBe('isbn:9788595084742');
  });

  it('o Google não tem: fica a sinopse em inglês (a tela traduz)', async () => {
    mockApis([
      [isOl('/works/OL27482W.json'), { title: 'The Hobbit', description: EN }],
      [isOl('/works/OL27482W/editions.json'), { entries: [] }],
      [isGb, { totalItems: 0 }],
    ]);
    expect(await getDetails({ ...book, editionKey: null })).toMatchObject({ description: EN, descriptionLang: 'en' });
  });

  it('o Google falhou: segue com a Open Library', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockApis([
      [isOl('/works/OL27482W.json'), { title: 'The Hobbit', description: EN }],
      [isOl('/works/OL27482W/editions.json'), { entries: [] }],
      [isGb, { status: 403 }],
    ]);
    expect(await getDetails({ ...book, editionKey: null })).toMatchObject({ description: EN, descriptionLang: 'en' });
    warn.mockRestore();
  });

  it('livro só do Google Books', async () => {
    mockApis([[isGb, { id: 'torto123abc', volumeInfo: { title: 'Torto arado', description: PT } }]]);
    const d = await getDetails({ id: 'gb:torto123abc', title: 'Torto arado' });
    expect(d).toMatchObject({ source: 'gb', description: PT, pageUrl: 'https://books.google.com/books?id=torto123abc' });
    expect(sourceLabel('gb:torto123abc')).toBe('no Google Books');
    expect(sourceLabel('ol:OL1W')).toBe('na Open Library');
  });
});

describe('coverSrc', () => {
  it('Open Library pelo coverId; Google pela URL; senão nada', () => {
    expect(coverSrc({ coverId: 7 }, 'L')).toBe('https://covers.openlibrary.org/b/id/7-L.jpg');
    expect(coverSrc({ coverId: null, coverUrl: 'https://books.google.com/books/content?id=a' })).toBe(
      'https://books.google.com/books/content?id=a&fife=w400',
    );
    expect(coverSrc({})).toBeNull();
  });
});

describe('normalizeIsbn', () => {
  it('aceita ISBN-13 com ou sem traços e confere o dígito', () => {
    expect(normalizeIsbn('978-85-359-1484-9')).toBe('9788535914849');
    expect(normalizeIsbn('9788535914849')).toBe('9788535914849');
    expect(normalizeIsbn('9788535914848')).toBeNull(); // dígito errado
  });

  it('converte ISBN-10 (inclusive com X) para ISBN-13', () => {
    expect(normalizeIsbn('85-359-1484-6')).toBe('9788535914849');
    expect(normalizeIsbn('85-359-1484-1')).toBeNull(); // dígito errado
    expect(normalizeIsbn('043942089X')).toBe('9780439420891');
    expect(normalizeIsbn('0439420891')).toBeNull();
  });

  it('código de barras que não é de livro não vale', () => {
    expect(normalizeIsbn('7891000100103')).toBeNull(); // EAN de produto (não começa com 978/979)
    expect(normalizeIsbn('')).toBeNull();
    expect(normalizeIsbn(null)).toBeNull();
  });
});

describe('findByIsbn', () => {
  it('prefere a Open Library e completa a capa com a do Google', async () => {
    const fetch = mockApis([
      [isOl('/search.json'), { numFound: 1, docs: [{ key: '/works/OL1168083W', title: '1984', author_name: ['George Orwell'] }] }],
      [isGb, { totalItems: 1, items: [{ id: 'orwell1984pt', volumeInfo: { title: '1984', imageLinks: { thumbnail: 'http://books.google.com/books/content?id=orwell1984pt&img=1' } } }] }],
    ]);
    const book = await findByIsbn('9788535914849');
    expect(book).toMatchObject({ id: 'ol:OL1168083W', title: '1984' });
    expect(book.coverUrl).toContain('books.google.com');
    const olUrl = new URL(fetch.mock.calls.find(([u]) => String(u).includes('openlibrary'))[0]);
    expect(olUrl.searchParams.get('q')).toBe('isbn:9788535914849');
    expect(olUrl.searchParams.get('language')).toBeNull(); // qualquer idioma
  });

  it('só o Google conhece: usa o do Google; ninguém conhece: null', async () => {
    mockApis([
      [isOl('/search.json'), { numFound: 0, docs: [] }],
      [isGb, { totalItems: 1, items: [{ id: 'soNoGoogle1', volumeInfo: { title: 'Livro raro' } }] }],
    ]);
    expect((await findByIsbn('9788535914849'))?.id).toBe('gb:soNoGoogle1');

    mockApis([
      [isOl('/search.json'), { numFound: 0, docs: [] }],
      [isGb, { totalItems: 0 }],
    ]);
    expect(await findByIsbn('9788535914849')).toBeNull();
  });

  it('as duas fora do ar: erro (a tela oferece tentar de novo)', async () => {
    mockApis([
      [isOl('/search.json'), { status: 503 }],
      [isGb, { status: 503 }],
    ]);
    await expect(findByIsbn('9788535914849')).rejects.toThrow();
  });
});

describe('livro adicionado à mão', () => {
  it('não busca nada fora e não tem link de fonte', async () => {
    const fetch = mockApis([]);
    expect(isManualId('mn:Ab3dEf6hJk7mNp9q')).toBe(true);
    expect(isManualId('ol:OL1W')).toBe(false);
    const d = await getDetails({ id: 'mn:Ab3dEf6hJk7mNp9q', title: 'Caderno da vó' });
    expect(d).toMatchObject({ source: 'manual', description: '', subjects: [], pageUrl: null });
    expect(fetch).not.toHaveBeenCalled();
    expect(sourceLabel('mn:Ab3dEf6hJk7mNp9q')).toBeNull();
    expect(bookPageUrl('mn:Ab3dEf6hJk7mNp9q')).toBeNull();
  });
});

describe('buyLinks', () => {
  it('busca título + autor nas lojas', () => {
    const links = buyLinks({ title: 'Torto Arado', authors: ['Itamar Vieira Junior'] });
    expect(links.map((l) => l.label)).toEqual(['Amazon', 'Estante Virtual']);
    expect(links[0].url).toBe('https://www.amazon.com.br/s?k=Torto%20Arado%20Itamar%20Vieira%20Junior&i=stripbooks');
    expect(links[1].url).toBe('https://www.estantevirtual.com.br/busca?q=Torto%20Arado%20Itamar%20Vieira%20Junior');
    expect(buyLinks({ title: 'A & B?' })[0].url).toContain('k=A%20%26%20B%3F&');
  });
});
