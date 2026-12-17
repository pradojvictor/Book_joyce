import { defineConfig } from 'vite';

export default defineConfig({
  test: {
    // Estes precisam dos emuladores do Firebase: rodam à parte com `npm run test:emulators`.
    exclude: ['node_modules/**', 'tests/**/*.rules.test.js', 'tests/**/*.emulator.test.js'],
  },
});
