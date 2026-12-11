import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '.next/**',
      'node_modules/**',
      'out/**',
      'next-env.d.ts',
      'test-results/**',
      'playwright-report/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      'no-undef': 'off',
    },
  },
  {
    files: ['src/lib/import/**/*.ts', 'src/workers/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'node:*',
                'fs',
                'fs/*',
                'path',
                'path/*',
                'stream',
                'stream/*',
                'zlib',
                'buffer',
                'child_process',
                'http',
                'https',
                'net',
                'yauzl',
                'server-only',
                'next/server',
                '@supabase/*',
              ],
              message:
                'Browser-local import code must not depend on Node-only, server-only or remote-service modules.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: 'The local import path must not make network requests.' },
        {
          name: 'XMLHttpRequest',
          message: 'The local import path must not make network requests.',
        },
        { name: 'WebSocket', message: 'The local import path must not make network requests.' },
        { name: 'EventSource', message: 'The local import path must not make network requests.' },
      ],
    },
  }
);
