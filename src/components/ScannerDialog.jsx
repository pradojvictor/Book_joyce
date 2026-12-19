import { useEffect, useRef, useState } from 'react';
import { cameraErrorMessage, getBarcodeDetector } from '../lib/barcode.js';
import { findByIsbn, normalizeIsbn } from '../services/books.js';
import { Icon } from './Icon.jsx';

const SCAN_EVERY = 180; // ms entre uma leitura e outra

/**
 * Câmera para ler o código de barras (ISBN) de um livro, na livraria por exemplo.
 * Achou: onFound(book). Também dá para digitar o ISBN.
 * onManual(isbn): o ISBN não existe nas fontes; abre o formulário de livro à mão.
 */
export function ScannerDialog({ open, onClose, onFound, onManual }) {
  const ref = useRef(null);
  const [round, setRound] = useState(0); // "Ler outro": recomeça com a câmera ligada

  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="dialog scanner-dialog"
      aria-labelledby="scanner-title"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current.close()}
    >
      {open && (
        <Scanner
          key={round}
          close={() => ref.current?.close()}
          restart={() => setRound((n) => n + 1)}
          onFound={onFound}
          onManual={onManual}
        />
      )}
    </dialog>
  );
}

function Scanner({ close, restart, onFound, onManual }) {
  const videoRef = useRef(null);
  const [camera, setCamera] = useState({ status: 'starting' }); // starting | on | error | off
  const [lookup, setLookup] = useState({ status: 'idle' }); // idle | looking | notfound | error
  const [typed, setTyped] = useState('');
  const [typedError, setTypedError] = useState('');
  const stopRef = useRef(() => {});
  const lookupRef = useRef(null);

  const search = async (isbn) => {
    stopRef.current();
    lookupRef.current?.abort();
    const controller = new AbortController();
    lookupRef.current = controller;
    setLookup({ status: 'looking', isbn });
    try {
      const book = await findByIsbn(isbn, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (book) {
        close();
        onFound(book, isbn);
      } else {
        setLookup({ status: 'notfound', isbn });
      }
    } catch (error) {
      if (error.name === 'AbortError') return;
      console.error(error);
      setLookup({ status: 'error', isbn });
    }
  };
  const searchRef = useRef(search);
  searchRef.current = search;

  // liga a câmera e lê o código de barras de tempos em tempos
  useEffect(() => {
    let stream = null;
    let timer = null;
    let stopped = false;

    const stop = () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      setCamera((c) => (c.status === 'on' || c.status === 'starting' ? { status: 'off' } : c));
    };
    stopRef.current = stop;

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCamera({ status: 'error', message: cameraErrorMessage({ name: 'NotFoundError' }) });
        return;
      }
      try {
        const [media, detector] = await Promise.all([
          navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          }),
          getBarcodeDetector(),
        ]);
        if (stopped) {
          media.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = media;
        const video = videoRef.current;
        video.srcObject = media;
        await video.play();
        setCamera({ status: 'on' });

        const tick = async () => {
          if (stopped) return;
          try {
            if (video.readyState >= 2) {
              const codes = await detector.detect(video);
              const isbn = codes.map((c) => normalizeIsbn(c.rawValue)).find(Boolean);
              if (isbn && !stopped) {
                navigator.vibrate?.(60);
                searchRef.current(isbn);
                return;
              }
            }
          } catch (error) {
            console.warn('Leitura do código de barras falhou:', error);
          }
          timer = setTimeout(tick, SCAN_EVERY);
        };
        tick();
      } catch (error) {
        console.error(error);
        if (!stopped) setCamera({ status: 'error', message: cameraErrorMessage(error) });
      }
    })();

    return () => {
      stop();
      lookupRef.current?.abort();
    };
  }, []);

  return (
    <div className="dialog__inner scanner">
      <button type="button" className="icon-btn dialog__close" aria-label="Fechar" onClick={close}>
        <Icon name="close" size={20} />
      </button>
      <h2 id="scanner-title">Ler código de barras</h2>
      <p className="dialog__lead">Aponte para o código de barras do livro (fica na contracapa, com o ISBN).</p>

      <div className={`scanner__view is-${camera.status}`}>
        <video ref={videoRef} playsInline muted autoPlay aria-label="Imagem da câmera" />
        {camera.status === 'on' && lookup.status === 'idle' && <span className="scanner__frame" aria-hidden="true" />}
        {camera.status === 'starting' && <p className="scanner__msg">Abrindo a câmera…</p>}
        {camera.status === 'error' && (
          <p className="scanner__msg">
            <Icon name="barcode" size={28} />
            {camera.message}
          </p>
        )}
        {lookup.status === 'looking' && (
          <p className="scanner__msg scanner__msg--over" role="status">
            Procurando o ISBN {lookup.isbn}…
          </p>
        )}
      </div>

      {lookup.status === 'notfound' && (
        <div className="scanner__result" role="alert">
          <p>
            Não encontramos o ISBN <strong>{lookup.isbn}</strong> nas fontes de livros.
          </p>
          <div className="scanner__actions">
            <button
              type="button"
              className="btn btn--small"
              onClick={() => {
                close();
                onManual(lookup.isbn);
              }}
            >
              <Icon name="plus" size={16} />
              Adicionar à mão
            </button>
            <button type="button" className="btn btn--ghost btn--small" onClick={restart}>
              Ler outro
            </button>
          </div>
        </div>
      )}
      {lookup.status === 'error' && (
        <div className="scanner__result" role="alert">
          <p>Não deu para procurar agora. Confira a internet.</p>
          <button type="button" className="btn btn--small" onClick={() => search(lookup.isbn)}>
            Tentar de novo
          </button>
        </div>
      )}

      <form
        className="scanner__typed"
        onSubmit={(e) => {
          e.preventDefault();
          const isbn = normalizeIsbn(typed);
          if (!isbn) {
            setTypedError('Esse ISBN não parece certo. Confira os números (10 ou 13 dígitos).');
            return;
          }
          setTypedError('');
          search(isbn);
        }}
      >
        <label htmlFor="scanner-isbn">Ou digite o ISBN</label>
        <div className="scanner__typed-row">
          <input
            id="scanner-isbn"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            placeholder="978…"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            aria-invalid={Boolean(typedError)}
            aria-describedby={typedError ? 'scanner-isbn-error' : undefined}
          />
          <button type="submit" className="btn btn--small" disabled={!typed.trim() || lookup.status === 'looking'}>
            Procurar
          </button>
        </div>
        {typedError && (
          <p id="scanner-isbn-error" className="field-error">
            {typedError}
          </p>
        )}
      </form>
    </div>
  );
}
