// Regras de estado de um livro na lista, sem Firebase (dá para testar sozinho).

import { bookKeys } from '../lib/bookKeys.js';
//
//   owned    adquirido: aparece na Home (minha biblioteca)
//   read     lido: na Home fica colorido; não lido fica cinza
//   wishlist lista de desejos
//   reading  lendo agora: aparece em destaque no topo da Home
//
// "read" e "reading" são independentes de ter o livro (dá para ler um emprestado).
// "owned" e "wishlist" se excluem: comprou, sai da lista de desejos.
// Marcou como lido: sai de "lendo agora" (terminou). Reler um livro lido pode: lido + lendo.

export const FLAGS = /** @type {const} */ (['owned', 'read', 'wishlist', 'reading']);

/**
 * @typedef {{ owned: boolean, read: boolean, wishlist: boolean, reading: boolean }} Status
 */

/**
 * Calcula o novo estado a partir do atual e da mudança pedida.
 * @param {Partial<Status> | null | undefined} current estado salvo (ou nada, se o livro é novo)
 * @param {Partial<Status>} patch ex.: { owned: true }
 * @returns {Status | null} null quando o livro não está em mais nenhuma lista (deve ser apagado)
 */
export function nextStatus(current, patch) {
  const unknown = Object.keys(patch).filter((k) => !FLAGS.includes(k));
  if (unknown.length) {
    throw new Error(`Campo de status desconhecido: ${unknown.join(', ')}`);
  }

  const next = {
    owned: Boolean(current?.owned),
    read: Boolean(current?.read),
    wishlist: Boolean(current?.wishlist),
    reading: Boolean(current?.reading),
  };
  for (const flag of FLAGS) {
    if (flag in patch) next[flag] = Boolean(patch[flag]);
  }
  if (patch.owned === true) next.wishlist = false;
  if (patch.wishlist === true) next.owned = false;
  if (patch.read === true) next.reading = false;

  return next.owned || next.read || next.wishlist || next.reading ? next : null;
}

/**
 * O pouco que guardamos de cada livro, além do ID, para a Home abrir
 * com uma única leitura no Firestore (sem chamar a API para cada livro).
 * Aceita tanto um livro da busca quanto um já salvo.
 */
export function bookSnapshot(book) {
  return {
    title: String(book.title ?? '').slice(0, 500) || 'Sem título',
    authors: (book.authors ?? []).slice(0, 10).map((a) => String(a).slice(0, 200)),
    coverId: Number.isInteger(book.coverId) && book.coverId > 0 ? book.coverId : null,
    coverUrl: validCoverUrl(book.coverUrl),
    editionKey: book.editionKey ?? null,
  };
}

// Só capa do Google Books (a da Open Library vai pelo coverId).
function validCoverUrl(url) {
  return typeof url === 'string' && url.length <= 300 && /^https:\/\/books\.google\.com\/books\/\S+$/.test(url)
    ? url
    : null;
}

/**
 * Separa a lista salva nas abas do site, mais recentes primeiro.
 * @template {{ id: string, owned: boolean, read: boolean, wishlist: boolean, addedAt?: Date | null }} T
 * @param {T[]} books
 */
export function groupBooks(books) {
  const sorted = [...books].sort((a, b) => time(b.addedAt) - time(a.addedAt));
  return {
    all: sorted,
    library: sorted.filter((b) => b.owned), //    Home
    wishlist: sorted.filter((b) => b.wishlist), // Lista de desejos
    read: sorted.filter((b) => b.read),
    reading: sorted.filter((b) => b.reading), // Lendo agora
    byId: new Map(sorted.map((b) => [b.id, b])), // para a busca mostrar "já está na biblioteca"
    byKey: keyIndex(sorted), // o mesmo livro vindo de outra fonte (título + sobrenome do autor)
  };
}

// Se houver dois registros do mesmo livro, vale o mais antigo.
function keyIndex(sortedNewestFirst) {
  const index = new Map();
  for (const book of [...sortedNewestFirst].reverse()) {
    for (const key of bookKeys(book)) if (!index.has(key)) index.set(key, book);
  }
  return index;
}

/**
 * O livro já salvo que corresponde a este: pelo ID ou, se veio de outra fonte
 * (Open Library × Google Books), pelo título + autor. Assim "Tenho" aparece marcado
 * nas duas versões e marcar de novo não cria um segundo registro.
 * @returns {object | null}
 */
export function findSaved(lists, book) {
  if (!book) return null;
  const byId = lists.byId.get(book.id);
  if (byId) return byId;
  for (const key of bookKeys(book)) {
    const found = lists.byKey?.get(key);
    if (found) return found;
  }
  return null;
}

function time(date) {
  const ms = date instanceof Date ? date.getTime() : NaN;
  return Number.isNaN(ms) ? 0 : ms;
}
