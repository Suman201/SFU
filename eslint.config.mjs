import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';

// The backend retains its own type-aware rules in apps/backend/eslint.config.mjs.
// Both Angular applications (including the shared desktop renderer) use this
// source configuration, discovered from their workspace lint commands.
export default defineConfig([
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '**/.angular/**',
      'reports/**',
      'test-results/**',
    ],
  },
  {
    files: ['apps/frontend/src/**/*.ts', 'apps/admin-portal/src/**/*.ts'],
    extends: [js.configs.recommended, ...tsPlugin.configs['flat/recommended']],
    languageOptions: {
      parser: tsParser,
      ecmaVersion: 'latest',
      sourceType: 'module',
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['error', {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^_',
      }],
    },
  },
  {
    files: ['apps/frontend/src/**/*.spec.ts', 'apps/admin-portal/src/**/*.spec.ts'],
    rules: {
      // Test doubles may intentionally model only a small part of a dependency.
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
]);
