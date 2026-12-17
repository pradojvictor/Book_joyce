import { useEffect, useState } from 'react';
import { BookSheet } from './components/BookSheet.jsx';
import { LibraryProvider } from './components/LibraryProvider.jsx';
import { LoginScreen } from './components/LoginScreen.jsx';
import { BottomNav, TopBar } from './components/Navigation.jsx';
import { ToastProvider } from './components/Toasts.jsx';
import { useAuth } from './hooks/useAuth.js';
import { useHashTab } from './hooks/useHashTab.js';
import { LibraryPage } from './pages/LibraryPage.jsx';
import { SearchPage } from './pages/SearchPage.jsx';
import { WishlistPage } from './pages/WishlistPage.jsx';

export default function App() {
  const { user, loading } = useAuth();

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

  // A cor de fundo da página acompanha a aba (escura na biblioteca).
  useEffect(() => {
    document.documentElement.dataset.tab = tab;
  }, [tab]);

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
