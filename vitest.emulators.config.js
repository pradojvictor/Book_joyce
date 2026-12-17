import { defineConfig } from 'vitest/config';

// Testes que precisam dos emuladores do Firebase (Auth + Firestore).
// Rodar com `npm run test:emulators`, que sobe os emuladores e roda estes arquivos.
export default defineConfig({
  test: {
    include: ['tests/**/*.rules.test.js', 'tests/**/*.emulator.test.js'],
    fileParallelism: false, // os testes de regras limpam o banco do emulador
    testTimeout: 15000,
    env: {
      VITE_FIREBASE_PROJECT_ID: 'demo-book-list', // "demo-": só existe no emulador
      VITE_FIREBASE_API_KEY: 'demo-key',
      VITE_FIREBASE_AUTH_DOMAIN: 'demo-book-list.firebaseapp.com',
      VITE_FIREBASE_APP_ID: 'demo-app',
      VITE_USE_EMULATORS: 'true',
    },
  },
});
