import { useState } from 'react';
import { BookCover } from '../components/BookCover.jsx';
import { EditBar, EditChecks, EditToggle } from '../components/EditChecks.jsx';
import { useLibrary } from '../components/LibraryProvider.jsx';
import { useEditMode } from '../hooks/useEditMode.js';
import { firstName, plural } from '../lib/text.js';

const FILTERS = [
  { id: 'todos', label: 'Todos' },
  { id: 'lidos', label: 'Lidos' },
  { id: 'para-ler', label: 'Para ler' },
];

/**
 * Home: mural com as capas dos livros adquiridos.
 * Lidos aparecem coloridos; não lidos, em cinza.
 * "Editar" põe as caixinhas Quero / Tenho / Já li por cima das capas.
 */
export function LibraryPage({ hidden, onOpenBook }) {
  const { user, lists, loading, error } = useLibrary();
  const [filter, setFilter] = useState('todos');

  const books = lists.library;
  const readCount = books.filter((b) => b.read).length;
  const unreadCount = books.length - readCount;
  const percent = books.length ? Math.round((readCount / books.length) * 100) : 0;
  const filtered =
    filter === 'lidos' ? books.filter((b) => b.read) : filter === 'para-ler' ? books.filter((b) => !b.read) : books;
  const edit = useEditMode(filtered, { hidden, resetKey: filter });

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
            <div className="library-hero__bar">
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
              <div className="library-hero__end">
                <p className="legend">
                  <span className="legend__dot legend__dot--read" /> lido
                  <span className="legend__dot legend__dot--unread" /> para ler
                </p>
                <EditToggle edit={edit} />
              </div>
            </div>
          </>
        )}
      </header>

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
          {filter === 'lidos' ? 'Nenhum livro lido ainda. Bora começar um?' : 'Você já leu todos os seus livros!'}
        </p>
      ) : (
        <ul className="wall">
          {filtered.map((book) => (
            <li key={book.id}>
              <button
                type="button"
                className={`wall__tile ${book.read ? 'is-read' : 'is-unread'}`}
                onClick={() => onOpenBook(book)}
                aria-label={`${book.title}${book.read ? ' (lido)' : ' (para ler)'}`}
              >
                <BookCover book={book} />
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
