import { useId, useState } from 'react';
import { BookCover } from '../components/BookCover.jsx';
import { Icon } from '../components/Icon.jsx';
import { StatusButtons } from '../components/StatusButtons.jsx';
import { GENRES, SORT_OPTIONS } from '../data/genres.js';
import { useBookSearch } from '../hooks/useBookSearch.js';
import { authorsText, plural } from '../lib/text.js';

export function SearchPage({ hidden, onOpenBook }) {
  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState('');
  const [sort, setSort] = useState(null); // null = automático
  const [portugueseOnly, setPortugueseOnly] = useState(true);
  const sortId = useId();

  const search = useBookSearch({ query, subject, sort, portugueseOnly });
  const autoSort = query.trim() ? 'relevance' : 'readinglog';
  const genreLabel = GENRES.find((g) => g.subject === subject)?.label;

  return (
    <section className="page page--light" hidden={hidden} aria-labelledby="search-title">
      <header className="page-header">
        <h1 id="search-title">Buscar livros</h1>
      </header>

      <form className="search" role="search" onSubmit={(e) => e.preventDefault()}>
        <label className="search__field">
          <Icon name="search" size={20} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Título, autor ou ISBN"
            aria-label="Buscar por título, autor ou ISBN"
            enterKeyHint="search"
            autoComplete="off"
          />
          {query && (
            <button type="button" className="icon-btn" aria-label="Limpar busca" onClick={() => setQuery('')}>
              <Icon name="close" size={18} />
            </button>
          )}
        </label>

        <div className="genres" role="group" aria-label="Gênero">
          {GENRES.map((g) => (
            <button
              key={g.subject}
              type="button"
              className="chip"
              aria-pressed={subject === g.subject}
              onClick={() => setSubject((s) => (s === g.subject ? '' : g.subject))}
            >
              {g.label}
            </button>
          ))}
        </div>

        <div className="search__options">
          <label htmlFor={sortId}>Ordenar</label>
          <select id={sortId} value={sort ?? autoSort} onChange={(e) => setSort(e.target.value)}>
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <label className="checkbox">
            <input type="checkbox" checked={portugueseOnly} onChange={(e) => setPortugueseOnly(e.target.checked)} />
            Só com edição em português
          </label>
        </div>
      </form>

      <SearchResults search={search} genreLabel={genreLabel} onOpenBook={onOpenBook} />
    </section>
  );
}

function SearchResults({ search, genreLabel, onOpenBook }) {
  const { status, books, total, error, hasMore, loadMore, retry, moreError } = search;

  if (status === 'idle') {
    return (
      <div className="empty">
        <Icon name="books" size={36} />
        <h2>O que vamos ler?</h2>
        <p>Digite um título ou autor, ou só escolha um gênero acima para ver os mais lidos.</p>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="empty" role="alert">
        <h2>A busca falhou</h2>
        <p>A Open Library não respondeu ({error?.message}).</p>
        <button type="button" className="btn" onClick={retry}>
          Tentar de novo
        </button>
      </div>
    );
  }

  if (status === 'loading') {
    return (
      <ul className="results" aria-busy="true" aria-label="Carregando resultados">
        {Array.from({ length: 8 }, (_, i) => (
          <li key={i} className="result result--skeleton">
            <div className="cover" />
            <span />
            <span />
          </li>
        ))}
      </ul>
    );
  }

  if (books.length === 0) {
    return (
      <div className="empty">
        <h2>Nada encontrado</h2>
        <p>Tente outro termo, outro gênero ou desmarque “Só com edição em português”.</p>
      </div>
    );
  }

  return (
    <>
      <p className="results__summary">
        {plural(total, 'livro encontrado', 'livros encontrados')}
        {genreLabel && ` em ${genreLabel}`}
      </p>
      <ul className="results">
        {books.map((book) => (
          <li key={book.id} className="result">
            <button type="button" className="result__open" onClick={() => onOpenBook(book)}>
              <BookCover book={book} />
              <span className="result__title">{book.title}</span>
              <span className="result__meta">
                {authorsText(book.authors)}
                {book.year ? ` · ${book.year}` : ''}
              </span>
            </button>
            <StatusButtons book={book} variant="compact" />
          </li>
        ))}
      </ul>
      {hasMore && (
        <div className="results__more">
          {moreError && <p className="results__error">Não deu para carregar mais. Tente de novo.</p>}
          <button type="button" className="btn btn--ghost" onClick={loadMore} disabled={status === 'loadingMore'}>
            {status === 'loadingMore' ? 'Carregando…' : 'Carregar mais'}
          </button>
        </div>
      )}
    </>
  );
}
