import { useState } from 'react';
import { BookCover } from '../components/BookCover.jsx';
import { BuyLinks } from '../components/BookSheet.jsx';
import { EditBar, EditChecks, EditToggle } from '../components/EditChecks.jsx';
import { Icon } from '../components/Icon.jsx';
import { useLibrary } from '../components/LibraryProvider.jsx';
import { ShareDialog } from '../components/ShareDialog.jsx';
import { useEditMode } from '../hooks/useEditMode.js';
import { authorsText, plural } from '../lib/text.js';

const sameYear = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });
const otherYear = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
const dateFormat = {
  format: (date) => (date.getFullYear() === new Date().getFullYear() ? sameYear : otherYear).format(date),
};

export function WishlistPage({ hidden, onOpenBook }) {
  const { lists, loading, update, profile } = useLibrary();
  const books = lists.wishlist;
  const edit = useEditMode(books, { hidden });
  const [sharing, setSharing] = useState(false);

  return (
    <section className="page page--light" hidden={hidden} aria-labelledby="wishlist-title">
      <header className="page-header">
        <h1 id="wishlist-title">Lista de desejos</h1>
        {(books.length > 0 || edit.editing) && (
          <div className="page-header__row">
            <p className="page-header__sub">{plural(books.length, 'livro', 'livros')} na espera</p>
            <EditToggle edit={edit} />
            {!edit.editing && (
              <button
                type="button"
                className={`btn btn--ghost btn--small share-toggle${profile.shareId ? ' is-on' : ''}`}
                onClick={() => setSharing(true)}
              >
                <Icon name="gift" size={16} />
                {profile.shareId ? 'Lista de presentes' : 'Compartilhar'}
              </button>
            )}
          </div>
        )}
      </header>

      {loading ? null : books.length === 0 && !edit.editing ? (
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
          {edit.shown.map((book) => {
            const live = lists.byId.get(book.id) ?? null;
            const shown = live ?? book;
            const info = (
              <>
                <BookCover book={shown} size="M" className="wish__cover" />
                <span className="wish__text">
                  <span className="wish__title">{shown.title}</span>
                  <span className="wish__author">{authorsText(shown.authors)}</span>
                  {!edit.editing && shown.addedAt && (
                    <span className="wish__date">desde {dateFormat.format(shown.addedAt)}</span>
                  )}
                  {!edit.editing && shown.read && <span className="badge">Já li</span>}
                  {edit.editing && !live?.wishlist && (
                    <span className="wish__date">{live?.owned ? 'Foi para a biblioteca' : 'Fora da lista'}</span>
                  )}
                </span>
              </>
            );

            if (edit.editing) {
              return (
                <li key={book.id} className={`wish wish--editing${live?.wishlist ? '' : ' is-leaving'}`}>
                  <div className="wish__main">{info}</div>
                  <EditChecks book={shown} variant="inline" onChange={edit.markChanged} />
                </li>
              );
            }

            return (
              <li key={book.id} className="wish">
                <button type="button" className="wish__main" onClick={() => onOpenBook(book)}>
                  {info}
                </button>
                <BuyLinks book={shown} className="wish__buy" />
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
            );
          })}
        </ul>
      )}

      {edit.editing && !hidden && <EditBar onDone={edit.finish} />}
      <ShareDialog open={sharing && !hidden} onClose={() => setSharing(false)} />
    </section>
  );
}
