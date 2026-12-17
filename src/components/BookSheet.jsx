import { useEffect, useRef, useState } from 'react';
import { bookPageUrl, getBookDetails } from '../services/openLibrary.js';
import { authorsText } from '../lib/text.js';
import { BookCover } from './BookCover.jsx';
import { Icon } from './Icon.jsx';
import { useLibrary } from './LibraryProvider.jsx';
import { StatusButtons } from './StatusButtons.jsx';

// Sinopses já carregadas nesta visita (não busca de novo ao reabrir o livro).
const detailsCache = new Map();

function useBookDetails(id) {
  const [state, setState] = useState(() =>
    detailsCache.has(id) ? { status: 'done', data: detailsCache.get(id) } : { status: 'loading', data: null },
  );

  useEffect(() => {
    if (detailsCache.has(id)) {
      setState({ status: 'done', data: detailsCache.get(id) });
      return undefined;
    }
    const controller = new AbortController();
    setState({ status: 'loading', data: null });
    getBookDetails(id, { signal: controller.signal })
      .then((data) => {
        detailsCache.set(id, data);
        setState({ status: 'done', data });
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setState({ status: 'error', data: null });
      });
    return () => controller.abort();
  }, [id]);

  return state;
}

// As sinopses da Open Library às vezes trazem links em markdown e notas de fonte.
function cleanDescription(text) {
  return text
    .split(/\n-{3,}/)[0]
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*\[\d+\]:.*$/gm, '')
    .replace(/\(\[source\]\[\d+\]\)/gi, '')
    .trim();
}

function cleanSubjects(subjects) {
  return subjects.filter((s) => !s.includes(':') && s.length <= 40).slice(0, 6);
}

/** Ficha do livro em uma janela (no celular, sobe de baixo). */
export function BookSheet({ book, onClose }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (book && !dialog.open) dialog.showModal();
    if (!book && dialog.open) dialog.close();
  }, [book]);

  return (
    <dialog
      ref={dialogRef}
      className="sheet"
      aria-label={book?.title ?? 'Livro'}
      onClose={onClose}
      onClick={(e) => e.target === dialogRef.current && dialogRef.current.close()}
    >
      {book && <SheetContent key={book.id} book={book} close={() => dialogRef.current?.close()} />}
    </dialog>
  );
}

function SheetContent({ book, close }) {
  const { lists, remove } = useLibrary();
  const saved = lists.byId.get(book.id);
  const shown = saved ? { ...book, ...saved } : book;
  const details = useBookDetails(book.id);
  const [expanded, setExpanded] = useState(false);

  const originalTitle = shown.originalTitle || details.data?.title;
  const description = details.data?.description ? cleanDescription(details.data.description) : '';
  const long = description.length > 480;
  const subjects = details.data ? cleanSubjects(details.data.subjects) : [];

  return (
    <div className="sheet__inner">
      <button type="button" className="icon-btn sheet__close" aria-label="Fechar" onClick={close}>
        <Icon name="close" size={20} />
      </button>

      <BookCover book={shown} size="L" className="sheet__cover" eager />

      <div className="sheet__body">
        <h2 className="sheet__title">{shown.title}</h2>
        {originalTitle && originalTitle !== shown.title && (
          <p className="sheet__original">Título original: {originalTitle}</p>
        )}
        <p className="sheet__author">
          {authorsText(shown.authors)}
          {shown.year ? ` · ${shown.year}` : ''}
        </p>

        <StatusButtons book={shown} variant="full" />

        <div className="sheet__description">
          {details.status === 'loading' && <p className="muted">Carregando sinopse…</p>}
          {details.status === 'error' && <p className="muted">Não deu para carregar a sinopse agora.</p>}
          {details.status === 'done' && !description && <p className="muted">Sem sinopse na Open Library.</p>}
          {description && (
            <>
              <p className={long && !expanded ? 'is-clamped' : undefined}>{description}</p>
              {long && (
                <button type="button" className="link-btn" onClick={() => setExpanded((v) => !v)}>
                  {expanded ? 'Mostrar menos' : 'Ler mais'}
                </button>
              )}
            </>
          )}
        </div>

        {subjects.length > 0 && (
          <ul className="tags" aria-label="Assuntos">
            {subjects.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        )}

        <div className="sheet__footer">
          <a href={bookPageUrl(shown.id)} target="_blank" rel="noreferrer" className="sheet__link">
            Ver na Open Library <Icon name="external" size={16} />
          </a>
          {saved && (
            <button
              type="button"
              className="btn btn--ghost btn--small"
              onClick={() => {
                remove(saved);
                close();
              }}
            >
              <Icon name="trash" size={16} />
              Tirar das minhas listas
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
