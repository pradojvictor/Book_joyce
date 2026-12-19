// Testa as regras do firestore.rules no emulador local (não usa o Firebase de verdade).
// Rodar com: npm run test:rules   (precisa de Java 11+ instalado)
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';

let env;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-book-list',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});

afterAll(() => env?.cleanup());
beforeEach(() => env.clearFirestore());

const alice = () => env.authenticatedContext('alice').firestore();
const bob = () => env.authenticatedContext('bob').firestore();
const anon = () => env.unauthenticatedContext().firestore();

const BOOK_ID = 'ol:OL27482W';
const bookPath = (db, uid = 'alice', id = BOOK_ID) => doc(db, 'users', uid, 'books', id);

function validBook(overrides = {}) {
  return {
    title: 'O Hobbit',
    authors: ['J.R.R. Tolkien'],
    coverId: 14849956,
    editionKey: 'OL43069192M',
    owned: true,
    read: false,
    wishlist: false,
    addedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

async function seedAliceBook() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(bookPath(ctx.firestore()), {
      ...validBook(),
      addedAt: Timestamp.fromDate(new Date('2026-12-01')),
      updatedAt: Timestamp.fromDate(new Date('2026-12-01')),
    });
  });
}

describe('dona da lista', () => {
  it('cria, lê, lista, atualiza e apaga os próprios livros', async () => {
    const db = alice();
    await assertSucceeds(setDoc(bookPath(db), validBook()));
    await assertSucceeds(getDoc(bookPath(db)));
    await assertSucceeds(getDocs(collection(db, 'users', 'alice', 'books')));
    await assertSucceeds(updateDoc(bookPath(db), { read: true, updatedAt: serverTimestamp() }));
    await assertSucceeds(deleteDoc(bookPath(db)));
  });

  it('livro sem capa nem edição em português', async () => {
    await assertSucceeds(setDoc(bookPath(alice()), validBook({ coverId: null, editionKey: null })));
  });

  it('livro do Google Books, com capa do Google', async () => {
    const db = alice();
    const cover = 'https://books.google.com/books/content?id=abcDEF123_-x&printsec=frontcover&img=1&zoom=1&source=gbs_api';
    const gbBook = validBook({ coverId: null, editionKey: null, coverUrl: cover });
    await assertSucceeds(setDoc(bookPath(db, 'alice', 'gb:abcDEF123_-x'), gbBook));
    await assertSucceeds(setDoc(bookPath(db, 'alice', 'ol:OL1W'), validBook({ coverId: null, coverUrl: cover })));
    await assertSucceeds(setDoc(bookPath(db, 'alice', 'ol:OL2W'), validBook({ coverUrl: null })));
  });

  it('recusa capa de outro site e ID do Google inválido', async () => {
    const db = alice();
    await assertFails(setDoc(bookPath(db), validBook({ coverUrl: 'https://evil.example/x.jpg' })));
    await assertFails(setDoc(bookPath(db), validBook({ coverUrl: 'http://books.google.com/books/content?id=a' })));
    await assertFails(setDoc(bookPath(db), validBook({ coverUrl: 42 })));
    await assertFails(setDoc(bookPath(db, 'alice', 'gb:abc$def12'), validBook({ editionKey: null })));
    await assertFails(setDoc(bookPath(db, 'alice', 'gb:abc'), validBook({ editionKey: null })));
    await assertFails(setDoc(bookPath(db, 'alice', 'xx:abcDEF123'), validBook({ editionKey: null })));
  });
});

describe('outras pessoas', () => {
  beforeEach(seedAliceBook);

  it('outro usuário não lê, não lista, não altera e não apaga', async () => {
    const db = bob();
    await assertFails(getDoc(bookPath(db)));
    await assertFails(getDocs(collection(db, 'users', 'alice', 'books')));
    await assertFails(setDoc(bookPath(db), validBook()));
    await assertFails(deleteDoc(bookPath(db)));
  });

  it('quem não está logado não acessa nada', async () => {
    const db = anon();
    await assertFails(getDoc(bookPath(db)));
    await assertFails(setDoc(bookPath(db), validBook()));
  });

  it('nada fora de users/{uid}/books', async () => {
    const db = alice();
    await assertFails(setDoc(doc(db, 'users', 'alice'), { name: 'Alice' }));
    await assertFails(setDoc(doc(db, 'qualquer', 'coisa'), { a: 1 }));
    await assertFails(getDocs(collection(db, 'users')));
  });
});

