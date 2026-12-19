import { useEffect, useId, useRef, useState } from 'react';
import { findSaved } from '../services/bookStatus.js';
import { bookPageUrl, buyLinks, getDetails, isManualId, sourceLabel } from '../services/books.js';
import { MAX_NOTES } from '../services/library.js';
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
  const { translations } = useLibrary();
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
    translateDescription(id, source, { from, signal: controller.signal, store: translations })
      .then((text) => setTranslation({ status: 'done', text }))
      .catch((error) => {
        if (error.name === 'AbortError') return;
        console.error(error);
        setTranslation({ status: 'error', quota: error instanceof TranslationQuotaError });
      });
    return () => controller.abort();
  }, [id, source, from, needsTranslation, attempt, translations]);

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
  const saved = findSaved(lists, book);
  // mesmo livro salvo a partir da outra fonte: mostra os detalhes de quem foi aberto, com o status salvo
  const shown = saved ? { ...book, ...saved, id: book.id } : book;
  const manual = isManualId(book.id);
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
        {book.scannedIsbn && <ScanVerdict saved={saved} isbn={book.scannedIsbn} />}
        <h2 className="sheet__title">{shown.title}</h2>
        {originalTitle && originalTitle !== shown.title && (
          <p className="sheet__original">Título original: {originalTitle}</p>
        )}
        <p className="sheet__author">
          {authorsText(shown.authors)}
          {shown.year ? ` · ${shown.year}` : ''}
        </p>

        <StatusButtons book={shown} variant="full" />
        {!saved?.owned && <BuyLinks book={shown} />}

        <div className="sheet__description">
          {details.status === 'loading' && <p className="muted">Carregando sinopse…</p>}
          {details.status === 'error' && <p className="muted">Não deu para carregar a sinopse agora.</p>}
          {details.status === 'done' && !synopsis.source && (
            <p className="muted">{manual ? 'Livro adicionado à mão.' : 'Ainda não há sinopse deste livro.'}</p>
          )}
          {synopsis.source && <Synopsis key={book.id} {...synopsis} />}
        </div>

        {subjects.length > 0 && (
          <ul className="tags" aria-label="Assuntos">
            {subjects.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        )}

        {saved && <MyReading key={saved.id} saved={saved} />}

        <div className="sheet__footer">
          {bookPageUrl(shown.id) ? (
            <a href={bookPageUrl(shown.id)} target="_blank" rel="noreferrer" className="sheet__link">
              Ver {sourceLabel(shown.id)} <Icon name="external" size={16} />
            </a>
          ) : (
            <span />
          )}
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

/** Aberto pelo código de barras (na livraria): já tenho este livro? Acompanha os botões. */
function ScanVerdict({ saved, isbn }) {
  const [tone, icon, text] = saved?.owned
    ? ['is-owned', 'check', 'Você já tem este livro']
    : saved?.wishlist
      ? ['is-wanted', 'heart', 'Está na sua lista de desejos']
      : saved?.read
        ? ['', 'check', 'Você já leu este livro, mas não tem na estante']
        : saved?.reading
          ? ['', 'bookmark', 'Você está lendo este livro']
          : ['', 'barcode', 'Ainda não está na sua biblioteca'];
  return (
    <p className={`sheet__scan ${tone}`} role="status" title={`ISBN ${isbn}`}>
      <Icon name={icon} size={18} />
      {text}
    </p>
  );
}

/** Onde comprar: links para a busca do livro nas lojas. */
export function BuyLinks({ book, className = '' }) {
  return (
    <p className={`buy-links ${className}`}>
      <Icon name="cart" size={16} />
      <span className="buy-links__label">Onde comprar:</span>
      {buyLinks(book).map((link, i) => (
        <span key={link.id}>
          {i > 0 && <span className="buy-links__sep" aria-hidden="true"> · </span>}
          <a href={link.url} target="_blank" rel="noreferrer">
            {link.label}
          </a>
        </span>
      ))}
    </p>
  );
}

const dateInput = (date) =>
  date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` : '';

/** "2026-03-05" → 5/3/2026 ao meio-dia (sem pular de dia por causa do fuso). */
function fromDateInput(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : null;
}

/** Minha leitura: nota em estrelas, data em que terminou e anotações (salvam sozinhas). */
function MyReading({ saved }) {
  const { annotate } = useLibrary();
  const notesId = useId();
  const dateId = useId();
  const rating = saved.rating ?? 0;
  const [hover, setHover] = useState(0);
  const [notes, setNotes] = useState(saved.notes ?? '');
  const [notesState, setNotesState] = useState('idle'); // idle | saving | saved
  const editing = useRef(false);
  const latest = useRef({ notes, stored: saved.notes ?? '', saved });
  latest.current = { notes, stored: saved.notes ?? '', saved };

  // mudou em outro aparelho e não está digitando aqui: mostra a versão nova
  useEffect(() => {
    if (!editing.current) setNotes(saved.notes ?? '');
  }, [saved.notes]);

  const flush = () => {
    const { notes: text, stored, saved: book } = latest.current;
    if (text === stored) return;
    setNotesState('saving');
    annotate(book, { notes: text }).then(
      () => setNotesState('saved'),
      () => setNotesState('idle'),
    );
  };

  // salva um pouco depois de parar de digitar
  useEffect(() => {
    if (notes === latest.current.stored) return undefined;
    const timer = setTimeout(flush, 900);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes]);

  // fechou a ficha logo depois de digitar: salva assim mesmo
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => flush(), []);

  const shownStars = hover || rating;

  return (
    <section className="my-reading" aria-label="Minha leitura">
      <h3 className="my-reading__title">Minha leitura</h3>

      <div className="my-reading__row">
        <div className="stars" role="radiogroup" aria-label="Sua nota" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n} ${n === 1 ? 'estrela' : 'estrelas'}`}
              title={rating === n ? 'Tirar a nota' : `${n} de 5`}
              className={n <= shownStars ? 'is-on' : ''}
              onMouseEnter={() => setHover(n)}
              onClick={() => annotate(saved, { rating: rating === n ? null : n }).catch(() => {})}
            >
              <Icon name="star" size={24} filled={n <= shownStars} />
            </button>
          ))}
        </div>

        {saved.read && (
          <label className="my-reading__date" htmlFor={dateId}>
            Terminei em
            <input
              id={dateId}
              type="date"
              value={dateInput(saved.readAt)}
              max={dateInput(new Date())}
              onChange={(e) => annotate(saved, { readAt: fromDateInput(e.target.value) }).catch(() => {})}
            />
          </label>
        )}
      </div>

      <label className="my-reading__label" htmlFor={notesId}>
        Anotações
        <span className="my-reading__state" aria-live="polite">
          {notesState === 'saving' ? 'Salvando…' : notesState === 'saved' ? 'Salvo' : ''}
        </span>
      </label>
      <textarea
        id={notesId}
        className="my-reading__notes"
        value={notes}
        maxLength={MAX_NOTES}
        rows={3}
        placeholder="Trechos, o que achou, para quem emprestou…"
        onFocus={() => {
          editing.current = true;
        }}
        onBlur={() => {
          editing.current = false;
          flush();
        }}
        onChange={(e) => {
          setNotes(e.target.value);
          setNotesState('idle');
        }}
      />
    </section>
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
