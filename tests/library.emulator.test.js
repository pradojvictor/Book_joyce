// Teste de ponta a ponta nos emuladores: login Google (emulado) + src/services/library.js
// gravando no Firestore com as regras de verdade (firestore.rules).
// Rodar com: npm run test:emulators   (precisa de Java 25+)
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GoogleAuthProvider, signInWithCredential, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../src/config/firebase.js';
import {
  addToWishlist,
  markOwned,
  markRead,
  removeBook,
  removeFromWishlist,
  saveReadingGoal,
  setBookStatus,
  updateBookNotes,
  watchMyBooks,
  watchProfile,
} from '../src/services/library.js';
import { disableSharing, enableSharing, getShare, syncShare } from '../src/services/share.js';
import { translationStore } from '../src/services/translationStore.js';

// Livros como vêm de searchBooks()
const HOBBIT = {
  id: 'ol:OL27482W',
  workKey: 'OL27482W',
  editionKey: 'OL43069192M',
  title: 'O Hobbit',
  originalTitle: 'The Hobbit',
  authors: ['J.R.R. Tolkien'],
  coverId: 14849956,
  year: 1937,
};
const TORTO_ARADO = {
  id: 'ol:OL24141556W',
  workKey: 'OL24141556W',
  editionKey: null,
  title: 'Torto Arado',
  originalTitle: 'Torto Arado',
  authors: ['Itamar Vieira Junior'],
  coverId: 12369648,
  year: null,
};

// O emulador de Auth aceita um "id token" falso do Google em JSON.
async function loginAs(sub, email) {
  const credential = GoogleAuthProvider.credential(JSON.stringify({ sub, email, email_verified: true }));
  const { user } = await signInWithCredential(auth, credential);
  return user;
}

// Guarda a última lista recebida por watchMyBooks e espera até ela bater com a condição.
function watch(uid) {
  let latest = null;
  const waiters = [];
  const stop = watchMyBooks(uid, (lists) => {
    latest = lists;
    for (const w of [...waiters]) {
      if (w.check(lists)) {
        waiters.splice(waiters.indexOf(w), 1);
        w.resolve(lists);
      }
    }
  });
  return {
    stop,
    until(check, timeoutMs = 5000) {
      if (latest && check(latest)) return Promise.resolve(latest);
      return new Promise((resolve, reject) => {
        const w = { check, resolve };
        waiters.push(w);
        setTimeout(() => reject(new Error('watchMyBooks não chegou no estado esperado')), timeoutMs);
      });
    },
  };
}

const ids = (list) => list.map((b) => b.id);

