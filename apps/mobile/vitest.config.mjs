import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Match Expo's app-local alias when exercising hooks and screens outside Metro.
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)) } },
});
