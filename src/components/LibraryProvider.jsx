import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { groupBooks, nextStatus } from '../services/bookStatus.js';
import { removeBook, setBookStatus, watchMyBooks } from '../services/library.js';
import { statusMessage } from '../lib/text.js';
import { useToast } from './Toasts.jsx';

const EMPTY = groupBooks([]);
const LibraryContext = createContext(null);

/**
 * Lista da pessoa logada, em tempo real, e as ações para mudar o status dos livros.
 * As mudanças aparecem na tela na hora (antes mesmo de chegar ao servidor).
 */
export function LibraryProvider({ user, children }) {
  const toast = useToast();
  const [state, setState] = useState({ lists: EMPTY, loading: true, error: null });

  useEffect(() => {
    setState({ lists: EMPTY, loading: true, error: null });
    return watchMyBooks(
      user.uid,
      (lists) => setState({ lists, loading: false, error: null }),
      (error) => {
        console.error(error);
        setState((s) => ({ ...s, loading: false, error }));
      },
    );
  }, [user.uid]);

  // Sempre o estado mais novo, sem recriar as funções a cada mudança.
  const listsRef = useRef(state.lists);
  listsRef.current = state.lists;

  // Escritas que ainda não voltaram do Firestore, por livro. Sem isso, dois cliques
  // rápidos no mesmo livro ("Tenho" e logo "Já li") partiriam do mesmo estado antigo
  // e o segundo apagaria o primeiro.
  const pending = useRef(new Map());
  const seq = useRef(0);

  const currentFor = useCallback(
    (id) => (pending.current.has(id) ? pending.current.get(id).doc : listsRef.current.byId.get(id) ?? null),
    [],
  );

  const track = useCallback((id, doc, write) => {
    const mine = ++seq.current;
    pending.current.set(id, { doc, seq: mine });
    return write.finally(() => {
      if (pending.current.get(id)?.seq === mine) pending.current.delete(id);
    });
  }, []);

  // quiet: sem aviso a cada clique (no modo de edição o aviso vem no fim, com o total)
  const update = useCallback(
    (book, patch, { quiet = false } = {}) => {
      const current = currentFor(book.id);
      const next = nextStatus(current, patch);
      if (!quiet) toast(statusMessage(book, patch, next));
      const doc = next ? { ...next, addedAt: current?.addedAt ?? null } : null;
      return track(book.id, doc, setBookStatus(user.uid, book, patch, current)).catch((error) => {
        console.error(error);
        toast(`Não deu para salvar “${book.title}”. Tente de novo.`, 'error');
      });
    },
    [user.uid, toast, currentFor, track],
  );

  const remove = useCallback(
    (book) => {
      toast(`“${book.title}” saiu das suas listas`);
      return track(book.id, null, removeBook(user.uid, book.id)).catch((error) => {
        console.error(error);
        toast(`Não deu para remover “${book.title}”. Tente de novo.`, 'error');
      });
    },
    [user.uid, toast, track],
  );

  const value = useMemo(
    () => ({ user, ...state, update, remove }),
    [user, state, update, remove],
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

/** { user, lists: { all, library, wishlist, read, byId }, loading, error, update, remove } */
export function useLibrary() {
  const value = useContext(LibraryContext);
  if (!value) throw new Error('useLibrary precisa estar dentro de <LibraryProvider>');
  return value;
}
