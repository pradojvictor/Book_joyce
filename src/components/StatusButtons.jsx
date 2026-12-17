import { Icon } from './Icon.jsx';
import { useLibrary } from './LibraryProvider.jsx';

const BUTTONS = [
  { flag: 'wishlist', icon: 'heart', label: 'Quero', on: 'Na lista de desejos', off: 'Adicionar à lista de desejos' },
  { flag: 'owned', icon: 'books', label: 'Tenho', on: 'Na minha biblioteca', off: 'Marcar como adquirido' },
  { flag: 'read', icon: 'check', label: 'Já li', on: 'Lido', off: 'Marcar como lido' },
];

/**
 * Os três botões de status (Quero / Tenho / Já li) de um livro.
 * variant "compact": só ícones (cards da busca). "full": ícone + texto (ficha do livro).
 */
export function StatusButtons({ book, variant = 'full' }) {
  const { lists, update } = useLibrary();
  const saved = lists.byId.get(book.id);

  return (
    <div className={`status-buttons status-buttons--${variant}`} role="group" aria-label="Status do livro">
      {BUTTONS.map(({ flag, icon, label, on, off }) => {
        const pressed = Boolean(saved?.[flag]);
        return (
          <button
            key={flag}
            type="button"
            className={`status-btn status-btn--${flag}`}
            aria-pressed={pressed}
            title={pressed ? on : off}
            aria-label={variant === 'compact' ? (pressed ? on : off) : undefined}
            onClick={(event) => {
              event.stopPropagation();
              update(saved ?? book, { [flag]: !pressed });
            }}
          >
            <Icon name={icon} size={18} filled={pressed && flag === 'wishlist'} />
            {variant === 'full' && <span>{label}</span>}
          </button>
        );
      })}
    </div>
  );
}
