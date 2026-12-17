import { BookCover } from '../components/BookCover.jsx';
import { Icon } from '../components/Icon.jsx';
import { useLibrary } from '../components/LibraryProvider.jsx';
import { authorsText, plural } from '../lib/text.js';

const sameYear = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });
const otherYear = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
const dateFormat = {
  format: (date) => (date.getFullYear() === new Date().getFullYear() ? sameYear : otherYear).format(date),
};

export function WishlistPage({ hidden, onOpenBook }) {
  const { lists, loading, update } = useLibrary();
  const books = lists.wishlist;

  return (
    <section className="page page--light" hidden={hidden} aria-labelledby="wishlist-title">
      <header className="page-header">
        <h1 id="wishlist-title">Lista de desejos</h1>
        {books.length > 0 && <p className="page-header__sub">{plural(books.length, 'livro', 'livros')} na espera</p>}
      </header>

      {loading ? null : books.length === 0 ? (
        <div className="empty">
          <Icon name="heart" size={36} />
          <h2>Nenhum desejo por enquanto</h2>
          <p>Na busca, toque no coração de um livro para guardar aqui.</p>
          <a href="#/buscar" className="btn">
            Buscar livros
          </a>
        </div>
      ) : (
        <ul className="wish-list">
          {books.map((book) => (
            <li key={book.id} className="wish">
              <button type="button" className="wish__main" onClick={() => onOpenBook(book)}>
                <BookCover book={book} size="M" className="wish__cover" />
                <span className="wish__text">
                  <span className="wish__title">{book.title}</span>
                  <span className="wish__author">{authorsText(book.authors)}</span>
                  {book.addedAt && <span className="wish__date">desde {dateFormat.format(book.addedAt)}</span>}
                  {book.read && <span className="badge">Já li</span>}
                </span>
              </button>
              <div className="wish__actions">
                <button type="button" className="btn btn--small" onClick={() => update(book, { owned: true })}>
                  <Icon name="bag" size={16} />
                  Comprei
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Tirar “${book.title}” da lista de desejos`}
                  title="Tirar da lista de desejos"
                  onClick={() => update(book, { wishlist: false })}
                >
                  <Icon name="close" size={18} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
