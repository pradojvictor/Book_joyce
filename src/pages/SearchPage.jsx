import { useId, useState } from 'react';
import { BookCover } from '../components/BookCover.jsx';
import { Icon } from '../components/Icon.jsx';
import { ManualBookDialog } from '../components/ManualBookDialog.jsx';
import { ScannerDialog } from '../components/ScannerDialog.jsx';
import { StatusButtons } from '../components/StatusButtons.jsx';
import { Switch } from '../components/Switch.jsx';
import { GENRES, SORT_OPTIONS } from '../data/genres.js';
import { useBookSearch } from '../hooks/useBookSearch.js';
import { languageName } from '../lib/language.js';
import { authorsText, plural } from '../lib/text.js';

export function SearchPage({ hidden, onOpenBook }) {
  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState('');
  const [sort, setSort] = useState(null); // null = automático
  const [otherLanguages, setOtherLanguages] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [manual, setManual] = useState(null); // { title, note } quando o formulário está aberto
  const sortId = useId();
  // Leu um código de barras: abre o livro; a ficha diz se ela já tem.
  const onScanned = (book, isbn) => onOpenBook({ ...book, scannedIsbn: isbn });
  const openManual = (title = '', note = '') => setManual({ title, note });

  const search = useBookSearch({ query, subject, sort, otherLanguages });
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
          <button
            type="button"
            className="icon-btn search__scan"
            aria-label="Ler código de barras com a câmera"
            title="Ler código de barras"
            onClick={() => setScanning(true)}
          >
            <Icon name="barcode" size={22} />
          </button>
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
          <Switch
            checked={otherLanguages}
            onChange={setOtherLanguages}
            icon="globe"
            label="Outros idiomas"
            hint={otherLanguages ? 'inglês primeiro' : 'só em português'}
          />
          <button type="button" className="link-btn search__manual" onClick={() => openManual(query.trim())}>
            <Icon name="plus" size={16} />
            Adicionar à mão
          </button>
        </div>
      </form>

      <SearchResults
        search={search}
        query={query.trim()}
        genreLabel={genreLabel}
        onOpenBook={onOpenBook}
        onTryOtherLanguages={() => setOtherLanguages(true)}
        onAddManually={() => openManual(query.trim())}
      />

      <ScannerDialog
        open={scanning && !hidden}
        onClose={() => setScanning(false)}
        onFound={onScanned}
        onManual={(isbn) => openManual('', `O ISBN ${isbn} não está nas fontes de livros. Preencha o título e o autor.`)}
      />
      <ManualBookDialog
        open={Boolean(manual) && !hidden}
        initialTitle={manual?.title}
        note={manual?.note}
        onClose={() => setManual(null)}
      />
    </section>
  );
}

function SearchResults({ search, query, genreLabel, onOpenBook, onTryOtherLanguages, onAddManually }) {
  const { status, books, total, approximate, error, hasMore, loadMore, retry, moreError, scope, fallback } = search;
  const tryOther = (
    <button type="button" className="link-btn" onClick={onTryOtherLanguages}>
      Buscar em outros idiomas
    </button>
  );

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
        <p>Os sites de livros não responderam ({error?.message}).</p>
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
    return scope === 'all' ? (
      <div className="empty">
        <Icon name="globe" size={36} />
        <h2>Nada encontrado</h2>
        <p>Não achamos esse livro nem em outros idiomas. Confira a grafia ou tente pelo nome do autor.</p>
        {query && (
          <button type="button" className="btn btn--ghost" onClick={onAddManually}>
            <Icon name="plus" size={18} />
            Adicionar “{query}” à mão
          </button>
        )}
      </div>
    ) : (
      <div className="empty">
        <h2>Nada encontrado em português</h2>
        <p>Tente outro termo ou outro gênero.</p>
        <button type="button" className="btn" onClick={onTryOtherLanguages}>
          <Icon name="globe" size={18} />
          Buscar em outros idiomas
        </button>
      </div>
    );
  }

  return (
    <>
      {fallback && (
        <div className="results__notice" role="status">
          <Icon name="globe" size={20} />
          <p>
            <strong>Nada em português{query ? ` para “${query}”` : ''}.</strong> Mostrando em outros idiomas, com
            inglês primeiro. A sinopse é traduzida automaticamente.
          </p>
        </div>
      )}
      <div className="results__summary">
        <p>
          {approximate && 'Cerca de '}
          {plural(total, 'livro encontrado', 'livros encontrados')}
          {genreLabel && ` em ${genreLabel}`}
          {scope === 'all' && !fallback && ' em vários idiomas'}
        </p>
        {scope === 'pt' && query && <p className="results__other">Não achou? {tryOther}</p>}
      </div>
      <ul className="results">
        {books.map((book) => (
          <li key={book.id} className="result">
            <button type="button" className="result__open" onClick={() => onOpenBook(book)}>
              <BookCover book={book} />
              {book.language && book.language !== 'pt' && languageName(book.language) && (
                <span className="lang-tag">{languageName(book.language)}</span>
              )}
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
