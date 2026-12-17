import { useState } from 'react';
import { signInWithGoogle } from '../services/auth.js';
import { coverUrl } from '../services/openLibrary.js';
import { loginErrorMessage } from '../lib/text.js';
import { GoogleLogo } from './Icon.jsx';

// Capas de edições brasileiras populares (Open Library), só para o fundo do login.
// Algumas coloridas e outras cinza, como na biblioteca (lidos x não lidos).
const BACKDROP = [
  15155851, 15139462, 12372777, 15257493, 12370327, 14849956, 12369648, 15163080, 12919316,
  15064622, 15101574, 15088430, 14956631, 9372651, 15145121, 15258383, 15129603, 7357497,
  15096605, 14844157,
];
const TILES = Array.from({ length: 48 }, (_, i) => BACKDROP[(i * 7) % BACKDROP.length]);

export function LoginScreen() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function handleLogin() {
    setBusy(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (e) {
      console.error(e);
      setError(loginErrorMessage(e));
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <div className="login__wall" aria-hidden="true">
        {TILES.map((id, i) => (
          <img key={i} src={coverUrl(id, 'M')} alt="" className={i % 3 === 1 ? '' : 'is-unread'} />
        ))}
      </div>

      <main className="login__card">
        <img src="/favicon.svg" alt="" width="56" height="56" className="login__logo" />
        <h1>Minha Biblioteca</h1>
        <p className="login__lead">
          Sua estante, os livros que você já leu e a sua lista de desejos — em qualquer lugar.
        </p>
        <button type="button" className="btn-google" onClick={handleLogin} disabled={busy}>
          <GoogleLogo />
          {busy ? 'Entrando…' : 'Entrar com Google'}
        </button>
        {error && (
          <p className="login__error" role="alert">
            {error}
          </p>
        )}
      </main>
    </div>
  );
}
