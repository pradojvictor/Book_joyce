import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { THEME_NAMES, useTheme } from '../hooks/useTheme.js';

const MAX_PULL = 46; // quanto a cordinha estica ao arrastar (px)
const TRIGGER = 18; // puxou mais que isso e soltou → troca o tema
const TAP = 4; // movimento menor que isso conta como clique

// Quando o aparelho pede "reduzir movimento" (Android: Remover animações; Windows: Efeitos de
// animação desligados), a cordinha não balança: só dá um puxão curto, e a luz ainda acende.
function reducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

// O que acontece ao puxar, em cada tema (a cordinha passa por claro → céu → escuro).
const HINTS = { light: 'Puxe para o céu', sky: 'Puxe para apagar', dark: 'Puxe para acender' };

/**
 * Cordinha de abajur que troca o tema: claro → céu → escuro → claro.
 * Clique (ou Enter/Espaço) dá um puxão; também dá para arrastar para baixo e soltar.
 */
export function LampPull() {
  const { theme, next, cycle } = useTheme();
  const swingRef = useRef(null); // balança (gira a partir do alto)
  const cordRef = useRef(null); // estica (desce e volta)
  const glowRef = useRef(null);
  const drag = useRef(null);
  const skipClick = useRef(false);

  function switchTheme() {
    const to = next;
    cycle();
    // escuro → claro: a luz acende (brilho quente); claro → céu: um clarão azul.
    // É só um brilho que aparece e some (sem movimento), então vale também com "reduzir movimento".
    if (to !== 'dark' && glowRef.current) {
      const knob = cordRef.current.getBoundingClientRect();
      glowRef.current.style.setProperty('--glow-x', `${knob.left + knob.width / 2}px`);
      glowRef.current.dataset.to = to;
      glowRef.current.animate([{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 0 }], {
        duration: reducedMotion() ? 800 : 1100,
        easing: 'ease-out',
      });
    }
  }

  function swing(fromDeg = 0, strength = 6) {
    const a = strength * (fromDeg < 0 ? -1 : 1);
    swingRef.current?.animate(
      [
        { transform: `rotate(${fromDeg}deg)` },
        { transform: `rotate(${-a}deg)` },
        { transform: `rotate(${a * 0.62}deg)` },
        { transform: `rotate(${-a * 0.36}deg)` },
        { transform: `rotate(${a * 0.18}deg)` },
        { transform: `rotate(${-a * 0.07}deg)` },
        { transform: 'rotate(0deg)' },
      ],
      { duration: 1900, easing: 'ease-out' },
    );
  }

  function springBack(fromPx) {
    cordRef.current?.animate(
      [
        { transform: `translateY(${fromPx}px)` },
        { transform: 'translateY(-5px)', offset: 0.45 },
        { transform: 'translateY(2px)', offset: 0.75 },
        { transform: 'translateY(0)' },
      ],
      { duration: 520, easing: 'ease-out' },
    );
  }

  // Clique ou teclado: um puxão curto. O tema troca na hora; a animação acompanha.
  function handleClick() {
    if (skipClick.current) {
      skipClick.current = false;
      return;
    }
    switchTheme();
    if (reducedMotion()) {
      // puxão curto, sem balançar
      cordRef.current?.animate(
        [
          { transform: 'translateY(0)' },
          { transform: 'translateY(8px)', offset: 0.4 },
          { transform: 'translateY(0)' },
        ],
        { duration: 320, easing: 'ease-out' },
      );
      return;
    }
    cordRef.current?.animate(
      [
        { transform: 'translateY(0)' },
        { transform: 'translateY(20px)', offset: 0.22 },
        { transform: 'translateY(-5px)', offset: 0.55 },
        { transform: 'translateY(2px)', offset: 0.8 },
        { transform: 'translateY(0)' },
      ],
      { duration: 680, easing: 'ease-out' },
    );
    swing(0, 5);
  }

  // Arrastar: a cordinha segue o dedo (para baixo estica, para os lados inclina).
  function handlePointerDown(e) {
    if (e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId); // continua seguindo mesmo se o dedo sair do puxador
    } catch {
      // ponteiro já solto
    }
    drag.current = { x: e.clientX, y: e.clientY, dy: 0, angle: 0, moved: false };
  }

  function handlePointerMove(e) {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < TAP) return;
    d.moved = true;
    d.dy = Math.max(0, Math.min(MAX_PULL, dy * 0.8));
    d.angle = Math.max(-14, Math.min(14, -dx * 0.18));
    cordRef.current.style.transform = `translateY(${d.dy}px)`;
    swingRef.current.style.transform = `rotate(${d.angle}deg)`;
  }

  function handlePointerUp(e) {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return; // foi um clique: o onClick cuida
    skipClick.current = e.type === 'pointerup'; // depois de arrastar, o navegador ainda manda um clique
    cordRef.current.style.transform = '';
    swingRef.current.style.transform = '';
    if (d.dy > TRIGGER) switchTheme();
    if (reducedMotion()) {
      // volta para o lugar, sem quicar nem balançar
      const back = { duration: 220, easing: 'ease-out' };
      cordRef.current?.animate(
        [{ transform: `translateY(${d.dy}px)` }, { transform: 'translateY(0)' }],
        back,
      );
      swingRef.current?.animate(
        [{ transform: `rotate(${d.angle}deg)` }, { transform: 'rotate(0deg)' }],
        back,
      );
      return;
    }
    springBack(d.dy);
    swing(d.angle, Math.max(Math.abs(d.angle), d.dy > TRIGGER ? 5 : 2));
  }

  return (
    <div className="lamp">
      {createPortal(<span className="lamp-glow" ref={glowRef} aria-hidden="true" />, document.body)}
      <div className="lamp__swing" ref={swingRef}>
        <div className="lamp__cord" ref={cordRef}>
          <span className="lamp__chain" aria-hidden="true" />
          <button
            type="button"
            className="lamp__pull"
            aria-label={`Tema ${THEME_NAMES[theme].toLowerCase()}. Trocar para ${THEME_NAMES[next].toLowerCase()}`}
            title={`Tema: ${THEME_NAMES[theme]}`}
            onClick={handleClick}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            <PullKnob />
          </button>
        </div>
      </div>
      <span className="lamp__hint" aria-hidden="true">
        {HINTS[theme]}
      </span>
    </div>
  );
}