describe('validação dos dados', () => {
  const rejects = (data, id = BOOK_ID) => assertFails(setDoc(bookPath(alice(), 'alice', id), data));

  it('ID tem que ser de obra da Open Library', async () => {
    await rejects(validBook(), 'qualquer-coisa');
    await rejects(validBook(), 'OL27482W');
    await rejects(validBook(), 'ol:OL27482M');
  });

  it('campo extra ou faltando', async () => {
    await rejects(validBook({ extra: 'x' }));
    const { editionKey, ...semEdicao } = validBook();
    await rejects(semEdicao);
  });

  it('tipos errados', async () => {
    await rejects(validBook({ title: '' }));
    await rejects(validBook({ title: 'x'.repeat(501) }));
    await rejects(validBook({ authors: 'Tolkien' }));
    await rejects(validBook({ authors: Array(11).fill('A') }));
    await rejects(validBook({ coverId: '123' }));
    await rejects(validBook({ coverId: -1 }));
    await rejects(validBook({ editionKey: 'OL1W' }));
    await rejects(validBook({ owned: 'sim' }));
  });

  it('status inválido', async () => {
    await rejects(validBook({ owned: false, read: false, wishlist: false }));
    await rejects(validBook({ owned: true, wishlist: true }));
  });

  it('datas', async () => {
    await rejects(validBook({ addedAt: '2026-12-01' }));
    await rejects(validBook({ updatedAt: Timestamp.fromDate(new Date('2020-01-01')) }));
  });
});

describe('lendo agora, nota, anotações e data de leitura', () => {
  const ok = (data, id = BOOK_ID) => assertSucceeds(setDoc(bookPath(alice(), 'alice', id), data));
  const rejects = (data, id = BOOK_ID) => assertFails(setDoc(bookPath(alice(), 'alice', id), data));

  it('aceita os campos novos (e livro só em "lendo agora", emprestado)', async () => {
    await ok(validBook({ reading: true, rating: 5, notes: 'Releia o capítulo 3.', readAt: Timestamp.now() }));
    await ok(validBook({ owned: false, read: false, wishlist: false, reading: true }), 'ol:OL2W');
    await ok(validBook({ rating: null, notes: '', readAt: null }), 'ol:OL3W');
  });

  it('recusa valores errados', async () => {
    await rejects(validBook({ owned: false, read: false, wishlist: false, reading: false }));
    await rejects(validBook({ reading: 'sim' }));
    await rejects(validBook({ rating: 0 }));
    await rejects(validBook({ rating: 6 }));
    await rejects(validBook({ rating: 4.5 }));
    await rejects(validBook({ notes: 'x'.repeat(3001) }));
    await rejects(validBook({ notes: 42 }));
    await rejects(validBook({ readAt: '2026-01-01' }));
  });

  it('livro adicionado à mão', async () => {
    await ok(validBook({ coverId: null, editionKey: null }), 'mn:Ab3dEf6hJk7mNp9q');
    await rejects(validBook(), 'mn:curto');
    await rejects(validBook(), 'mn:com-traco-1234567');
  });
});

