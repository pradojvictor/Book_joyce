// Lista de livros de cada pessoa no Firestore: users/{uid}/books/{bookId}
//
// Um documento por livro, com o ID da Open Library como nome do documento
// ("ol:OL27482W") e um resumo pequeno (título, autores, capa) mais o status.

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  setDoc,
} from 'firebase/firestore';
import { db } from '../config/firebase.js';
import { bookSnapshot, groupBooks, nextStatus } from './bookStatus.js';

const booksCollection = (uid) => collection(db, 'users', uid, 'books');
const bookRef = (uid, bookId) => doc(db, 'users', uid, 'books', bookId);

/**
 * Acompanha a lista da pessoa em tempo real (mudanças feitas no celular
 * aparecem no computador na hora, e vice-versa).
 *
 * @param {string} uid
 * @param {(lists: ReturnType<typeof groupBooks>) => void} onChange
 * @param {(error: Error) => void} [onError]
 * @returns {() => void} chame para parar de ouvir (ex.: ao sair da conta)
 */
export function watchMyBooks(uid, onChange, onError = console.error) {
  return onSnapshot(
    booksCollection(uid),
    (snapshot) => {
      const books = snapshot.docs.map((d) => {
        // 'estimate': enquanto a escrita não chega ao servidor, usa a hora local
        const data = d.data({ serverTimestamps: 'estimate' });
        return {
          id: d.id,
          ...data,
          addedAt: data.addedAt?.toDate() ?? null,
          updatedAt: data.updatedAt?.toDate() ?? null,
        };
      });
      onChange(groupBooks(books));
    },
    onError,
  );
}

/**
 * Muda o status de um livro. Cria o documento se for novo e apaga
 * se ele não ficar em nenhuma lista.
 *
 * @param {string} uid
 * @param {{ id: string, title: string, authors?: string[], coverId?: number|null, coverUrl?: string|null,
 *          editionKey?: string|null }} book
 *        livro da busca (searchAll) ou da própria lista (watchMyBooks)
 * @param {Partial<import('./bookStatus.js').Status>} patch ex.: { read: true }
 * @param {object|null} [current] estado atual, se já estiver em mãos (ex.: da lista do
 *        watchMyBooks; null = livro ainda não está em nenhuma lista). Evita uma ida ao
 *        servidor, então a tela responde na hora e funciona offline.
 */
export async function setBookStatus(uid, book, patch, current) {
  const ref = bookRef(uid, book.id);
  if (current === undefined) {
    const snap = await getDoc(ref);
    current = snap.exists() ? snap.data() : null;
  }
  const status = nextStatus(current, patch);

  if (!status) {
    if (current) await deleteDoc(ref);
    return null;
  }

  const snapshot = bookSnapshot(book);
  // a capa do Google às vezes só vem numa busca: não perde a que já estava salva
  if (!snapshot.coverUrl && current?.coverUrl) snapshot.coverUrl = current.coverUrl;

  await setDoc(ref, {
    ...snapshot,
    ...status,
    // tirou de tudo e pôs de volta (ex.: no modo Editar): mantém a data em que tinha entrado
    addedAt: current?.addedAt ?? (validDate(book.addedAt) ? Timestamp.fromDate(book.addedAt) : serverTimestamp()),
    updatedAt: serverTimestamp(),
  });
  return status;
}

export const addToWishlist = (uid, book) => setBookStatus(uid, book, { wishlist: true });
export const removeFromWishlist = (uid, book) => setBookStatus(uid, book, { wishlist: false });
export const markOwned = (uid, book, owned = true) => setBookStatus(uid, book, { owned });
export const markRead = (uid, book, read = true) => setBookStatus(uid, book, { read });

/** Tira o livro de todas as listas. */
export function removeBook(uid, bookId) {
  return deleteDoc(bookRef(uid, bookId));
}

function validDate(value) {
  return value instanceof Date && !Number.isNaN(value.getTime());
}
