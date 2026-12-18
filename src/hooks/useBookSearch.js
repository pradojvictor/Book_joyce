import { useCallback, useEffect, useRef, useState } from 'react';
import { bookKeys, searchAll, searchWithFallback } from '../services/books.js';

const PAGE_SIZE = 24;
const IDLE = {
  status: 'idle',
  books: [],
  total: 0,
  approximate: false,
  page: 0,
  more: { ol: false, gb: false },
  scope: 'pt', // 'pt' só português | 'all' outros idiomas também
  fallback: false, // não achou nada em português e buscou em outros idiomas sozinho
  error: null,
};

function useDebounced(value, delay) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

/**
 * Busca na Open Library e no Google Books enquanto a pessoa digita (espera 400 ms parar de digitar)
 * e cancela a busca anterior quando os filtros mudam. Sem "outros idiomas", busca só em português;
 * se a busca digitada não achar nada, tenta sozinha em outros idiomas (inglês primeiro).
 *
 * status: 'idle' (nada para buscar) | 'loading' | 'done' | 'loadingMore' | 'error'
 */
export function useBookSearch({ query, subject, sort, otherLanguages }) {
  const debouncedQuery = useDebounced(query.trim(), 400);
  const [state, setState] = useState(IDLE);
  const [attempt, setAttempt] = useState(0);
  const moreController = useRef(null);

  const hasInput = Boolean(debouncedQuery || subject);

  useEffect(() => {
    moreController.current?.abort();
    if (!hasInput) {
      setState(IDLE);
      return undefined;
    }
    const controller = new AbortController();
    setState({ ...IDLE, status: 'loading' });
    searchWithFallback({
      query: debouncedQuery,
      subject,
      sort: sort ?? undefined,
      otherLanguages,
      page: 1,
      limit: PAGE_SIZE,
      signal: controller.signal,
    })
      .then((r) => setState({ status: 'done', ...r, books: unique(r.books, []), page: 1, error: null }))
      .catch((error) => {
        if (error.name !== 'AbortError') setState({ ...IDLE, status: 'error', error });
      });
    return () => controller.abort();
  }, [debouncedQuery, subject, sort, otherLanguages, hasInput, attempt]);

  const loadMore = useCallback(() => {
    if (state.status !== 'done') return;
    const controller = new AbortController();
    moreController.current = controller;
    const nextPage = state.page + 1;
    setState((s) => ({ ...s, status: 'loadingMore' }));
    searchAll({
      query: debouncedQuery,
      subject,
      sort: sort ?? undefined,
      portugueseOnly: state.scope === 'pt', // continua nos mesmos idiomas da primeira página
      page: nextPage,
      limit: PAGE_SIZE,
      sources: state.more, // só pede mais de quem ainda tem
      signal: controller.signal,
    })
      .then((r) =>
        setState((s) => ({
          ...s,
          status: 'done',
          books: [...s.books, ...unique(r.books, s.books)],
          page: nextPage,
          more: r.more,
          moreError: null,
        })),
      )
      .catch((error) => {
        if (error.name !== 'AbortError') setState((s) => ({ ...s, status: 'done', moreError: error }));
      });
  }, [state.status, state.page, state.more, state.scope, debouncedQuery, subject, sort]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const typing = query.trim() !== debouncedQuery;
  const hasMore = state.page > 0 && (state.more.ol || state.more.gb);

  return { ...state, typing, hasMore, loadMore, retry };
}

// As APIs às vezes repetem livros entre páginas (ou o mesmo livro aparece nas duas).
function unique(fresh, shown) {
  const ids = new Set(shown.map((b) => b.id));
  const keys = new Set(shown.flatMap(bookKeys));
  return fresh.filter((b) => {
    if (ids.has(b.id) || bookKeys(b).some((k) => keys.has(k))) return false;
    ids.add(b.id);
    bookKeys(b).forEach((k) => keys.add(k));
    return true;
  });
}
