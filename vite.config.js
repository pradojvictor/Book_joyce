import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    // Estes precisam dos emuladores do Firebase: rodam à parte com `npm run test:emulators`.
    exclude: ['node_modules/**', 'tests/**/*.rules.test.js', 'tests/**/*.emulator.test.js'],
  },
});
