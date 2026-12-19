import { useEffect, useState } from 'react';
import { BookCover } from '../components/BookCover.jsx';
import { Icon } from '../components/Icon.jsx';
import { LampPull } from '../components/LampPull.jsx';
import { buyLinks } from '../services/books.js';
import { getShare } from '../services/share.js';
import { authorsText, plural } from '../lib/text.js';

/**
 * Lista de presentes (link #/presentes/{id}): a lista de desejos de alguém, só para ver.
 * Não precisa estar logado.
 */
export function GiftListPage({ shareId }) {
  const [state, setState] = useState({ status: 'loading' });

  useEffect(() => {
    let alive = true;
    setState({ status: 'loading' });
    getShare(shareId).then(
      (data) => alive && setState(data ? { status: 'done', data } : { status: 'missing' }),
      (error) => {
        console.error(error);
        if (alive) setState({ status: 'error' });
      },
    );
    return () => {
      alive = false;
    };
  }, [shareId]);

  useEffect(() => {
    if (state.status === 'done') {
      document.title = state.data.name ? `Lista de presentes de ${state.data.name}` : 'Lista de presentes';
    }
  }, [state]);

  return (
    <div className="gift">
      <header className="topbar gift__bar">
        <a href="/" className="topbar__brand">
          <img src="/favicon.svg" alt="" width="28" height="28" />
          <span>Minha Biblioteca</span>
        </a>
        <LampPull />
      </header>

      <main className="page--light gift__main" id="conteudo">
        {state.status === 'loading' && (
          <div className="gift__loading" role="status" aria-label="Carregando">
            <span />
            <span />
            <span />
          </div>
        )}

        {state.status === 'missing' && (
          <div className="empty">
            <Icon name="gift" size={36} />
            <h1 className="gift__empty-title">Esta lista não existe mais</h1>
            <p>Quem compartilhou desativou o link. Peça um novo para a pessoa.</p>
          </div>
        )}

        {state.status === 'error' && (
          <div className="empty" role="alert">
            <h1 className="gift__empty-title">Não deu para abrir a lista</h1>
            <p>Confira a internet e tente de novo.</p>
            <button type="button" className="btn" onClick={() => window.location.reload()}>
              Tentar de novo
            </button>
          </div>
        )}

        {state.status === 'done' && <GiftList {...state.data} />}
      </main>
    </div>
  );
}

function GiftList({ name, books }) {
  return (
    <>
      <header className="gift__header">
        <p className="eyebrow">Lista de presentes</p>
        <h1>{name ? `Os livros que ${name} quer ganhar` : 'Livros desejados'}</h1>
        <p className="page-header__sub">
          {books.length
            ? `${plural(books.length, 'livro', 'livros')} · toque numa loja para ver preço e entrega`
            : 'A lista está vazia por enquanto.'}
        </p>
      </header>

      {books.length > 0 && (
        <ul className="gift-list">
          {books.map((book) => (
            <li key={book.id} className="gift-book">
              <BookCover book={book} size="M" className="gift-book__cover" />
              <div className="gift-book__text">
                <h2 className="gift-book__title">{book.title}</h2>
                <p className="gift-book__author">{authorsText(book.authors)}</p>
                <p className="gift-book__buy">
                  {buyLinks(book).map((link) => (
                    <a key={link.id} className="chip" href={link.url} target="_blank" rel="noreferrer">
                      <Icon name="cart" size={15} />
                      {link.label}
                    </a>
                  ))}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="gift__footer">
        Dica: combine com a família quem vai dar qual livro, para não chegar repetido.
      </p>
    </>
  );
}
