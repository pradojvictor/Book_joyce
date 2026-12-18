import { describe, expect, it } from 'vitest';
import { bookSnapshot, groupBooks, nextStatus } from '../src/services/bookStatus.js';

describe('nextStatus', () => {
  it('livro novo na lista de desejos', () => {
    expect(nextStatus(null, { wishlist: true })).toEqual({ owned: false, read: false, wishlist: true });
  });

  it('comprou: sai da lista de desejos e vai para a biblioteca', () => {
    const current = { owned: false, read: false, wishlist: true };
    expect(nextStatus(current, { owned: true })).toEqual({ owned: true, read: false, wishlist: false });
  });

  it('marcar como lido não mexe no resto', () => {
    const current = { owned: true, read: false, wishlist: false };
    expect(nextStatus(current, { read: true })).toEqual({ owned: true, read: true, wishlist: false });
  });

  it('leu emprestado e quer comprar: lido + desejo', () => {
    const current = { owned: false, read: true, wishlist: false };
    expect(nextStatus(current, { wishlist: true })).toEqual({ owned: false, read: true, wishlist: true });
  });

  it('desejo em livro que já tem: deixa de estar na biblioteca', () => {
    const current = { owned: true, read: true, wishlist: false };
    expect(nextStatus(current, { wishlist: true })).toEqual({ owned: false, read: true, wishlist: true });
  });

  it('fora de todas as listas: null (apagar)', () => {
    expect(nextStatus({ owned: false, read: false, wishlist: true }, { wishlist: false })).toBeNull();
    expect(nextStatus(null, { read: false })).toBeNull();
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
  });
});
