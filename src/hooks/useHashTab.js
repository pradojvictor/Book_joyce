import { useCallback, useEffect, useState } from 'react';

// Abas pelo endereço (#/desejos, #/buscar): o botão voltar e o recarregar funcionam.
export const TABS = ['biblioteca', 'desejos', 'buscar'];

function readTab() {
  const tab = window.location.hash.replace(/^#\/?/, '');
  return TABS.includes(tab) ? tab : 'biblioteca';
}

export function tabHref(tab) {
  return tab === 'biblioteca' ? '#/' : `#/${tab}`;
}

export function useHashTab() {
  const [tab, setTabState] = useState(readTab);

  useEffect(() => {
    const onChange = () => {
      setTabState(readTab());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const setTab = useCallback((next) => {
    window.location.hash = tabHref(next);
  }, []);

  return [tab, setTab];
}
