// Lista de presentes: um link só de leitura com a lista de desejos.
//
// shares/{shareId} guarda uma cópia pública do que a família precisa ver
// (título, autor, capa) e o primeiro nome. A biblioteca, as notas e o e-mail
// não vão para lá. O shareId é aleatório (20 letras e números) e fica no perfil.
// Desativar apaga a cópia: o link antigo para de funcionar.

import { doc, getDoc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../config/firebase.js';
import { randomId } from './library.js';

export const SHARE_ID = /^[A-Za-z0-9]{20}$/;
const MAX_BOOKS = 300;

const shareRef = (shareId) => doc(db, 'shares', shareId);
const profileRef = (uid) => doc(db, 'users', uid);

export function shareUrl(shareId, origin = window.location.origin) {
  return `${origin}/#/presentes/${shareId}`;
}

/** O ID da lista de presentes no endereço (#/presentes/{id}), ou null. */
export function shareIdFromHash(hash = window.location.hash) {
  const id = hash.match(/^#\/presentes\/([A-Za-z0-9]+)\/?$/)?.[1];
  return id && SHARE_ID.test(id) ? id : null;
}

/** Só o que a família vê de cada livro. */
export function publicBooks(wishlist) {
  return wishlist.slice(0, MAX_BOOKS).map((b) => ({
    id: b.id,
    title: String(b.title ?? '').slice(0, 300),
    authors: (b.authors ?? []).slice(0, 5).map((a) => String(a).slice(0, 120)),
    coverId: Number.isInteger(b.coverId) ? b.coverId : null,
    coverUrl: typeof b.coverUrl === 'string' ? b.coverUrl : null,
  }));
}

function shareData(uid, name, wishlist) {
  return {
    owner: uid,
    name: String(name ?? '').slice(0, 60),
    books: publicBooks(wishlist),
    updatedAt: serverTimestamp(),
  };
}

/** Para saber se a cópia pública precisa ser atualizada. */
export function shareSignature(name, wishlist) {
  return JSON.stringify([name, publicBooks(wishlist)]);
}

/** Cria o link. Devolve o shareId. */
export async function enableSharing(uid, name, wishlist) {
  const shareId = randomId(20);
  const batch = writeBatch(db);
  batch.set(shareRef(shareId), shareData(uid, name, wishlist));
  batch.set(profileRef(uid), { shareId, updatedAt: serverTimestamp() }, { merge: true });
  await batch.commit();
  return shareId;
}

/** Desativa o link (a cópia pública é apagada). */
export async function disableSharing(uid, shareId) {
  const batch = writeBatch(db);
  batch.delete(shareRef(shareId));
  batch.set(profileRef(uid), { shareId: null, updatedAt: serverTimestamp() }, { merge: true });
  await batch.commit();
}

/** Atualiza a cópia pública com a lista de desejos de agora. */
export function syncShare(uid, shareId, name, wishlist) {
  return setDoc(shareRef(shareId), shareData(uid, name, wishlist));
}

/**
 * A lista de presentes de um link (não precisa estar logado).
 * @returns {Promise<{ name: string, books: object[], updatedAt: Date|null } | null>} null se o link não existe mais
 */
export async function getShare(shareId) {
  if (!SHARE_ID.test(shareId)) return null;
  const snap = await getDoc(shareRef(shareId));
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    name: data.name ?? '',
    books: Array.isArray(data.books) ? data.books : [],
    updatedAt: data.updatedAt?.toDate?.() ?? null,
  };
}
