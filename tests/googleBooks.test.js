import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  findPortugueseDescription,
  getGoogleBookDetails,
  googleBookPageUrl,
  googleCoverSrc,
  htmlToText,
  isGoogleBooksEnabled,
  pickSynopsis,
  searchGoogleBooks,
} from '../src/services/googleBooks.js';

// Resposta de mentira: cada chamada devolve o próximo corpo da lista.
function mockFetch(...bodies) {
  const fetch = vi.fn(async () => {
    const body = bodies.length > 1 ? bodies.shift() : bodies[0];
    if (body instanceof Error) throw body;
    if (body?.status) return { ok: false, status: body.status, json: async () => body.json };
    return { ok: true, status: 200, json: async () => body };
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
const urlOf = (fetch, n = 0) => new URL(fetch.mock.calls[n][0]);

const PT_DESC =
  'Nas profundezas do sertão baiano, as irmãs Bibiana e Belonísia encontram uma velha e misteriosa faca na mala guardada sob a cama da avó.';

const volume = (id, info) => ({ id, volumeInfo: info });

beforeEach(() => vi.stubEnv('VITE_GOOGLE_BOOKS_API_KEY', 'chave-teste'));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('chave', () => {
  it('sem chave, o Google Books fica desligado', () => {
    expect(isGoogleBooksEnabled()).toBe(true);
    vi.stubEnv('VITE_GOOGLE_BOOKS_API_KEY', '');
    expect(isGoogleBooksEnabled()).toBe(false);
  });
});

describe('searchGoogleBooks', () => {
  it('monta a busca: texto + gênero, português, página e chave', async () => {
    const fetch = mockFetch({ totalItems: 0 });
    await searchGoogleBooks({ query: 'torto arado', subject: 'science fiction', page: 3, limit: 20 });
    const url = urlOf(fetch);

    expect(url.origin + url.pathname).toBe('https://www.googleapis.com/books/v1/volumes');
    expect(url.searchParams.get('q')).toBe('torto arado subject:"science fiction"');
    expect(url.searchParams.get('langRestrict')).toBe('pt');
    expect(url.searchParams.get('printType')).toBe('books');
    expect(url.searchParams.get('startIndex')).toBe('40');
    expect(url.searchParams.get('maxResults')).toBe('20');
    expect(url.searchParams.get('key')).toBe('chave-teste');
  });

  it('só gênero, ISBN e sem filtro de idioma', async () => {
    const fetch = mockFetch({ totalItems: 0 });
    await searchGoogleBooks({ subject: 'fantasy', portugueseOnly: false });
    expect(urlOf(fetch).searchParams.get('q')).toBe('subject:fantasy');
    expect(urlOf(fetch).searchParams.has('langRestrict')).toBe(false);

    await searchGoogleBooks({ query: '978-85-359-3264-5' });
    expect(urlOf(fetch, 1).searchParams.get('q')).toBe('isbn:9788535932645');
  });

  it('normaliza os livros: ID gb:, capa https sem dobra, ano e ISBN', async () => {
    mockFetch({
      totalItems: 120,
      items: [
        volume('AbC123_-xyz', {
          title: 'Torto arado',
          authors: ['Itamar Vieira Junior', 'Itamar Vieira Júnior'],
          publishedDate: '2019-08-05',
          industryIdentifiers: [
            { type: 'ISBN_13', identifier: '9788535932645' },
            { type: 'OTHER', identifier: 'UOM:39015' },
          ],
          imageLinks: {
            thumbnail: 'http://books.google.com/books/content?id=AbC123_-xyz&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api',
          },
          language: 'pt-BR',
        }),
        volume('SemCapa0001', { title: '  ' }),
      ],
    });
    const r = await searchGoogleBooks({ query: 'torto arado', limit: 2 });

    expect(r.total).toBe(120);
    expect(r.hasMore).toBe(true);
    expect(r.books[0]).toEqual({
      id: 'gb:AbC123_-xyz',
      source: 'gb',
      volumeId: 'AbC123_-xyz',
      editionKey: null,
      title: 'Torto arado',
      originalTitle: null,
      authors: ['Itamar Vieira Junior'],
      coverId: null,
      coverUrl: 'https://books.google.com/books/content?id=AbC123_-xyz&printsec=frontcover&img=1&zoom=1&source=gbs_api',
      year: 2019,
      isbns: ['9788535932645'],
      language: 'pt',
    });
    expect(r.books[1]).toMatchObject({ title: 'Sem título', coverUrl: null, year: null, authors: [] });
  });

  it('página incompleta: não tem mais', async () => {
    mockFetch({ totalItems: 500, items: [volume('a1b2c3d4e5f6', { title: 'A' })] });
    expect((await searchGoogleBooks({ query: 'x', limit: 20 })).hasMore).toBe(false);
  });

  it('erro de cota vira GoogleBooksError com quota', async () => {
    mockFetch({ status: 429, json: { error: { message: "Quota exceeded for quota metric 'Queries'" } } });
    await expect(searchGoogleBooks({ query: 'x' })).rejects.toMatchObject({ name: 'GoogleBooksError', quota: true });
  });
});

describe('getGoogleBookDetails', () => {
  it('sinopse em HTML vira texto, categorias viram assuntos', async () => {
    const fetch = mockFetch(
      volume('AbC123_-xyz', {
        title: 'Torto arado',
        description: `<p>${PT_DESC}</p><p>Um romance &quot;arrebatador&quot;.<br>Vencedor do <b>Jabuti</b>.</p>`,
        categories: ['Fiction / Literary', 'Fiction / General'],
        language: 'pt-BR',
        publisher: 'Todavia',
        pageCount: 264,
      }),
    );
    const d = await getGoogleBookDetails('gb:AbC123_-xyz');

    expect(urlOf(fetch).pathname).toBe('/books/v1/volumes/AbC123_-xyz');
    expect(d).toEqual({
      id: 'gb:AbC123_-xyz',
      title: 'Torto arado',
      description: `${PT_DESC}\n\nUm romance "arrebatador".\nVencedor do Jabuti.`,
      descriptionLang: 'pt',
      subjects: ['Fiction', 'Literary'],
      coverIds: [],
      publisher: 'Todavia',
      pageCount: 264,
    });
    expect(googleBookPageUrl('gb:AbC123_-xyz')).toBe('https://books.google.com/books?id=AbC123_-xyz');
  });
});

describe('searchGoogleBooks: idioma', () => {
  it('com "só em português", tira o que o Google marcou com outro idioma', async () => {
    mockFetch({
      totalItems: 3,
      items: [
        volume('a1', { title: 'Torto arado', language: 'pt-BR' }),
        volume('a2', { title: 'The Hobbit', language: 'en' }),
        volume('a3', { title: 'Sem idioma' }),
      ],
    });
    const r = await searchGoogleBooks({ query: 'x' });
    expect(r.books.map((b) => b.title)).toEqual(['Torto arado', 'Sem idioma']);

    mockFetch({ totalItems: 1, items: [volume('a2', { title: 'The Hobbit', language: 'en' })] });
    expect((await searchGoogleBooks({ query: 'x', portugueseOnly: false })).books).toHaveLength(1);
  });
});

describe('findPortugueseDescription', () => {
  it('procura pelo ISBN primeiro', async () => {
    const fetch = mockFetch({
      items: [volume('v1', { title: 'Torto arado', description: PT_DESC, industryIdentifiers: [{ type: 'ISBN_13', identifier: '9788535932645' }] })],
    });
    const text = await findPortugueseDescription({ isbns: ['978-85-359-3264-5'], title: 'Torto Arado', authors: ['Itamar Vieira Junior'] });
    expect(text).toBe(PT_DESC);
    expect(urlOf(fetch).searchParams.get('q')).toBe('isbn:9788535932645');
    expect(urlOf(fetch).searchParams.get('langRestrict')).toBe('pt');
  });

  it('sem ISBN, busca título + sobrenome e confere se é o mesmo livro', async () => {
    const fetch = mockFetch({
      items: [
        volume('x1', { title: 'Outro livro qualquer', authors: ['Fulano'], description: PT_DESC }),
        volume('x2', { title: 'O Hobbit', authors: ['J.R.R. Tolkien'], description: 'A hobbit lived in a hole in the ground, and this is the English blurb of the book for sure.' }),
        volume('x3', { title: 'O hobbit: edição ilustrada', authors: ['J. R. R. Tolkien'], description: PT_DESC }),
      ],
    });
    const text = await findPortugueseDescription({ title: 'O Hobbit', authors: ['J.R.R. Tolkien'] });
    expect(text).toBe(PT_DESC);
    expect(urlOf(fetch).searchParams.get('q')).toBe('intitle:"O Hobbit" inauthor:"Tolkien"');
  });

  it('não achou pelo ISBN: tenta pelo título; não achou nada: devolve vazio', async () => {
    const fetch = mockFetch({ totalItems: 0 }, { items: [volume('y', { title: 'Torto arado', authors: ['Itamar Vieira Junior'], description: PT_DESC })] });
    expect(await findPortugueseDescription({ isbns: ['9788535932645'], title: 'Torto Arado', authors: ['Itamar Vieira Junior'] })).toBe(PT_DESC);
    expect(fetch).toHaveBeenCalledTimes(2);

    mockFetch({ totalItems: 0 });
    expect(await findPortugueseDescription({ title: 'Nada', authors: [] })).toBe('');
  });
});

describe('pickSynopsis: escolhe uma sinopse de verdade', () => {
  const HP = { title: 'Harry Potter e a Pedra Filosofal', surname: 'Rowling' };
  const hp = (info) => volume('hp', { title: HP.title, authors: ['J.K. Rowling'], ...info });

  it('tira o anúncio da edição do começo e mantém os parágrafos', () => {
    const blurb =
      'Harry Potter e a Pedra Filosofal – Edição Lufa-Lufa – capa dura. Os livros dessa edição têm fitilho e perfil de J.K. Rowling e curiosidades. ' +
      'Harry Potter é um garoto cujos pais foram assassinados por um poderosíssimo bruxo quando ele ainda era um bebê.\n\nEle vai morar com os tios.';
    expect(pickSynopsis([hp({ description: blurb })], HP)).toBe(
      'Harry Potter é um garoto cujos pais foram assassinados por um poderosíssimo bruxo quando ele ainda era um bebê.\n\nEle vai morar com os tios.',
    );
  });

  it('prefere o português do Brasil ao de Portugal', () => {
    const portugal = hp({ publisher: 'Pottermore', description: 'Harry Potter não é um herói habitual. É apenas um miúdo magricela e míope, de facto especial para o mundo da magia e da escola de feitiçaria.' });
    const brasil = hp({ description: 'Harry Potter é um garoto magricela que mora com os tios e descobre, no aniversário de onze anos, que é um bruxo famoso no mundo da magia.' });
    expect(pickSynopsis([portugal, brasil], HP)).toMatch(/^Harry Potter é um garoto/);
    expect(pickSynopsis([portugal], HP)).toMatch(/miúdo/); // sem opção do Brasil, serve
  });

  it('descarta trecho do próprio livro, adaptação em quadrinhos e texto em outro idioma', () => {
    const PP = { title: 'O Pequeno Príncipe', surname: 'Saint-Exupéry' };
    const pp = (description, extra = {}) => volume('pp', { title: PP.title, authors: ['Antoine de Saint-Exupéry'], description, ...extra });
    const items = [
      pp('A LÉON WERTH QUANDO ELE ERA PEQUENINO I Certa vez, quando tinha seis anos, vi num livro sobre a Floresta Virgem uma gravura.'),
      pp('A obra-prima de Saint-Exupéry adaptada para os quadrinhos, com desenhos novos e todas as falas da história original do principezinho.'),
      pp('El principito es una novela corta del escritor francés, publicada en 1943, que cuenta la historia de un piloto y de un niño.'),
      pp('Um piloto cai com seu avião no deserto e ali encontra um frágil menino que diz ter vindo de um pequeno planeta distante.', { publisher: 'Paulus' }),
    ];
    expect(pickSynopsis(items, PP)).toMatch(/^Um piloto cai/);
    expect(pickSynopsis(items.slice(0, 3), PP)).toBe('');
  });

  it('prefere o título exato e a edição do ISBN', () => {
    const items = [
      volume('a', { title: 'Harry Potter e a Pedra Filosofal: edição ilustrada', authors: ['J.K. Rowling'], description: PT_DESC + ' Ilustrada.' }),
      volume('b', { title: HP.title, authors: ['J.K. Rowling'], description: PT_DESC }),
    ];
    expect(pickSynopsis(items, HP)).toBe(PT_DESC);
    const isbn = '9788532530783';
    items[0].volumeInfo.industryIdentifiers = [{ type: 'ISBN_13', identifier: isbn }];
    expect(pickSynopsis(items, { ...HP, isbn })).toBe(PT_DESC + ' Ilustrada.');
  });
});

describe('htmlToText e capa', () => {
  it('limpa HTML e entidades', () => {
    expect(htmlToText('<p>Um&nbsp;livro &amp; outro&hellip;</p><ul><li>um</li><li>dois</li></ul>')).toBe(
      'Um livro & outro…\n\n• um\n\n• dois',
    );
    expect(htmlToText(undefined)).toBe('');
  });

  it('pede a capa no tamanho certo', () => {
    const url = 'https://books.google.com/books/content?id=a&printsec=frontcover&img=1&zoom=1&source=gbs_api';
    expect(googleCoverSrc(url, 'L')).toBe(`${url}&fife=w800`);
    expect(googleCoverSrc(url)).toBe(`${url}&fife=w400`);
    expect(googleCoverSrc(null)).toBeNull();
  });
});
