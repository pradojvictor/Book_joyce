import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { groupBooks, nextStatus } from '../services/bookStatus.js';
import {
  removeBook,
  saveReadingGoal,
  setBookStatus,
  updateBookNotes,
  watchMyBooks,
  watchProfile,
} from '../services/library.js';
import { disableSharing, enableSharing, shareSignature, syncShare } from '../services/share.js';
import { translationStore } from '../services/translationStore.js';
import { firstName, statusMessage } from '../lib/text.js';
import { useToast } from './Toasts.jsx';

const EMPTY = groupBooks([]);
const LibraryContext = createContext(null);

/**
 * Lista da pessoa logada, em tempo real, e as ações para mudar o status dos livros.
 * As mudanças aparecem na tela na hora (antes mesmo de chegar ao servidor).
 */
export function LibraryProvider({ user, children }) {
  const toast = useToast();
  const [state, setState] = useState({ lists: EMPTY, loading: true, error: null, synced: false });
  const [profile, setProfile] = useState({ goal: null, goalYear: null, shareId: null, loaded: false });

  useEffect(() => {
    setState({ lists: EMPTY, loading: true, error: null, synced: false });
    return watchMyBooks(
      user.uid,
      // synced: já chegou a lista do servidor ao menos uma vez nesta visita (não só a do cache)
      (lists, { fromCache }) => setState((s) => ({ lists, loading: false, error: null, synced: s.synced || !fromCache })),
      (error) => {
        console.error(error);
        setState((s) => ({ ...s, loading: false, error }));
      },
    );
  }, [user.uid]);

  useEffect(
    () =>
      watchProfile(
        user.uid,
        (p) => setProfile({ ...p, loaded: true }),
        (error) => console.error(error),
      ),
    [user.uid],
  );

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

  // nota, anotações e data em que terminou (o livro já está em alguma lista)
  const annotate = useCallback(
    (book, patch) =>
      updateBookNotes(user.uid, book.id, patch).catch((error) => {
        console.error(error);
        toast('Não deu para salvar. Tente de novo.', 'error');
        throw error;
      }),
    [user.uid, toast],
  );

  const saveGoal = useCallback(
    (goal) =>
      saveReadingGoal(user.uid, goal).catch((error) => {
        console.error(error);
        toast('Não deu para salvar a meta. Tente de novo.', 'error');
      }),
    [user.uid, toast],
  );

  // Lista de presentes: a cópia pública acompanha a lista de desejos.
  const name = firstName(user);
  const wishlistRef = useRef(state.lists.wishlist);
  wishlistRef.current = state.lists.wishlist;
  const lastShared = useRef(null);

  const share = useMemo(
    () => ({
      enable: async () => {
        const id = await enableSharing(user.uid, name, wishlistRef.current);
        lastShared.current = shareSignature(name, wishlistRef.current);
        return id;
      },
      disable: (shareId) => disableSharing(user.uid, shareId),
    }),
    [user.uid, name],
  );

  useEffect(() => {
    if (!profile.shareId || !state.synced) return undefined;
    const signature = shareSignature(name, state.lists.wishlist);
    if (signature === lastShared.current) return undefined;
    const timer = setTimeout(() => {
      lastShared.current = signature;
      syncShare(user.uid, profile.shareId, name, state.lists.wishlist).catch((error) => {
        lastShared.current = null;
        console.error('Não deu para atualizar a lista de presentes:', error);
      });
    }, 1200);
    return () => clearTimeout(timer);
  }, [profile.shareId, state.synced, state.lists.wishlist, name, user.uid]);

  const translations = useMemo(() => translationStore(user.uid), [user.uid]);

  const value = useMemo(
    () => ({ user, ...state, update, remove, annotate, profile, saveGoal, share, translations }),
    [user, state, update, remove, annotate, profile, saveGoal, share, translations],
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

/**
 * { user, lists: { all, library, wishlist, read, reading, byId, byKey }, loading, error,
 *   update, remove, annotate, profile, saveGoal, share, translations }
 */
export function useLibrary() {
  const value = useContext(LibraryContext);
  if (!value) throw new Error('useLibrary precisa estar dentro de <LibraryProvider>');
  return value;
}
