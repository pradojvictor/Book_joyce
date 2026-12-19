import { describe, expect, it } from 'vitest';
import { matchesShelfQuery, sortShelf } from '../src/pages/LibraryPage.jsx';
import { publicBooks, shareIdFromHash, shareUrl } from '../src/services/share.js';

const books = [
  { id: 'a', title: 'O Hobbit', originalTitle: 'The Hobbit', authors: ['J.R.R. Tolkien'] },
  { id: 'b', title: 'Água viva', authors: ['Clarice Lispector'] },
  { id: 'c', title: 'Duna', authors: ['Frank Herbert'] },
  { id: 'd', title: 'anotações sem autor', authors: [] },
];

describe('procurar na estante', () => {
  it('título, título original ou autor; sem acento nem maiúscula; todas as palavras', () => {
    const find = (q) => books.filter((b) => matchesShelfQuery(b, q)).map((b) => b.id);
    expect(find('agua')).toEqual(['b']);
    expect(find('TOLKIEN')).toEqual(['a']);
    expect(find('the hobbit')).toEqual(['a']);
    expect(find('clarice viva')).toEqual(['b']);
    expect(find('clarice duna')).toEqual([]);
    expect(find('  ')).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('ordenar a estante', () => {
  it('por título (com acento no lugar certo) e por autor (sem autor no fim)', () => {
    expect(sortShelf(books, 'titulo').map((b) => b.id)).toEqual(['b', 'd', 'c', 'a']);
    expect(sortShelf(books, 'autor').map((b) => b.id)).toEqual(['b', 'c', 'a', 'd']);
    expect(sortShelf(books, 'recentes')).toBe(books);
  });
});

describe('lista de presentes', () => {
  it('lê o ID do link e recusa endereço estranho', () => {
    expect(shareIdFromHash('#/presentes/Ab3dEf6hJk7mNp9qRs2T')).toBe('Ab3dEf6hJk7mNp9qRs2T');
    expect(shareIdFromHash('#/presentes/curto')).toBeNull();
    expect(shareIdFromHash('#/desejos')).toBeNull();
    expect(shareUrl('Ab3dEf6hJk7mNp9qRs2T', 'https://bookjoyce-e32fb.web.app')).toBe(
      'https://bookjoyce-e32fb.web.app/#/presentes/Ab3dEf6hJk7mNp9qRs2T',
    );
  });

  it('a cópia pública leva só título, autor e capa (nada de notas, status ou datas)', () => {
    const [book] = publicBooks([
      { id: 'ol:OL1W', title: 'Duna', authors: ['Frank Herbert'], coverId: 7, notes: 'segredo', rating: 5, owned: false,
        wishlist: true, addedAt: new Date() },
    ]);
    expect(book).toEqual({ id: 'ol:OL1W', title: 'Duna', authors: ['Frank Herbert'], coverId: 7, coverUrl: null });
  });
});
