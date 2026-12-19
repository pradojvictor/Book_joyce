// Lista de livros de cada pessoa no Firestore: users/{uid}/books/{bookId}
//
// Um documento por livro, com o ID da fonte como nome do documento
// ("ol:OL27482W", "gb:zyTCAlFPjgYC" ou "mn:…" para livro adicionado à mão)
// e um resumo pequeno (título, autores, capa), o status e o que a pessoa anotou.

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../config/firebase.js';
import { bookSnapshot, groupBooks, nextStatus } from './bookStatus.js';

const booksCollection = (uid) => collection(db, 'users', uid, 'books');
const bookRef = (uid, bookId) => doc(db, 'users', uid, 'books', bookId);

export const MAX_NOTES = 3000;

/**
 * Acompanha a lista da pessoa em tempo real (mudanças feitas no celular
 * aparecem no computador na hora, e vice-versa).
 *
 * @param {string} uid
 * @param {(lists: ReturnType<typeof groupBooks>, meta: { fromCache: boolean }) => void} onChange
 * @param {(error: Error) => void} [onError]
 * @returns {() => void} chame para parar de ouvir (ex.: ao sair da conta)
 */
export function watchMyBooks(uid, onChange, onError = console.error) {
  return onSnapshot(
    booksCollection(uid),
    // avisa também quando os dados do cache passam a ser os do servidor (fromCache)
    { includeMetadataChanges: true },
    (snapshot) => {
      const books = snapshot.docs.map((d) => {
        // 'estimate': enquanto a escrita não chega ao servidor, usa a hora local
        const data = d.data({ serverTimestamps: 'estimate' });
        return {
          id: d.id,
          ...data,
          addedAt: data.addedAt?.toDate() ?? null,
          updatedAt: data.updatedAt?.toDate() ?? null,
          readAt: data.readAt?.toDate() ?? null,
        };
      });
      onChange(groupBooks(books), { fromCache: snapshot.metadata.fromCache });
    },
    onError,
  );
}

/**
 * Muda o status de um livro. Cria o documento se for novo e apaga
 * se ele não ficar em nenhuma lista. Nota e anotações ficam como estavam.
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

  const data = {
    ...snapshot,
    ...status,
    // tirou de tudo e pôs de volta (ex.: no modo Editar): mantém a data em que tinha entrado
    addedAt: current?.addedAt ?? (validDate(book.addedAt) ? Timestamp.fromDate(book.addedAt) : serverTimestamp()),
    updatedAt: serverTimestamp(),
  };
  // data em que terminou (para a meta do ano): marca ao virar "lido", some ao desmarcar
  if (status.read && !current?.read) data.readAt = serverTimestamp();
  if (!status.read && current?.read) data.readAt = null;

  // merge: nota, anotações e data de leitura que já estavam continuam
  await setDoc(ref, data, { merge: true });
  return status;
}

/**
 * Nota (1 a 5 estrelas), anotações e data em que terminou de ler.
 * Só para livro que já está em alguma lista.
 * @param {string} uid
 * @param {string} bookId
 * @param {{ rating?: number|null, notes?: string, readAt?: Date|null }} patch
 */
export function updateBookNotes(uid, bookId, patch) {
  return updateDoc(bookRef(uid, bookId), { ...cleanNotes(patch), updatedAt: serverTimestamp() });
}

/** Valida e arruma o que vai para o banco (as regras do Firestore conferem de novo). */
export function cleanNotes(patch) {
  const out = {};
  if ('rating' in patch) {
    const r = patch.rating;
    out.rating = Number.isInteger(r) && r >= 1 && r <= 5 ? r : null;
  }
  if ('notes' in patch) out.notes = String(patch.notes ?? '').slice(0, MAX_NOTES);
  if ('readAt' in patch) out.readAt = validDate(patch.readAt) ? Timestamp.fromDate(patch.readAt) : null;
  return out;
}

export const addToWishlist = (uid, book) => setBookStatus(uid, book, { wishlist: true });
export const removeFromWishlist = (uid, book) => setBookStatus(uid, book, { wishlist: false });
export const markOwned = (uid, book, owned = true) => setBookStatus(uid, book, { owned });
export const markRead = (uid, book, read = true) => setBookStatus(uid, book, { read });

/** Tira o livro de todas as listas. */
export function removeBook(uid, bookId) {
  return deleteDoc(bookRef(uid, bookId));
}

/** ID para um livro adicionado à mão: "mn:" + 16 letras e números aleatórios. */
export function newManualBookId() {
  return `mn:${randomId(16)}`;
}

export function randomId(length) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

// ---------- perfil: users/{uid} (meta de leitura do ano e link da lista de presentes) ----------

const profileRef = (uid) => doc(db, 'users', uid);

/**
 * @param {string} uid
 * @param {(profile: { goal: number|null, goalYear: number|null, shareId: string|null }) => void} onChange
 */
export function watchProfile(uid, onChange, onError = console.error) {
  return onSnapshot(
    profileRef(uid),
    (snap) => {
      const data = snap.data() ?? {};
      onChange({
        goal: Number.isInteger(data.goal) ? data.goal : null,
        goalYear: Number.isInteger(data.goalYear) ? data.goalYear : null,
        shareId: typeof data.shareId === 'string' ? data.shareId : null,
      });
    },
    onError,
  );
}

/** Meta de leitura do ano (quantos livros). null apaga a meta. */
export function saveReadingGoal(uid, goal, year = new Date().getFullYear()) {
  const valid = Number.isInteger(goal) && goal >= 1 && goal <= 1000;
  return setDoc(
    profileRef(uid),
    { goal: valid ? goal : null, goalYear: valid ? year : null, updatedAt: serverTimestamp() },
    { merge: true },
  );
}

function validDate(value) {
  return value instanceof Date && !Number.isNaN(value.getTime());
}
