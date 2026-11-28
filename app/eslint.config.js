// ESLint für die Oberfläche (seit 2026-11-20; vorher liefen die `eslint-disable`-Kommentare ins Leere). Geprüft werden
// TypeScript und React-Hooks, seit der Umstellung der Bedienlogik auf TypeScript auch `logik/maschine.ts`.
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  { ignores: ['dist/**', 'src-tauri/**', 'public/**', 'test-results/**', 'playwright-report/**'] },
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}', 'e2e/**/*.ts'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      // Ein führender Unterstrich heißt hier wie bei TypeScript (`noUnusedParameters`): bewusst ungenutzt.
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_' }],
    },
  },
  // Die Bedienlogik stammt aus dem Mockup und schreibt ihre Rückrufe als `function`; dort steht `self` für die Maschine.
  // Die Regel fällt weg, sobald die Datei geteilt ist und die Rückrufe Pfeilfunktionen sind.
  { files: ['src/logik/maschine.ts'], rules: { '@typescript-eslint/no-this-alias': 'off' } },
  // Die Browser-Tests greifen über `globalThis.__groovebox` in die ungetypte Bedienlogik; dort ist `any` der ehrliche Typ.
  { files: ['e2e/**/*.ts'], rules: { '@typescript-eslint/no-explicit-any': 'off' } },
);