describe('lista da pessoa logada', () => {
  let alice;
  let watcher;

  beforeAll(async () => {
    alice = await loginAs('alice-google-id', 'alice@example.com');
    watcher = watch(alice.uid);
  });

  afterAll(async () => {
    watcher?.stop();
    await signOut(auth);
  });

  it('login com Google', () => {
    expect(alice.uid).toBeTruthy();
    expect(alice.email).toBe('alice@example.com');
    expect(alice.providerData[0].providerId).toBe('google.com');
  });

  it('começa vazia', async () => {
    const lists = await watcher.until(() => true);
    expect(lists.all).toEqual([]);
  });

  it('adiciona à lista de desejos com o resumo do livro', async () => {
    await addToWishlist(alice.uid, HOBBIT);
    const lists = await watcher.until((l) => l.wishlist.length === 1);

    expect(ids(lists.wishlist)).toEqual(['ol:OL27482W']);
    expect(lists.library).toEqual([]);
    const saved = lists.byId.get('ol:OL27482W');
    expect(saved).toMatchObject({
      title: 'O Hobbit',
      authors: ['J.R.R. Tolkien'],
      coverId: 14849956,
      editionKey: 'OL43069192M',
      owned: false,
      read: false,
      wishlist: true,
    });
    expect(saved.addedAt).toBeInstanceOf(Date);
  });

  it('comprou: vai para a biblioteca, sai dos desejos e mantém a data de quando entrou', async () => {
    const before = await getDoc(doc(db, 'users', alice.uid, 'books', HOBBIT.id));
    await new Promise((r) => setTimeout(r, 20)); // garante updatedAt diferente

    await markOwned(alice.uid, HOBBIT);
    const lists = await watcher.until((l) => l.library.length === 1);

    expect(ids(lists.library)).toEqual(['ol:OL27482W']);
    expect(lists.wishlist).toEqual([]);
    const after = await getDoc(doc(db, 'users', alice.uid, 'books', HOBBIT.id));
    expect(after.data().addedAt.isEqual(before.data().addedAt)).toBe(true);
    expect(after.data().updatedAt.toMillis()).toBeGreaterThan(before.data().updatedAt.toMillis());
  });

  it('marca como lido (usando o livro que veio da própria lista)', async () => {
    const lists = await watcher.until((l) => l.library.length === 1);
    await markRead(alice.uid, lists.byId.get(HOBBIT.id));
    const updated = await watcher.until((l) => l.read.length === 1);

    expect(updated.byId.get(HOBBIT.id)).toMatchObject({ owned: true, read: true, wishlist: false });
  });

  it('com o estado já em mãos (como a tela faz), não precisa ler do servidor', async () => {
    const lists = await watcher.until((l) => l.read.length === 1);
    const current = lists.byId.get(HOBBIT.id);

    await setBookStatus(alice.uid, current, { read: false }, current);
    const updated = await watcher.until((l) => l.read.length === 0);
    expect(updated.byId.get(HOBBIT.id)).toMatchObject({ owned: true, read: false });
    expect(updated.byId.get(HOBBIT.id).addedAt.getTime()).toBe(current.addedAt.getTime());

    await setBookStatus(alice.uid, current, { read: true }, updated.byId.get(HOBBIT.id));
    await watcher.until((l) => l.read.length === 1);
  });

  it('livro do Google Books: salva com a capa do Google e não perde a capa numa busca sem ela', async () => {
    const cover = 'https://books.google.com/books/content?id=QuartoDesp01&printsec=frontcover&img=1&zoom=1&source=gbs_api';
    const fromGoogle = {
      id: 'gb:QuartoDesp01',
      source: 'gb',
      volumeId: 'QuartoDesp01',
      title: 'Quarto de despejo',
      authors: ['Carolina Maria de Jesus'],
      coverId: null,
      coverUrl: cover,
      editionKey: null,
      year: 2014,
    };
    await setBookStatus(alice.uid, fromGoogle, { wishlist: true });
    let lists = await watcher.until((l) => l.byId.has(fromGoogle.id));
    expect(lists.byId.get(fromGoogle.id)).toMatchObject({ title: 'Quarto de despejo', coverId: null, coverUrl: cover, wishlist: true });

    const withoutCover = { ...fromGoogle, coverUrl: undefined };
    await setBookStatus(alice.uid, withoutCover, { owned: true }, lists.byId.get(fromGoogle.id));
    lists = await watcher.until((l) => l.byId.get(fromGoogle.id)?.owned);
    expect(lists.byId.get(fromGoogle.id).coverUrl).toBe(cover);

    await setBookStatus(alice.uid, fromGoogle, { owned: false }, lists.byId.get(fromGoogle.id));
    await watcher.until((l) => !l.byId.has(fromGoogle.id));
  });

  it('tirou de tudo e pôs de volta (modo Editar): mantém a data em que tinha entrado', async () => {
    let lists = await watcher.until((l) => l.byId.has(HOBBIT.id));
    const before = lists.byId.get(HOBBIT.id);
    const { owned, read, wishlist } = before;

    await setBookStatus(alice.uid, before, { owned: false, read: false, wishlist: false }, before);
    await watcher.until((l) => !l.byId.has(HOBBIT.id));
    await setBookStatus(alice.uid, before, { owned, read, wishlist }, null);
    lists = await watcher.until((l) => l.byId.get(HOBBIT.id)?.updatedAt > before.updatedAt);

    expect(lists.byId.get(HOBBIT.id)).toMatchObject({ owned, read, wishlist });
    expect(lists.byId.get(HOBBIT.id).addedAt.getTime()).toBe(before.addedAt.getTime());
  });

  it('tirar da lista de desejos o único status apaga o documento', async () => {
    await addToWishlist(alice.uid, TORTO_ARADO);
    await watcher.until((l) => l.wishlist.length === 1);

    const result = await removeFromWishlist(alice.uid, TORTO_ARADO);
    expect(result).toBeNull();
    const lists = await watcher.until((l) => l.all.length === 1);
    expect(ids(lists.all)).toEqual(['ol:OL27482W']);
    expect((await getDoc(doc(db, 'users', alice.uid, 'books', TORTO_ARADO.id))).exists()).toBe(false);
  });

  it('as regras barram dado inválido mesmo vindo do app', async () => {
    await expect(setBookStatus(alice.uid, { ...HOBBIT, id: 'ol:XYZ' }, { read: true })).rejects.toMatchObject({
      code: 'permission-denied',
    });
  });

  it('nota e anotações continuam depois de mudar o status; data de leitura marca e desmarca', async () => {
    let lists = await watcher.until((l) => l.byId.has(HOBBIT.id));
    let hobbit = lists.byId.get(HOBBIT.id);
    expect(hobbit.read).toBe(true);

    await updateBookNotes(alice.uid, HOBBIT.id, { rating: 5, notes: 'Releia no Natal.', readAt: new Date(2026, 2, 5, 12) });
    lists = await watcher.until((l) => l.byId.get(HOBBIT.id)?.rating === 5);
    expect(lists.byId.get(HOBBIT.id).readAt.getMonth()).toBe(2);

    // relendo: "lendo agora" sem perder nada
    await setBookStatus(alice.uid, lists.byId.get(HOBBIT.id), { reading: true }, lists.byId.get(HOBBIT.id));
    lists = await watcher.until((l) => l.reading.length === 1);
    hobbit = lists.byId.get(HOBBIT.id);
    expect(hobbit).toMatchObject({ reading: true, read: true, rating: 5, notes: 'Releia no Natal.' });
    expect(hobbit.readAt.getMonth()).toBe(2);

    // desmarcou "lido": a data some; marcou de novo: data de hoje e sai de "lendo agora"
    await setBookStatus(alice.uid, hobbit, { read: false }, hobbit);
    lists = await watcher.until((l) => l.byId.get(HOBBIT.id)?.read === false);
    expect(lists.byId.get(HOBBIT.id).readAt).toBeNull();
    await setBookStatus(alice.uid, lists.byId.get(HOBBIT.id), { read: true }, lists.byId.get(HOBBIT.id));
    lists = await watcher.until((l) => l.byId.get(HOBBIT.id)?.read === true && l.byId.get(HOBBIT.id)?.readAt);
    hobbit = lists.byId.get(HOBBIT.id);
    expect(hobbit.reading).toBe(false);
    expect(hobbit.readAt.getFullYear()).toBe(new Date().getFullYear());
    expect(hobbit).toMatchObject({ rating: 5, notes: 'Releia no Natal.' });

    // nota inválida vira "sem nota"; anotação grande é cortada
    await updateBookNotes(alice.uid, HOBBIT.id, { rating: 9, notes: 'x'.repeat(5000) });
    lists = await watcher.until((l) => l.byId.get(HOBBIT.id)?.rating === null);
    expect(lists.byId.get(HOBBIT.id).notes).toHaveLength(3000);
  });

  it('livro adicionado à mão', async () => {
    const manual = { id: 'mn:Ab3dEf6hJk7mNp9q', title: 'Caderno de receitas da vó', authors: ['Dona Lurdes'], coverId: null };
    await setBookStatus(alice.uid, manual, { owned: true }, null);
    const lists = await watcher.until((l) => l.byId.has(manual.id));
    expect(lists.byId.get(manual.id)).toMatchObject({ title: 'Caderno de receitas da vó', owned: true, coverId: null });
    await removeBook(alice.uid, manual.id);
    await watcher.until((l) => !l.byId.has(manual.id));
  });

  it('meta de leitura do ano no perfil', async () => {
    const seen = [];
    const stop = watchProfile(alice.uid, (p) => seen.push(p));
    await saveReadingGoal(alice.uid, 24, 2026);
    await expect.poll(() => seen.at(-1)).toMatchObject({ goal: 24, goalYear: 2026, shareId: null });
    await saveReadingGoal(alice.uid, null);
    await expect.poll(() => seen.at(-1)).toMatchObject({ goal: null, goalYear: null });
    stop();
  });

  it('traduções guardadas na conta', async () => {
    const store = translationStore(alice.uid);
    expect(await store.get(HOBBIT.id)).toBeNull();
    await store.set(HOBBIT.id, { source: 'abc', text: 'Bilbo era um hobbit.', from: 'en' });
    expect(await store.get(HOBBIT.id)).toMatchObject({ source: 'abc', text: 'Bilbo era um hobbit.', from: 'en' });
  });

  it('lista de presentes: cria o link, acompanha os desejos e desativa', async () => {
    const wishlist = [{ ...TORTO_ARADO, notes: 'segredo', rating: 4 }];
    const shareId = await enableSharing(alice.uid, 'Alice', wishlist);
    expect(shareId).toMatch(/^[A-Za-z0-9]{20}$/);

    let shared = await getShare(shareId);
    expect(shared.name).toBe('Alice');
    expect(shared.books).toEqual([
      { id: TORTO_ARADO.id, title: 'Torto Arado', authors: ['Itamar Vieira Junior'], coverId: 12369648, coverUrl: null },
    ]);

    await syncShare(alice.uid, shareId, 'Alice', [...wishlist, HOBBIT]);
    shared = await getShare(shareId);
    expect(shared.books.map((b) => b.id)).toEqual([TORTO_ARADO.id, HOBBIT.id]);

    // quem recebe o link não precisa estar logado
    await signOut(auth);
    expect((await getShare(shareId)).books).toHaveLength(2);
    alice = await loginAs('alice-google-id', 'alice@example.com');
    watcher.stop(); // sair da conta encerra o acompanhamento da lista: começa outro
    watcher = watch(alice.uid);

    await disableSharing(alice.uid, shareId);
    expect(await getShare(shareId)).toBeNull();
  });

  it('remover livro', async () => {
    await removeBook(alice.uid, HOBBIT.id);
    const lists = await watcher.until((l) => l.all.length === 0);
    expect(lists.all).toEqual([]);
  });
});

describe('outra pessoa', () => {
  it('não lê a lista da primeira e tem a própria lista separada', async () => {
    const alice = await loginAs('alice-google-id', 'alice@example.com');
    await markOwned(alice.uid, TORTO_ARADO);
    await signOut(auth);

    const bob = await loginAs('bob-google-id', 'bob@example.com');
    expect(bob.uid).not.toBe(alice.uid);

    await expect(getDoc(doc(db, 'users', alice.uid, 'books', TORTO_ARADO.id))).rejects.toMatchObject({
      code: 'permission-denied',
    });
    await expect(markRead(alice.uid, TORTO_ARADO)).rejects.toMatchObject({ code: 'permission-denied' });

    const bobWatcher = watch(bob.uid);
    const lists = await bobWatcher.until(() => true);
    expect(lists.all).toEqual([]);
    bobWatcher.stop();
    await signOut(auth);
  });
});
