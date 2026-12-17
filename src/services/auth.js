import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth } from '../config/firebase.js';

/** Abre a janela de login do Google. Resolve com o usuário logado. */
export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' }); // sempre deixa escolher a conta
  const { user } = await signInWithPopup(auth, provider);
  return user;
}

export function logout() {
  return signOut(auth);
}

/**
 * Avisa sempre que a pessoa entra ou sai (e uma vez ao abrir o site).
 * O login fica salvo no navegador, então ao voltar ela já entra logada.
 * @param {(user: import('firebase/auth').User | null) => void} callback
 * @returns {() => void} chame para parar de ouvir
 */
export function watchUser(callback) {
  return onAuthStateChanged(auth, callback);
}

export function currentUser() {
  return auth.currentUser;
}
