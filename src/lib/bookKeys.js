// Reconhecer o mesmo livro vindo de fontes diferentes (Open Library, Google Books)
// e procurar livros por texto, sem ligar para acentos e maiúsculas.

/** "Árvore, Sêca!" → "arvore seca" */
export function normalize(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Chaves para reconhecer o mesmo livro nas duas APIs: título (sem subtítulo) + sobrenome do autor.
 * Usa o título em português e o original.
 */
export function bookKeys(book) {
  const surname = normalize((book.authors?.[0] ?? '').trim().split(/\s+/).pop());
  const titles = new Set(
    [book.title, book.originalTitle].filter(Boolean).map((t) => normalize(t.split(/[:(]|\s[-–—]\s/)[0])),
  );
  return [...titles].filter(Boolean).map((t) => `${t}|${surname}`);
}
