import { useCallback, useEffect, useRef, useState } from 'react';
import { searchBooks } from '../services/openLibrary.js';

const PAGE_SIZE = 24;
const IDLE = { status: 'idle', books: [], total: 0, page: 0, error: null };

function useDebounced(value, delay) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

/**
 * Busca na Open Library enquanto a pessoa digita (espera 400 ms parar de digitar)
 * e cancela a busca anterior quando os filtros mudam.
 *
 * status: 'idle' (nada para buscar) | 'loading' | 'done' | 'loadingMore' | 'error'
 */
export function useBookSearch({ query, subject, sort, portugueseOnly }) {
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
    searchBooks({
      query: debouncedQuery,
      subject,
      sort: sort ?? undefined,
      portugueseOnly,
      page: 1,
      limit: PAGE_SIZE,
      signal: controller.signal,
    })
      .then((r) => setState({ status: 'done', books: r.books, total: r.total, page: 1, error: null }))
      .catch((error) => {
        if (error.name !== 'AbortError') setState({ ...IDLE, status: 'error', error });
      });
    return () => controller.abort();
  }, [debouncedQuery, subject, sort, portugueseOnly, hasInput, attempt]);

  const loadMore = useCallback(() => {
    if (state.status !== 'done') return;
    const controller = new AbortController();
    moreController.current = controller;
    const nextPage = state.page + 1;
    setState((s) => ({ ...s, status: 'loadingMore' }));
    searchBooks({
      query: debouncedQuery,
      subject,
      sort: sort ?? undefined,
      portugueseOnly,
      page: nextPage,
      limit: PAGE_SIZE,
      signal: controller.signal,
    })
      .then((r) =>
        setState((s) => {
          // a Open Library às vezes repete obras entre páginas
          const seen = new Set(s.books.map((b) => b.id));
          const fresh = r.books.filter((b) => !seen.has(b.id));
          return { ...s, status: 'done', books: [...s.books, ...fresh], page: nextPage };
        }),
      )
      .catch((error) => {
        if (error.name !== 'AbortError') setState((s) => ({ ...s, status: 'done', moreError: error }));
      });
  }, [state.status, state.page, debouncedQuery, subject, sort, portugueseOnly]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const typing = query.trim() !== debouncedQuery;
  const hasMore = state.page > 0 && state.page * PAGE_SIZE < state.total;

  return { ...state, typing, hasMore, loadMore, retry };
}
