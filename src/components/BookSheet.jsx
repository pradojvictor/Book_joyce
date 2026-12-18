import { useEffect, useRef, useState } from 'react';
import { bookPageUrl, getDetails, sourceLabel } from '../services/books.js';
import { getCachedTranslation, TranslationQuotaError, translateDescription } from '../services/translate.js';
import { languageName, toLanguageCode } from '../lib/language.js';
import { authorsText } from '../lib/text.js';
import { BookCover } from './BookCover.jsx';
import { Icon } from './Icon.jsx';
import { useLibrary } from './LibraryProvider.jsx';
import { StatusButtons } from './StatusButtons.jsx';

// Sinopses já carregadas nesta visita (não busca de novo ao reabrir o livro).
const detailsCache = new Map();

function useBookDetails(book) {
  const { id, editionKey } = book;
  const bookRef = useRef(book);
  bookRef.current = book;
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
    getDetails(bookRef.current, { signal: controller.signal })
      .then((data) => {
        detailsCache.set(id, data);
        setState({ status: 'done', data });
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setState({ status: 'error', data: null });
      });
    return () => controller.abort();
  }, [id, editionKey]);

  return state;
}

/**
 * Sinopse em português: a original, quando existe,
 * ou uma tradução automática da sinopse em inglês (ou outro idioma conhecido).
 */
function usePortugueseDescription(id, details) {
  const source = details.status === 'done' ? details.data.description : '';
  const from = toLanguageCode(details.data?.descriptionLang);
  const needsTranslation = Boolean(source) && Boolean(from) && from !== 'pt' && Boolean(languageName(from));
  const [attempt, setAttempt] = useState(0);
  const [translation, setTranslation] = useState(() =>
    needsTranslation ? cachedState(id, source) : { status: 'idle' },
  );

  useEffect(() => {
    if (!needsTranslation) {
      setTranslation({ status: 'idle' });
      return undefined;
    }
    const cached = cachedState(id, source);
    if (cached.status === 'done') {
      setTranslation(cached);
      return undefined;
    }
    const controller = new AbortController();
    setTranslation({ status: 'loading' });
    translateDescription(id, source, { from, signal: controller.signal })
      .then((text) => setTranslation({ status: 'done', text }))
      .catch((error) => {
        if (error.name === 'AbortError') return;
        console.error(error);
        setTranslation({ status: 'error', quota: error instanceof TranslationQuotaError });
      });
    return () => controller.abort();
  }, [id, source, from, needsTranslation, attempt]);

  return {
    source,
    from,
    needsTranslation,
    translation,
    retry: () => setAttempt((n) => n + 1),
  };
}

function cachedState(id, source) {
  const text = getCachedTranslation(id, source);
  return text ? { status: 'done', text } : { status: 'loading' };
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
  const details = useBookDetails(shown);
  const synopsis = usePortugueseDescription(book.id, details);
  const subjects = details.data ? cleanSubjects(details.data.subjects) : [];
  const originalTitle = shown.originalTitle || details.data?.title;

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
          {details.status === 'done' && !synopsis.source && <p className="muted">Ainda não há sinopse deste livro.</p>}
          {synopsis.source && <Synopsis key={book.id} {...synopsis} />}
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
            Ver {sourceLabel(shown.id)} <Icon name="external" size={16} />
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

function Synopsis({ source, from, needsTranslation, translation, retry }) {
  const original = (languageName(from) ?? 'outro idioma').toLowerCase();
  const [expanded, setExpanded] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);

  if (needsTranslation && translation.status === 'loading') {
    return (
      <div className="synopsis-loading" aria-busy="true">
        <p className="muted">Traduzindo a sinopse para o português…</p>
        <span />
        <span />
        <span />
      </div>
    );
  }

  const translated = needsTranslation && translation.status === 'done';
  const failed = needsTranslation && translation.status === 'error';
  const text = translated && !showOriginal ? translation.text : source;
  const long = text.length > 480;

  return (
    <>
      <p className={long && !expanded ? 'is-clamped' : undefined} lang={needsTranslation && (showOriginal || !translated) ? from : undefined}>
        {text}
      </p>
      {long && (
        <button type="button" className="link-btn" onClick={() => setExpanded((v) => !v)}>
          {expanded ? 'Mostrar menos' : 'Ler mais'}
        </button>
      )}
      {translated && (
        <p className="synopsis-note">
          {showOriginal ? `Sinopse original em ${original}` : 'Tradução automática'} ·{' '}
          <button type="button" className="link-btn" onClick={() => setShowOriginal((v) => !v)}>
            {showOriginal ? 'Ver em português' : 'Ver original'}
          </button>
        </p>
      )}
      {failed && (
        <p className="synopsis-note">
          {translation.quota
            ? `Sinopse em ${original}: o limite diário da tradução gratuita acabou neste aparelho. Amanhã volta.`
            : `Sinopse em ${original}: não deu para traduzir agora.`}{' '}
          {!translation.quota && (
            <button type="button" className="link-btn" onClick={retry}>
              Tentar de novo
            </button>
          )}
        </p>
      )}
    </>
  );
}
