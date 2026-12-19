import { Icon } from './Icon.jsx';
import { findSaved } from '../services/bookStatus.js';
import { useLibrary } from './LibraryProvider.jsx';

const CHECKS = [
  { flag: 'wishlist', label: 'Quero' },
  { flag: 'owned', label: 'Tenho' },
  { flag: 'read', label: 'Já li' },
];

/**
 * Caixinhas Quero / Tenho / Já li do modo "Editar". Salvam na hora, sem aviso a cada clique.
 * variant "overlay": por cima da capa (biblioteca). "inline": em linha (lista de desejos).
 * "Quero" e "Tenho" se excluem, como nos botões: marcar um desmarca o outro.
 */
export function EditChecks({ book, variant = 'overlay', onChange }) {
  const { lists, update } = useLibrary();
  const saved = findSaved(lists, book);

  return (
    <div className={`edit-checks edit-checks--${variant}`} role="group" aria-label={`Listas de “${book.title}”`}>
      {CHECKS.map(({ flag, label }) => {
        const checked = Boolean(saved?.[flag]);
        return (
          <label key={flag} className={`edit-check edit-check--${flag}`}>
            <input
              type="checkbox"
              checked={checked}
              onChange={() => {
                update(saved ?? book, { [flag]: !checked }, { quiet: true });
                onChange?.(book.id);
              }}
            />
            <span className="edit-check__box" aria-hidden="true">
              <Icon name="check" size={13} />
            </span>
            <span className="edit-check__label">{label}</span>
          </label>
        );
      })}
    </div>
  );
}

/** Barra fixa embaixo enquanto edita: lembra o que fazer e tem o "Concluir" sempre à mão. */
export function EditBar({ onDone }) {
  return (
    <div className="edit-bar" role="region" aria-label="Editando">
      <span>Marque e desmarque direto nos livros. Já fica salvo.</span>
      <button type="button" className="btn btn--small" onClick={onDone}>
        Concluir
      </button>
    </div>
  );
}

/** Botão "Editar" / "Concluir" do cabeçalho. */
export function EditToggle({ edit }) {
  return edit.editing ? (
    <button type="button" className="btn btn--small" onClick={edit.finish}>
      Concluir
    </button>
  ) : (
    <button type="button" className="btn btn--ghost btn--small edit-toggle" onClick={edit.start}>
      <Icon name="edit" size={16} />
      Editar
    </button>
  );
}
