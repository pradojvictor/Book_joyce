import { useEffect, useState } from 'react';
import { BookSheet } from './components/BookSheet.jsx';
import { LibraryProvider } from './components/LibraryProvider.jsx';
import { LoginScreen } from './components/LoginScreen.jsx';
import { BottomNav, TopBar } from './components/Navigation.jsx';
import { ToastProvider } from './components/Toasts.jsx';
import { useAuth } from './hooks/useAuth.js';
import { useHashTab } from './hooks/useHashTab.js';
import { GiftListPage } from './pages/GiftListPage.jsx';
import { LibraryPage } from './pages/LibraryPage.jsx';
import { SearchPage } from './pages/SearchPage.jsx';
import { WishlistPage } from './pages/WishlistPage.jsx';
import { shareIdFromHash } from './services/share.js';

/** Link da lista de presentes (#/presentes/{id}) aberto agora, ou null. */
function useGiftRoute() {
  const [shareId, setShareId] = useState(() => shareIdFromHash());
  useEffect(() => {
    const onChange = () => setShareId(shareIdFromHash());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return shareId;
}

export default function App() {
  const shareId = useGiftRoute();
  const { user, loading } = useAuth();

  // lista de presentes: aberta para quem tem o link, sem login
  if (shareId) {
    return (
      <ToastProvider>
        <GiftListPage shareId={shareId} />
      </ToastProvider>
    );
  }

  if (loading) {
    return (
      <div className="splash" role="status" aria-label="Carregando">
        <img src="/favicon.svg" alt="" width="64" height="64" />
      </div>
    );
  }

  if (!user) return <LoginScreen />;

  return (
    <ToastProvider>
      <LibraryProvider key={user.uid} user={user}>
        <Shell />
      </LibraryProvider>
    </ToastProvider>
  );
}

function Shell() {
  const [tab] = useHashTab();
  const [openBook, setOpenBook] = useState(null);

  // As três abas ficam montadas: trocar de aba não perde a busca nem a rolagem das capas.
  return (
    <>
      <a className="skip-link" href="#conteudo">
        Pular para o conteúdo
      </a>
      <TopBar tab={tab} />
      <main id="conteudo" className="main">
        <LibraryPage hidden={tab !== 'biblioteca'} onOpenBook={setOpenBook} />
        <WishlistPage hidden={tab !== 'desejos'} onOpenBook={setOpenBook} />
        <SearchPage hidden={tab !== 'buscar'} onOpenBook={setOpenBook} />
      </main>
      <BottomNav tab={tab} />
      <BookSheet book={openBook} onClose={() => setOpenBook(null)} />
    </>
  );
}
