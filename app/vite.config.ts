import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import process from 'node:process';

const host = process.env.TAURI_DEV_HOST;

// Vite-Einstellungen für `tauri dev` / `tauri build` (Tauri-Vorlage): fester Port, Rust-Fehler nicht überdecken,
// src-tauri nicht beobachten.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: 'ws', host, port: 1421 } : undefined,
    watch: { ignored: ['**/src-tauri/**'] },
    // Die Klangbibliothek (instruments.json) liegt außerhalb von app/ im Repo.
    fs: { allow: ['..'] },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    setupFiles: ['src/test-uhr.ts'], // Season-Uhr nach dem Stichtag (logik/season.ts)
  },
});
