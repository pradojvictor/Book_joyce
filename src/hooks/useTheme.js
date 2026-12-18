import { useCallback, useSyncExternalStore } from 'react';

// Três temas, na ordem em que a cordinha do abajur passa por eles:
//   claro (papel, luz acesa) → céu (azul brilhante) → escuro (luz apagada) → claro…
// O index.html já aplica o tema salvo antes da página aparecer; aqui só trocamos.

export const THEMES = ['light', 'sky', 'dark'];
export const THEME_NAMES = { light: 'Claro', sky: 'Céu', dark: 'Escuro' };

const STORAGE_KEY = 'tema';
const BAR_COLORS = { light: '#f6f0e6', sky: '#8ee0ff', dark: '#1c1714' };
const listeners = new Set();
let fadeTimer;

function currentTheme() {
  const t = document.documentElement.dataset.theme;
  return THEMES.includes(t) ? t : 'light';
}

function savedTheme() {
  try {
    const t = localStorage.getItem(STORAGE_KEY);
    return THEMES.includes(t) ? t : null;
  } catch {
    return null;
  }
}

/** O tema que vem depois deste na cordinha. */
export function nextTheme(theme) {
  return THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
}

/** Troca o tema. `fade` faz as cores mudarem devagar, como uma luz acendendo. */
export function applyTheme(theme, { save = true, fade = false } = {}) {
  const root = document.documentElement;
  if (fade) {
    root.classList.add('theme-fade');
    clearTimeout(fadeTimer);
    fadeTimer = setTimeout(() => root.classList.remove('theme-fade'), 700);
  }
  root.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLORS[theme]);
  if (save) {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // modo privado: vale só nesta visita
    }
  }
  listeners.forEach((notify) => notify());
}

// Enquanto a pessoa não escolher um tema, acompanha o do sistema (claro ou escuro).
if (typeof window !== 'undefined' && window.matchMedia) {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', (e) => {
    if (!savedTheme()) applyTheme(e.matches ? 'dark' : 'light', { save: false, fade: true });
  });
}

function subscribe(notify) {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, currentTheme);
  const cycle = useCallback(() => applyTheme(nextTheme(currentTheme()), { fade: true }), []);
  return { theme, next: nextTheme(theme), cycle };
}
