import { useEffect, useId, useMemo, useState } from 'react';
import { BookCover } from '../components/BookCover.jsx';
import { EditBar, EditChecks, EditToggle } from '../components/EditChecks.jsx';
import { Icon } from '../components/Icon.jsx';
import { useLibrary } from '../components/LibraryProvider.jsx';
import { useEditMode } from '../hooks/useEditMode.js';
import { normalize } from '../lib/bookKeys.js';
import { authorsText, firstName, plural } from '../lib/text.js';

const FILTERS = [
  { id: 'todos', label: 'Todos' },
  { id: 'lidos', label: 'Lidos' },
  { id: 'para-ler', label: 'Para ler' },
];

const SORTS = [
  { id: 'recentes', label: 'Mais recentes' },
  { id: 'titulo', label: 'Título (A–Z)' },
  { id: 'autor', label: 'Autor (A–Z)' },
];

const SORT_KEY = 'estante:ordem';
const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });

function readSort() {
  try {
    const saved = localStorage.getItem(SORT_KEY);
    return SORTS.some((s) => s.id === saved) ? saved : 'recentes';
  } catch {
    return 'recentes';
  }
}

/** Livros que batem com o que foi digitado (título, título original ou autor; sem ligar para acento). */
export function matchesShelfQuery(book, query) {
  const words = normalize(query).split(' ').filter(Boolean);
  if (!words.length) return true;
  const text = normalize([book.title, book.originalTitle, ...(book.authors ?? [])].filter(Boolean).join(' '));
  return words.every((w) => text.includes(w));
}

/** Ordena uma cópia: recentes (como vem), por título ou pelo primeiro autor. */
export function sortShelf(books, sort) {
  if (sort === 'titulo') return [...books].sort((a, b) => collator.compare(a.title ?? '', b.title ?? ''));
  if (sort === 'autor') {
    return [...books].sort(
      (a, b) =>
        collator.compare(a.authors?.[0] ?? '\uffff', b.authors?.[0] ?? '\uffff') || collator.compare(a.title, b.title),
    );
  }
  return books;
}

/**
 * Home: mural com as capas dos livros adquiridos.
 * Lidos aparecem coloridos; não lidos, em cinza.
 * "Editar" põe as caixinhas Quero / Tenho / Já li por cima das capas.
 */
