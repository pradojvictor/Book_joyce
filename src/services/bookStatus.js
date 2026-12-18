// Regras de estado de um livro na lista, sem Firebase (dá para testar sozinho).
//
//   owned    adquirido: aparece na Home (minha biblioteca)
//   read     lido: na Home fica colorido; não lido fica cinza
//   wishlist lista de desejos
//
// "read" é independente (dá para ler um livro emprestado).
// "owned" e "wishlist" se excluem: comprou, sai da lista de desejos.

export const FLAGS = /** @type {const} */ (['owned', 'read', 'wishlist']);

/**
 * @typedef {{ owned: boolean, read: boolean, wishlist: boolean }} Status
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
  };
  for (const flag of FLAGS) {
    if (flag in patch) next[flag] = Boolean(patch[flag]);
  }
  if (patch.owned === true) next.wishlist = false;
  if (patch.wishlist === true) next.owned = false;

  return next.owned || next.read || next.wishlist ? next : null;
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
    byId: new Map(sorted.map((b) => [b.id, b])), // para a busca mostrar "já está na biblioteca"
  };
}

function time(date) {
  const ms = date instanceof Date ? date.getTime() : NaN;
  return Number.isNaN(ms) ? 0 : ms;
}
