import { useState } from 'react';
import { BookCover } from '../components/BookCover.jsx';
import { useLibrary } from '../components/LibraryProvider.jsx';
import { firstName, plural } from '../lib/text.js';

const FILTERS = [
  { id: 'todos', label: 'Todos' },
  { id: 'lidos', label: 'Lidos' },
  { id: 'para-ler', label: 'Para ler' },
];

/**
 * Home: mural com as capas dos livros adquiridos.
 * Lidos aparecem coloridos; não lidos, em cinza.
 */
export function LibraryPage({ hidden, onOpenBook }) {
  const { user, lists, loading, error } = useLibrary();
  const [filter, setFilter] = useState('todos');

  const books = lists.library;
  const readCount = books.filter((b) => b.read).length;
  const unreadCount = books.length - readCount;
  const percent = books.length ? Math.round((readCount / books.length) * 100) : 0;
  const shown =
    filter === 'lidos' ? books.filter((b) => b.read) : filter === 'para-ler' ? books.filter((b) => !b.read) : books;

  return (
    <section className="page page--library" hidden={hidden} aria-labelledby="library-title">
      <header className="library-hero">
        <p className="eyebrow">Olá, {firstName(user)}</p>
        <h1 id="library-title">Sua biblioteca</h1>

        {books.length > 0 && (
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
              <p className="legend">
                <span className="legend__dot legend__dot--read" /> lido
                <span className="legend__dot legend__dot--unread" /> para ler
              </p>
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
      ) : books.length === 0 ? (
        <div className="library-empty">
          <h2>Sua estante ainda está vazia</h2>
          <p>Busque um livro e marque “Tenho” para ele aparecer aqui.</p>
          <a href="#/buscar" className="btn btn--light">
            Buscar livros
          </a>
        </div>
      ) : shown.length === 0 ? (
        <p className="library-empty">
          {filter === 'lidos' ? 'Nenhum livro lido ainda. Bora começar um?' : 'Você já leu todos os seus livros!'}
        </p>
      ) : (
        <ul className="wall">
          {shown.map((book) => (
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
    </section>
  );
}