/** Puxador de porcelana com tampas de latão. */
function PullKnob() {
  return (
    <svg viewBox="0 0 24 58" width="29" height="70" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="lamp-brass" x1="0" x2="1">
          <stop offset="0" stopColor="#6e4f1f" />
          <stop offset="0.35" stopColor="#ecd38f" />
          <stop offset="0.62" stopColor="#b88a3d" />
          <stop offset="1" stopColor="#5f431a" />
        </linearGradient>
        <radialGradient id="lamp-porcelain" cx="0.36" cy="0.4" r="0.78">
          <stop offset="0" stopColor="#fffdf7" />
          <stop offset="0.45" stopColor="#f2e8d4" />
          <stop offset="1" stopColor="#b9a681" />
        </radialGradient>
      </defs>
      {/* argola */}
      <ellipse cx="12" cy="2.3" rx="1.5" ry="1.9" fill="none" stroke="url(#lamp-brass)" strokeWidth="1.1" />
      {/* tampa de cima */}
      <rect x="9.6" y="4" width="4.8" height="3.2" rx="1" fill="url(#lamp-brass)" />
      <path d="M8.6 7.1h6.8l1.3 4.3H7.3z" fill="url(#lamp-brass)" />
      <rect x="6.9" y="11.1" width="10.2" height="1.7" rx="0.85" fill="url(#lamp-brass)" />
      {/* porcelana */}
      <path
        d="M8.3 12.7C7.7 19 4 25.6 4 33.4 4 40.3 7.6 45 12 45s8-4.7 8-11.6c0-7.8-3.7-14.4-4.3-20.7z"
        fill="url(#lamp-porcelain)"
      />
      <path
        d="M8.8 18.6c-1.7 3.7-2.6 7.7-2.3 11.8"
        fill="none"
        stroke="#fff"
        strokeOpacity="0.75"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      {/* tampa de baixo */}
      <rect x="7.5" y="44" width="9" height="1.8" rx="0.9" fill="url(#lamp-brass)" />
      <path d="M8.7 45.7h6.6l-1.6 4h-3.4z" fill="url(#lamp-brass)" />
      <ellipse cx="12" cy="51.3" rx="2.6" ry="2" fill="url(#lamp-brass)" />
      <circle cx="12" cy="54.6" r="1.3" fill="url(#lamp-brass)" />
    </svg>
  );
}
