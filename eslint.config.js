// ESLint for the site, editor and shared code. `just lint-code` runs it, and `just verify`
// runs that for the pull request check and the deploy. `astro check` covers .astro files.
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  { ignores: ['dist/', '.astro/', 'prototypes/'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  { files: ['**/*.{js,mjs}'], languageOptions: { globals: globals.node } },
  { files: ['src/scripts/**/*.js'], languageOptions: { globals: globals.browser } },
  {
    // A promise nobody awaits loses its errors. Mark a deliberate one with `void`.
    files: ['**/*.{ts,tsx}'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: { '@typescript-eslint/no-floating-promises': 'error' },
  },
);
