// Textos da interface que dependem de número ou de estado.

/** plural(1, 'livro', 'livros') -> "1 livro"; plural(3, ...) -> "3 livros" */
export function plural(count, one, many) {
  return `${count.toLocaleString('pt-BR')} ${count === 1 ? one : many}`;
}

export function firstName(user) {
  const name = user?.displayName?.trim();
  if (name) return name.split(/\s+/)[0];
  return user?.email?.split('@')[0] ?? '';
}

export function authorsText(authors) {
  if (!authors?.length) return 'Autor desconhecido';
  if (authors.length <= 2) return authors.join(' e ');
  return `${authors[0]} e outros`;
}

/**
 * Mensagem curta depois de mudar o status de um livro.
 * @param {{ title: string }} book
 * @param {Partial<{ owned: boolean, read: boolean, wishlist: boolean, reading: boolean }>} patch
 * @param {object|null} next estado novo (null = saiu de todas as listas)
 */
export function statusMessage(book, patch, next) {
  const t = `“${book.title}”`;
  if (!next) return `${t} saiu das suas listas`;
  if (patch.owned === true) return `${t} está na sua biblioteca`;
  if (patch.owned === false) return `${t} saiu da biblioteca`;
  if (patch.wishlist === true) return `${t} entrou na lista de desejos`;
  if (patch.wishlist === false) return `${t} saiu da lista de desejos`;
  if (patch.read === true) return `${t} marcado como lido`;
  if (patch.read === false) return `${t} marcado como não lido`;
  if (patch.reading === true) return `${t} está em “Lendo agora”`;
  if (patch.reading === false) return `${t} saiu de “Lendo agora”`;
  return `${t} atualizado`;
}

const AUTH_ERRORS = {
  'auth/popup-blocked':
    'O navegador bloqueou a janela de login. Permita pop-ups para este site e tente de novo.',
  'auth/unauthorized-domain':
    'Este endereço não está autorizado no Firebase (Authentication → Configurações → Domínios autorizados).',
  'auth/network-request-failed': 'Sem conexão com a internet. Confira e tente de novo.',
  'auth/operation-not-allowed': 'O login com Google não está ativado no Firebase.',
};

/** null quando a própria pessoa fechou a janela (não é erro). */
export function loginErrorMessage(error) {
  const code = error?.code;
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return null;
  return AUTH_ERRORS[code] ?? 'Não foi possível entrar. Tente de novo.';
}
