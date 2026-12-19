import { describe, expect, it } from 'vitest';
import { bookSnapshot, findSaved, groupBooks, nextStatus } from '../src/services/bookStatus.js';

describe('nextStatus', () => {
  it('livro novo na lista de desejos', () => {
    expect(nextStatus(null, { wishlist: true })).toEqual({ owned: false, read: false, wishlist: true, reading: false });
  });

  it('comprou: sai da lista de desejos e vai para a biblioteca', () => {
    const current = { owned: false, read: false, wishlist: true };
    expect(nextStatus(current, { owned: true })).toEqual({ owned: true, read: false, wishlist: false, reading: false });
  });

  it('marcar como lido não mexe no resto', () => {
    const current = { owned: true, read: false, wishlist: false };
    expect(nextStatus(current, { read: true })).toEqual({ owned: true, read: true, wishlist: false, reading: false });
  });

  it('leu emprestado e quer comprar: lido + desejo', () => {
    const current = { owned: false, read: true, wishlist: false };
    expect(nextStatus(current, { wishlist: true })).toEqual({ owned: false, read: true, wishlist: true, reading: false });
  });

  it('desejo em livro que já tem: deixa de estar na biblioteca', () => {
    const current = { owned: true, read: true, wishlist: false };
    expect(nextStatus(current, { wishlist: true })).toEqual({ owned: false, read: true, wishlist: true, reading: false });
  });

  it('fora de todas as listas: null (apagar)', () => {
    expect(nextStatus({ owned: false, read: false, wishlist: true }, { wishlist: false })).toBeNull();
    expect(nextStatus(null, { read: false })).toBeNull();
  });

  it('lendo agora: livro emprestado também pode', () => {
    expect(nextStatus(null, { reading: true })).toEqual({ owned: false, read: false, wishlist: false, reading: true });
    const owned = { owned: true, read: false, wishlist: false, reading: false };
    expect(nextStatus(owned, { reading: true })).toEqual({ owned: true, read: false, wishlist: false, reading: true });
  });

  it('terminou de ler: sai de "lendo agora"', () => {
    const current = { owned: true, read: false, wishlist: false, reading: true };
    expect(nextStatus(current, { read: true })).toEqual({ owned: true, read: true, wishlist: false, reading: false });
  });

  it('relendo um livro lido: lido + lendo', () => {
    const current = { owned: true, read: true, wishlist: false, reading: false };
    expect(nextStatus(current, { reading: true })).toEqual({ owned: true, read: true, wishlist: false, reading: true });
  });

  it('só "lendo" e tirou: null (apagar)', () => {
    expect(nextStatus({ reading: true }, { reading: false })).toBeNull();
  });

  it('recusa campo desconhecido', () => {
    expect(() => nextStatus(null, { lendo: true })).toThrow('lendo');
  });
});

describe('bookSnapshot', () => {
  it('guarda só o necessário de um livro da busca', () => {
    const fromSearch = {
      id: 'ol:OL27482W',
      workKey: 'OL27482W',
      editionKey: 'OL43069192M',
      title: 'O Hobbit',
      originalTitle: 'The Hobbit',
      authors: ['J.R.R. Tolkien'],
      coverId: 14849956,
      year: 1937,
    };
    expect(bookSnapshot(fromSearch)).toEqual({
      title: 'O Hobbit',
      authors: ['J.R.R. Tolkien'],
      coverId: 14849956,
      coverUrl: null,
      editionKey: 'OL43069192M',
    });
  });

  it('livro do Google Books guarda a capa pela URL (só do Google)', () => {
    const cover = 'https://books.google.com/books/content?id=abcDEF123_-x&printsec=frontcover&img=1&zoom=1&source=gbs_api';
    expect(bookSnapshot({ id: 'gb:abcDEF123_-x', title: 'Torto Arado', coverUrl: cover })).toMatchObject({
      coverId: null,
      coverUrl: cover,
      editionKey: null,
    });
    expect(bookSnapshot({ title: 'x', coverUrl: 'http://books.google.com/books/content?id=a' }).coverUrl).toBeNull();
    expect(bookSnapshot({ title: 'x', coverUrl: 'https://evil.example/books/content' }).coverUrl).toBeNull();
    expect(bookSnapshot({ title: 'x', coverUrl: `https://books.google.com/books/${'a'.repeat(300)}` }).coverUrl).toBeNull();
  });

  it('normaliza dados faltando ou grandes demais', () => {
    const snap = bookSnapshot({ title: '', authors: Array(15).fill('A'), coverId: -1 });
    expect(snap).toEqual({ title: 'Sem título', authors: Array(10).fill('A'), coverId: null, coverUrl: null, editionKey: null });
    expect(bookSnapshot({ title: 'x'.repeat(600) }).title).toHaveLength(500);
  });
});

