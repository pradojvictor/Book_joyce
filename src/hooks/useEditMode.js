import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '../components/Toasts.jsx';
import { plural } from '../lib/text.js';

/**
 * Modo "Editar": caixinhas Quero / Tenho / Já li em cada livro, que salvam na hora.
 *
 * Enquanto edita, a lista na tela fica parada: um livro desmarcado de "Tenho" continua
 * aparecendo (esmaecido) para dar para voltar atrás. Ao concluir, a lista se arruma
 * e um aviso só diz quantos livros mudaram.
 *
 * @param {object[]} books livros mostrados fora da edição
 * @param {{ hidden?: boolean, resetKey?: unknown }} options
 *        hidden: a aba saiu da tela (conclui a edição); resetKey: mudou o filtro (recarrega a lista parada)
 */
export function useEditMode(books, { hidden = false, resetKey } = {}) {
  const toast = useToast();
  const [ids, setIds] = useState(null); // null = fora da edição
  const known = useRef(new Map()); // último dado de cada livro (mesmo depois que sai da lista)
  const changed = useRef(new Set());
  for (const book of books) known.current.set(book.id, book);

  const editing = ids !== null;
  const booksRef = useRef(books);
  booksRef.current = books;

  const start = useCallback(() => {
    changed.current = new Set();
    setIds(booksRef.current.map((b) => b.id));
  }, []);

  const finish = useCallback(() => {
    setIds(null);
    const n = changed.current.size;
    changed.current = new Set();
    if (n) toast(`${plural(n, 'livro atualizado', 'livros atualizados')}`);
  }, [toast]);

  const markChanged = useCallback((id) => changed.current.add(id), []);

  // Trocou o filtro no meio da edição: passa a editar os livros do filtro novo.
  useEffect(() => {
    setIds((current) => (current === null ? null : booksRef.current.map((b) => b.id)));
  }, [resetKey]);

  // Saiu da aba ou apertou Esc: conclui.
  useEffect(() => {
    if (hidden && editing) finish();
  }, [hidden, editing, finish]);

  useEffect(() => {
    if (!editing) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) finish();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [editing, finish]);

  const shown = editing ? ids.map((id) => known.current.get(id)).filter(Boolean) : books;
  return { editing, shown, start, finish, markChanged };
}
