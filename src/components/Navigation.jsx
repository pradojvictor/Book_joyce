import { useEffect, useRef, useState } from 'react';
import { logout } from '../services/auth.js';
import { tabHref } from '../hooks/useHashTab.js';
import { Icon } from './Icon.jsx';
import { LampPull } from './LampPull.jsx';
import { useLibrary } from './LibraryProvider.jsx';

function useTabs() {
  const { lists } = useLibrary();
  return [
    { id: 'biblioteca', label: 'Biblioteca', icon: 'books', count: lists.library.length },
    { id: 'desejos', label: 'Desejos', icon: 'heart', count: lists.wishlist.length },
    { id: 'buscar', label: 'Buscar', icon: 'search' },
  ];
}

/** Barra do topo: marca, abas (no computador) e menu da conta. */
export function TopBar({ tab }) {
  const tabs = useTabs();
  return (
    <header className="topbar">
      <a href="#/" className="topbar__brand">
        <img src="/favicon.svg" alt="" width="28" height="28" />
        <span>Minha Biblioteca</span>
      </a>
      <nav className="topbar__tabs" aria-label="Seções">
        {tabs.map((t) => (
          <a key={t.id} href={tabHref(t.id)} className="topbar__tab" aria-current={tab === t.id ? 'page' : undefined}>
            {t.label}
            {t.count > 0 && <span className="count">{t.count}</span>}
          </a>
        ))}
      </nav>
      <LampPull />
      <AccountMenu />
    </header>
  );
}

/** Abas no rodapé (celular). */
export function BottomNav({ tab }) {
  const tabs = useTabs();
  return (
    <nav className="bottomnav" aria-label="Seções">
      {tabs.map((t) => (
        <a key={t.id} href={tabHref(t.id)} className="bottomnav__tab" aria-current={tab === t.id ? 'page' : undefined}>
          <Icon name={t.icon} size={22} filled={t.id === 'desejos' && tab === t.id} />
          <span>{t.label}</span>
        </a>
      ))}
    </nav>
  );
}

function AccountMenu() {
  const { user } = useLibrary();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const initial = (user.displayName || user.email || '?').trim()[0].toUpperCase();

  return (
    <div className="account" ref={ref}>
      <button
        type="button"
        className="account__button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Conta"
        onClick={() => setOpen((v) => !v)}
      >
        {user.photoURL ? (
          <img src={user.photoURL} alt="" referrerPolicy="no-referrer" />
        ) : (
          <span className="account__initial">{initial}</span>
        )}
      </button>
      {open && (
        <div className="account__menu" role="menu">
          <div className="account__who">
            <strong>{user.displayName || 'Leitor(a)'}</strong>
            <span>{user.email}</span>
          </div>
          <button type="button" role="menuitem" className="account__logout" onClick={() => logout()}>
            <Icon name="logout" size={18} />
            Sair
          </button>
        </div>
      )}
    </div>
  );
}
