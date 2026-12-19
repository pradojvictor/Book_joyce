import { useEffect, useId, useRef, useState } from 'react';
import { newManualBookId } from '../services/library.js';
import { Icon } from './Icon.jsx';
import { useLibrary } from './LibraryProvider.jsx';

const LISTS = [
  { flag: 'wishlist', label: 'Quero', icon: 'heart' },
  { flag: 'owned', label: 'Tenho', icon: 'books' },
  { flag: 'reading', label: 'Lendo', icon: 'bookmark' },
  { flag: 'read', label: 'Já li', icon: 'check' },
];

// "Quero" e "Tenho" se excluem; "Lendo" e "Já li" também (terminou de ler sai de "Lendo").
const EXCLUSIVE = { wishlist: 'owned', owned: 'wishlist', reading: 'read', read: 'reading' };

/** Adicionar à mão um livro que não existe em nenhuma das fontes. */
export function ManualBookDialog({ open, initialTitle = '', note = '', onClose }) {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="dialog manual-dialog"
      aria-labelledby="manual-title"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current.close()}
    >
      {open && <ManualForm initialTitle={initialTitle} note={note} close={() => ref.current?.close()} />}
    </dialog>
  );
}

function ManualForm({ initialTitle, note, close }) {
  const { update } = useLibrary();
  const titleId = useId();
  const authorsId = useId();
  const [title, setTitle] = useState(initialTitle);
  const [authors, setAuthors] = useState('');
  const [flags, setFlags] = useState({ owned: true });
  const chosen = Object.keys(flags).filter((f) => flags[f]);

  const toggle = (flag) =>
    setFlags((current) => {
      const next = { ...current, [flag]: !current[flag] };
      if (next[flag]) next[EXCLUSIVE[flag]] = false;
      return next;
    });

  return (
    <form
      className="dialog__inner manual"
      onSubmit={(e) => {
        e.preventDefault();
        const name = title.trim();
        if (!name || chosen.length === 0) return;
        const book = {
          id: newManualBookId(),
          title: name,
          authors: authors
            .split(/[,;]|\s+e\s+/)
            .map((a) => a.trim())
            .filter(Boolean)
            .slice(0, 10),
          coverId: null,
          coverUrl: null,
          editionKey: null,
        };
        update(book, Object.fromEntries(chosen.map((f) => [f, true])));
        close();
      }}
    >
      <button type="button" className="icon-btn dialog__close" aria-label="Fechar" onClick={close}>
        <Icon name="close" size={20} />
      </button>
      <h2 id="manual-title">Adicionar livro à mão</h2>
      <p className="dialog__lead">{note || 'Para livros que não aparecem na busca. A capa é desenhada com o título.'}</p>

      <label className="field" htmlFor={titleId}>
        <span>Título</span>
        <input
          id={titleId}
          type="text"
          required
          maxLength={300}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          autoComplete="off"
        />
      </label>
      <label className="field" htmlFor={authorsId}>
        <span>
          Autor <em>(se houver mais de um, separe por vírgula)</em>
        </span>
        <input
          id={authorsId}
          type="text"
          maxLength={400}
          value={authors}
          onChange={(e) => setAuthors(e.target.value)}
          autoComplete="off"
        />
      </label>

      <fieldset className="field manual__lists">
        <legend>Em quais listas?</legend>
        <div className="manual__chips">
          {LISTS.map(({ flag, label, icon }) => (
            <button
              key={flag}
              type="button"
              className={`status-btn status-btn--${flag}`}
              aria-pressed={Boolean(flags[flag])}
              onClick={() => toggle(flag)}
            >
              <Icon name={icon} size={18} filled={Boolean(flags[flag]) && (flag === 'wishlist' || flag === 'reading')} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <div className="manual__actions">
        <button type="button" className="btn btn--ghost" onClick={close}>
          Cancelar
        </button>
        <button type="submit" className="btn" disabled={!title.trim() || chosen.length === 0}>
          Adicionar
        </button>
      </div>
    </form>
  );
}