describe('groupBooks', () => {
  const d = (day) => new Date(Date.UTC(2026, 11, day, 12));
  const books = [
    { id: 'ol:OL1W', owned: true, read: true, wishlist: false, addedAt: d(1) },
    { id: 'ol:OL2W', owned: true, read: false, wishlist: false, addedAt: d(3) },
    { id: 'ol:OL3W', owned: false, read: false, wishlist: true, addedAt: d(2) },
    { id: 'ol:OL4W', owned: false, read: true, wishlist: false, addedAt: null }, // escrita pendente
  ];

  it('separa por aba, mais recentes primeiro', () => {
    const lists = groupBooks(books);
    expect(lists.library.map((b) => b.id)).toEqual(['ol:OL2W', 'ol:OL1W']);
    expect(lists.wishlist.map((b) => b.id)).toEqual(['ol:OL3W']);
    expect(lists.read.map((b) => b.id)).toEqual(['ol:OL1W', 'ol:OL4W']);
    expect(lists.all).toHaveLength(4);
    expect(lists.byId.get('ol:OL3W').wishlist).toBe(true);
    expect(lists.reading).toEqual([]);
  });

  it('lendo agora fica numa lista à parte', () => {
    const lists = groupBooks([...books, { id: 'ol:OL5W', owned: false, read: false, wishlist: false, reading: true, addedAt: d(4) }]);
    expect(lists.reading.map((b) => b.id)).toEqual(['ol:OL5W']);
    expect(lists.library).toHaveLength(2);
  });
});

describe('findSaved', () => {
  const saved = [
    { id: 'ol:OL82563W', title: 'Harry Potter e a Pedra Filosofal', originalTitle: "Harry Potter and the Philosopher's Stone",
      authors: ['J. K. Rowling'], owned: true, read: false, wishlist: false, addedAt: new Date(2026, 0, 2) },
    { id: 'gb:TortoArado01', title: 'Torto arado', authors: ['Itamar Vieira Junior'], owned: false, read: false, wishlist: true,
      addedAt: new Date(2026, 0, 3) },
  ];
  const lists = groupBooks(saved);

  it('acha pelo ID', () => {
    expect(findSaved(lists, { id: 'ol:OL82563W', title: 'qualquer' })?.id).toBe('ol:OL82563W');
  });

  it('acha o mesmo livro vindo da outra fonte (título + sobrenome, sem acento nem maiúscula)', () => {
    const fromGoogle = { id: 'gb:xyzHP123456', title: 'Harry Potter e a pedra filosofal', authors: ['J.K. Rowling'] };
    expect(findSaved(lists, fromGoogle)?.id).toBe('ol:OL82563W');
    const fromOpenLibrary = { id: 'ol:OL20893680W', title: 'Torto Arado', authors: ['Itamar Vieira Júnior'] };
    expect(findSaved(lists, fromOpenLibrary)?.id).toBe('gb:TortoArado01');
  });

  it('pelo título original também', () => {
    const english = { id: 'gb:abcdefgh', title: "Harry Potter and the Philosopher's Stone: Illustrated", authors: ['Rowling'] };
    expect(findSaved(lists, english)?.id).toBe('ol:OL82563W');
  });

  it('outro livro do mesmo autor não confunde', () => {
    const other = { id: 'gb:zzzzzzzz', title: 'Harry Potter e a Câmara Secreta', authors: ['J. K. Rowling'] };
    expect(findSaved(lists, other)).toBeNull();
    expect(findSaved(lists, null)).toBeNull();
  });

  it('com dois registros do mesmo livro, vale o mais antigo', () => {
    const dup = groupBooks([
      ...saved,
      { id: 'gb:DuplicadoHP', title: 'Harry Potter e a Pedra Filosofal', authors: ['J. K. Rowling'], owned: false, read: true,
        wishlist: false, addedAt: new Date(2026, 5, 1) },
    ]);
    expect(findSaved(dup, { id: 'gb:outro1234', title: 'Harry Potter e a Pedra Filosofal', authors: ['Rowling'] })?.id).toBe(
      'ol:OL82563W',
    );
  });
});
