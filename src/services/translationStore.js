// Traduções de sinopse guardadas na conta: users/{uid}/translations/{bookId}
// Assim a mesma sinopse não gasta o limite diário do tradutor em cada aparelho.

import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../config/firebase.js';

/** @param {string} uid */
export function translationStore(uid) {
  const ref = (bookId) => doc(db, 'users', uid, 'translations', bookId);
  return {
    async get(bookId) {
      const snap = await getDoc(ref(bookId));
      return snap.exists() ? snap.data() : null;
    },
    set(bookId, { source, text, from }) {
      return setDoc(ref(bookId), { source, text, from, updatedAt: serverTimestamp() });
    },
  };
}
