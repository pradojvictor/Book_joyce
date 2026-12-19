import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

const ToastContext = createContext(() => {});

/** Avisos curtos no rodapé ("“O Hobbit” está na sua biblioteca"). */
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(1);

  const show = useCallback((message, tone = 'info') => {
    const id = nextId.current++;
    setToasts((list) => [...list.slice(-2), { id, message, tone }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), tone === 'error' ? 6000 : 3000);
  }, []);

  // Os avisos ficam numa "camada de cima" (popover) para aparecer também por cima
  // das janelas abertas (ficha do livro, lista de presentes…). A cada aviso novo,
  // a camada volta para o topo.
  const ref = useRef(null);
  const last = toasts.at(-1)?.id;
  useEffect(() => {
    const el = ref.current;
    if (!el?.showPopover) return;
    try {
      if (el.matches(':popover-open')) el.hidePopover();
      el.showPopover();
    } catch {
      // navegador sem popover: os avisos aparecem como antes
    }
  }, [last]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div ref={ref} className="toasts" role="status" aria-live="polite" popover="manual">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast--${t.tone}`}>
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