describe('perfil (meta do ano e link de presentes)', () => {
  const profile = (db, uid = 'alice') => doc(db, 'users', uid);

  it('a dona salva e lê a meta; outra pessoa não lê nem altera', async () => {
    await assertSucceeds(setDoc(profile(alice()), { goal: 20, goalYear: 2026, updatedAt: serverTimestamp() }));
    await assertSucceeds(getDoc(profile(alice())));
    await assertSucceeds(
      setDoc(profile(alice()), { shareId: 'Ab3dEf6hJk7mNp9qRs2T', updatedAt: serverTimestamp() }, { merge: true }),
    );
    await assertFails(getDoc(profile(bob())));
    await assertFails(setDoc(profile(bob()), { goal: 1, goalYear: 2026, updatedAt: serverTimestamp() }));
    await assertFails(getDoc(profile(anon())));
  });

  it('recusa valores errados', async () => {
    const db = alice();
    await assertFails(setDoc(profile(db), { goal: 0, goalYear: 2026, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(profile(db), { goal: 1001, goalYear: 2026, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(profile(db), { goal: 10, goalYear: 1999, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(profile(db), { shareId: 'curto', updatedAt: serverTimestamp() }));
    await assertFails(setDoc(profile(db), { email: 'a@b.c', updatedAt: serverTimestamp() }));
    await assertFails(setDoc(profile(db), { goal: 10 }));
  });
});

describe('traduções guardadas na conta', () => {
  const tr = (db, uid = 'alice', id = BOOK_ID) => doc(db, 'users', uid, 'translations', id);
  const valid = (o = {}) => ({ source: 'abc123', text: 'Uma história.', from: 'en', updatedAt: serverTimestamp(), ...o });

  it('a dona grava e lê; outra pessoa não', async () => {
    await assertSucceeds(setDoc(tr(alice()), valid()));
    await assertSucceeds(getDoc(tr(alice())));
    await assertFails(getDoc(tr(bob())));
    await assertFails(setDoc(tr(bob(), 'alice'), valid()));
    await assertFails(getDoc(tr(anon())));
  });

  it('recusa dado inválido', async () => {
    await assertFails(setDoc(tr(alice()), valid({ text: '' })));
    await assertFails(setDoc(tr(alice()), valid({ text: 'x'.repeat(20001) })));
    await assertFails(setDoc(tr(alice()), valid({ extra: 1 })));
    await assertFails(setDoc(tr(alice(), 'alice', 'qualquer'), valid()));
  });
});

describe('lista de presentes (shares)', () => {
  const SHARE = 'Ab3dEf6hJk7mNp9qRs2T';
  const shareDoc = (db, id = SHARE) => doc(db, 'shares', id);
  const share = (o = {}) => ({
    owner: 'alice',
    name: 'Alice',
    books: [{ id: 'ol:OL1W', title: 'Duna', authors: ['Frank Herbert'], coverId: 7, coverUrl: null }],
    updatedAt: serverTimestamp(),
    ...o,
  });

  it('a dona cria, atualiza e apaga; qualquer um com o link lê (mesmo sem login)', async () => {
    await assertSucceeds(setDoc(shareDoc(alice()), share()));
    await assertSucceeds(getDoc(shareDoc(anon())));
    await assertSucceeds(getDoc(shareDoc(bob())));
    await assertSucceeds(setDoc(shareDoc(alice()), share({ books: [] })));
    await assertSucceeds(deleteDoc(shareDoc(alice())));
  });

  it('ninguém lista as listas, e outra pessoa não altera nem apaga', async () => {
    await assertSucceeds(setDoc(shareDoc(alice()), share()));
    await assertFails(getDocs(collection(anon(), 'shares')));
    await assertFails(getDocs(collection(bob(), 'shares')));
    await assertFails(setDoc(shareDoc(bob()), share({ owner: 'bob' })));
    await assertFails(setDoc(shareDoc(bob()), share()));
    await assertFails(deleteDoc(shareDoc(bob())));
    await assertFails(setDoc(shareDoc(anon()), share()));
  });

  it('recusa criar em nome de outra pessoa, ID estranho ou dado demais', async () => {
    await assertFails(setDoc(shareDoc(alice()), share({ owner: 'bob' })));
    await assertFails(setDoc(shareDoc(alice(), 'curto'), share()));
    await assertFails(setDoc(shareDoc(alice()), share({ email: 'alice@example.com' })));
    await assertFails(setDoc(shareDoc(alice()), share({ name: 'x'.repeat(61) })));
    await assertFails(setDoc(shareDoc(alice()), share({ books: Array(301).fill({ id: 'ol:OL1W' }) })));
  });
});
