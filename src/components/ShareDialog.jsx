import { useEffect, useRef, useState } from 'react';
import { shareUrl } from '../services/share.js';
import { Icon } from './Icon.jsx';
import { useLibrary } from './LibraryProvider.jsx';
import { useToast } from './Toasts.jsx';

/**
 * Lista de presentes: cria (ou desativa) um link só de leitura da lista de desejos,
 * para a família ver sem precisar entrar.
 */
export function ShareDialog({ open, onClose }) {
  const ref = useRef(null);
  const { profile, share, lists } = useLibrary();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const url = profile.shareId ? shareUrl(profile.shareId) : '';

  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
    if (!open) setConfirmOff(false);
  }, [open]);

  const run = async (action, done) => {
    setBusy(true);
    try {
      await action();
      if (done) toast(done);
    } catch (error) {
      console.error(error);
      toast('Não deu para salvar. Confira a internet e tente de novo.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const copy = () =>
    navigator.clipboard?.writeText(url).then(
      () => toast('Link copiado'),
      () => toast('Não deu para copiar. Selecione o link e copie à mão.', 'error'),
    );

  const send = () =>
    navigator
      .share({ title: 'Minha lista de desejos', text: 'Os livros que eu quero ganhar:', url })
      .catch((error) => error.name !== 'AbortError' && copy());

  return (
    <dialog
      ref={ref}
      className="dialog share-dialog"
      aria-labelledby="share-title"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current.close()}
    >
      <div className="dialog__inner">
        <button type="button" className="icon-btn dialog__close" aria-label="Fechar" onClick={() => ref.current.close()}>
          <Icon name="close" size={20} />
        </button>
        <span className="dialog__badge" aria-hidden="true">
          <Icon name="gift" size={26} />
        </span>
        <h2 id="share-title">Lista de presentes</h2>
        <p className="dialog__lead">
          Um link para a família e os amigos verem sua lista de desejos, sem precisar entrar. Quem tiver o link vê só
          esta lista ({lists.wishlist.length.toLocaleString('pt-BR')} {lists.wishlist.length === 1 ? 'livro' : 'livros'}
          ), com onde comprar. Sua biblioteca e suas anotações continuam só suas.
        </p>

        {profile.shareId ? (
          <>
            <div className="share-link">
              <input
                type="text"
                readOnly
                value={url}
                aria-label="Link da lista de presentes"
                onFocus={(e) => e.target.select()}
              />
              <button type="button" className="btn btn--small" onClick={copy}>
                <Icon name="copy" size={16} />
                Copiar
              </button>
            </div>
            <div className="share-actions">
              {typeof navigator.share === 'function' && (
                <button type="button" className="btn btn--ghost btn--small" onClick={send}>
                  <Icon name="share" size={16} />
                  Enviar…
                </button>
              )}
              <a className="btn btn--ghost btn--small" href={url} target="_blank" rel="noreferrer">
                <Icon name="external" size={16} />
                Ver como fica
              </a>
            </div>
            <p className="share-note">A lista do link se atualiza sozinha quando você muda seus desejos.</p>
            {confirmOff ? (
              <p className="share-off">
                O link atual vai parar de funcionar.{' '}
                <button
                  type="button"
                  className="link-btn link-btn--danger"
                  disabled={busy}
                  onClick={() => run(() => share.disable(profile.shareId), 'Link desativado')}
                >
                  Desativar
                </button>{' '}
                <button type="button" className="link-btn" onClick={() => setConfirmOff(false)}>
                  Cancelar
                </button>
              </p>
            ) : (
              <p className="share-off">
                <button type="button" className="link-btn link-btn--muted" onClick={() => setConfirmOff(true)}>
                  Desativar o link
                </button>
              </p>
            )}
          </>
        ) : (
          <button
            type="button"
            className="btn"
            disabled={busy || !profile.loaded}
            onClick={() => run(() => share.enable(), 'Link da lista de presentes criado')}
          >
            <Icon name="gift" size={18} />
            {busy ? 'Criando…' : 'Criar link'}
          </button>
        )}
      </div>
    </dialog>
  );
}