export function LibraryPage({ hidden, onOpenBook }) {
  const { user, lists, loading, error } = useLibrary();
  const [filter, setFilter] = useState('todos');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState(readSort);
  const searchId = useId();
  const sortId = useId();

  useEffect(() => {
    try {
      localStorage.setItem(SORT_KEY, sort);
    } catch {
      // modo privado: só não lembra
    }
  }, [sort]);

  const books = lists.library;
  const readCount = books.filter((b) => b.read).length;
  const unreadCount = books.length - readCount;
  const percent = books.length ? Math.round((readCount / books.length) * 100) : 0;
  const filtered = useMemo(() => {
    const byFilter =
      filter === 'lidos' ? books.filter((b) => b.read) : filter === 'para-ler' ? books.filter((b) => !b.read) : books;
    return sortShelf(
      byFilter.filter((b) => matchesShelfQuery(b, query)),
      sort,
    );
  }, [books, filter, query, sort]);
  const edit = useEditMode(filtered, { hidden, resetKey: `${filter}|${query}|${sort}` });
  const searching = query.trim().length > 0;

  return (
    <section
      className={`page page--library${edit.editing ? ' is-editing' : ''}`}
      hidden={hidden}
      aria-labelledby="library-title"
    >
      <header className="library-hero">
        <p className="eyebrow">Olá, {firstName(user)}</p>
        <h1 id="library-title">Sua biblioteca</h1>

        {(books.length > 0 || edit.editing) && (
          <>
            <p className="library-hero__stats">
              {plural(books.length, 'livro', 'livros')} · {plural(readCount, 'lido', 'lidos')} ·{' '}
              {unreadCount.toLocaleString('pt-BR')} para ler
            </p>
            <div
              className="progress"
              role="progressbar"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Livros lidos"
            >
              <span style={{ width: `${percent}%` }} />
            </div>
          </>
        )}

        {!loading && lists.all.length > 0 && <ReadingGoal />}

        {(books.length > 0 || edit.editing) && (
          <div className="library-hero__bar">
            <div className="library-hero__start">
              <div className="segmented" role="group" aria-label="Filtrar biblioteca">
                {FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={filter === f.id}
                    onClick={() => setFilter(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <label className="shelf-search" htmlFor={searchId}>
                <Icon name="search" size={18} />
                <input
                  id={searchId}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Procurar na estante"
                  aria-label="Procurar na estante por título ou autor"
                  autoComplete="off"
                  enterKeyHint="search"
                />
                {query && (
                  <button type="button" className="icon-btn" aria-label="Limpar" onClick={() => setQuery('')}>
                    <Icon name="close" size={16} />
                  </button>
                )}
              </label>
              <label className="shelf-sort" htmlFor={sortId}>
                <span className="visually-hidden">Ordenar estante</span>
                <select id={sortId} value={sort} onChange={(e) => setSort(e.target.value)}>
                  {SORTS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="library-hero__end">
              <p className="legend">
                <span className="legend__dot legend__dot--read" /> lido
                <span className="legend__dot legend__dot--unread" /> para ler
              </p>
              <EditToggle edit={edit} />
            </div>
          </div>
        )}
      </header>

      {!loading && !edit.editing && !searching && lists.reading.length > 0 && (
        <ReadingNow books={lists.reading} onOpenBook={onOpenBook} />
      )}

      {error ? (
        <p className="library-empty">Não foi possível carregar sua biblioteca. Recarregue a página.</p>
      ) : loading ? (
        <div className="wall" aria-busy="true">
          {Array.from({ length: 12 }, (_, i) => (
            <div key={i} className="wall__tile wall__tile--skeleton" />
          ))}
        </div>
      ) : edit.editing ? (
        <EditWall books={edit.shown} onChange={edit.markChanged} />
      ) : books.length === 0 ? (
        <div className="library-empty">
          <h2>Sua estante ainda está vazia</h2>
          <p>Busque um livro e marque “Tenho” para ele aparecer aqui.</p>
          <a href="#/buscar" className="btn">
            Buscar livros
          </a>
        </div>
      ) : filtered.length === 0 ? (
        <p className="library-empty">
          {searching
            ? `Nenhum livro da estante com “${query.trim()}”.`
            : filter === 'lidos'
              ? 'Nenhum livro lido ainda. Bora começar um?'
              : 'Você já leu todos os seus livros!'}
        </p>
      ) : (
        <ul className="wall">
          {filtered.map((book) => (
            <li key={book.id}>
              <button
                type="button"
                className={`wall__tile ${book.read ? 'is-read' : 'is-unread'}`}
                onClick={() => onOpenBook(book)}
                aria-label={`${book.title}${book.read ? ' (lido)' : ' (para ler)'}${book.reading ? ', lendo agora' : ''}`}
              >
                <BookCover book={book} />
                {book.reading && <span className="wall__ribbon" aria-hidden="true" title="Lendo agora" />}
                <span className="wall__caption" aria-hidden="true">
                  {book.title}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {edit.editing && !hidden && <EditBar onDone={edit.finish} />}
    </section>
  );
}

/** Lendo agora: os livros em andamento, em destaque acima do mural. */
function ReadingNow({ books, onOpenBook }) {
  return (
    <section className="reading-now" aria-labelledby="reading-now-title">
      <h2 id="reading-now-title" className="reading-now__title">
        <Icon name="bookmark" size={18} filled />
        Lendo agora
      </h2>
      <ul className="reading-now__list">
        {books.map((book) => (
          <li key={book.id}>
            <button type="button" className="reading-now__book" onClick={() => onOpenBook(book)}>
              <BookCover book={book} size="M" className="reading-now__cover" />
              <span className="reading-now__text">
                <span className="reading-now__name">{book.title}</span>
                <span className="reading-now__author">{authorsText(book.authors)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Meta de leitura do ano: "12 de 20 livros em 2026". Conta os livros com data em que terminou neste ano. */
function ReadingGoal() {
  const { lists, profile, saveGoal } = useLibrary();
  const year = new Date().getFullYear();
  const goal = profile.goalYear === year ? profile.goal : null;
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const inputId = useId();

  const readThisYear = lists.all.filter((b) => b.read && b.readAt?.getFullYear() === year).length;
  const readWithoutDate = lists.all.filter((b) => b.read && !b.readAt).length;

  if (!profile.loaded) return null;

  if (editing) {
    return (
      <form
        className="goal goal--editing"
        onSubmit={(e) => {
          e.preventDefault();
          const n = Number.parseInt(value, 10);
          if (n >= 1 && n <= 1000) {
            saveGoal(n);
            setEditing(false);
          }
        }}
      >
        <label htmlFor={inputId}>Quero ler</label>
        <input
          id={inputId}
          type="number"
          inputMode="numeric"
          min={1}
          max={1000}
          required
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onFocus={(e) => e.target.select()}
          autoFocus
        />
        <span>livros em {year}</span>
        <button type="submit" className="btn btn--small">
          Salvar
        </button>
        <button type="button" className="link-btn" onClick={() => setEditing(false)}>
          Cancelar
        </button>
        {goal && (
          <button
            type="button"
            className="link-btn goal__remove"
            onClick={() => {
              saveGoal(null);
              setEditing(false);
            }}
          >
            Tirar a meta
          </button>
        )}
      </form>
    );
  }

  const startEditing = () => {
    setValue(String(goal ?? 12));
    setEditing(true);
  };

  if (!goal) {
    return (
      <p className="goal goal--empty">
        <button type="button" className="link-btn" onClick={startEditing}>
          Definir uma meta de leitura para {year}
        </button>
      </p>
    );
  }

  const done = readThisYear >= goal;
  const goalPercent = Math.min(100, Math.round((readThisYear / goal) * 100));

  return (
    <div className="goal">
      <p className="goal__label">
        <span className="goal__year">Meta de {year}</span>
        <span>
          <strong>{readThisYear.toLocaleString('pt-BR')}</strong> de {plural(goal, 'livro', 'livros')}
          {done && ' · meta cumprida!'}
        </span>
        <button type="button" className="link-btn" onClick={startEditing}>
          Mudar
        </button>
      </p>
      <div
        className={`progress progress--goal${done ? ' is-done' : ''}`}
        role="progressbar"
        aria-valuenow={goalPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Meta de leitura de ${year}`}
      >
        <span style={{ width: `${goalPercent}%` }} />
      </div>
      {readThisYear === 0 && readWithoutDate > 0 && (
        <p className="goal__hint">
          Contam os livros marcados como lidos a partir de agora. Para incluir um que você leu antes neste ano, abra o
          livro e preencha “Terminei em”.
        </p>
      )}
    </div>
  );
}

/** Mural no modo de edição: as caixinhas ficam por cima de cada capa. */
function EditWall({ books, onChange }) {
  const { lists } = useLibrary();
  return (
    <ul className="wall wall--editing">
      {books.map((book) => {
        const live = lists.byId.get(book.id);
        const leaving = !live?.owned;
        return (
          <li key={book.id}>
            <div className={`wall__tile ${live?.read ? 'is-read' : 'is-unread'}${leaving ? ' is-leaving' : ''}`}>
              <BookCover book={live ?? book} />
              {leaving && <span className="wall__tag">Fora da estante</span>}
              <EditChecks book={live ?? book} onChange={onChange} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
