import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const projectRoot = join(import.meta.dirname, '..', '..');

function sourceFiles(directory: string): string[] {
  const full = join(projectRoot, directory);
  if (!existsSync(full)) {
    return [];
  }
  const files: string[] = [];
  for (const entry of readdirSync(full, { withFileTypes: true })) {
    const relative = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...sourceFiles(relative));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      files.push(relative);
    }
  }
  return files;
}

const browserSafeDirectories = [
  'src/lib/import',
  'src/lib/store',
  'src/lib/explorer',
  'src/workers',
];
const browserSafeFiles = browserSafeDirectories.flatMap(sourceFiles);

const conversationStoreFiles = [
  ...sourceFiles('src/lib/store'),
  ...sourceFiles('src/lib/explorer'),
  'src/components/conversation-store-provider.tsx',
  'src/components/conversation-explorer.tsx',
  'src/components/import-panel.tsx',
];

const forbiddenImportRoots = [
  'node:',
  'fs',
  'path',
  'stream',
  'zlib',
  'buffer',
  'child_process',
  'http',
  'https',
  'net',
  'yauzl',
  'server-only',
  'next/server',
  '@supabase',
];

function importSpecifiers(source: string): string[] {
  const specifiers: string[] = [];
  const staticImport = /\bfrom\s+['"]([^'"]+)['"]/g;
  const dynamicImport = /\bimport\s*\(\s*['"]([^'"]+)['"]/g;
  for (const regex of [staticImport, dynamicImport]) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(source)) !== null) {
      specifiers.push(match[1]);
    }
  }
  return specifiers;
}

function isForbiddenSpecifier(specifier: string): boolean {
  return forbiddenImportRoots.some(
    (root) => specifier === root || specifier.startsWith(`${root}/`) || specifier.startsWith(root)
  );
}

describe('browser import architecture boundaries', () => {
  it('has browser-safe import and worker source files to check', () => {
    expect(browserSafeFiles.length).toBeGreaterThan(0);
  });

  it('does not import Node-only, server-only, Supabase or yauzl modules', () => {
    const violations: string[] = [];
    for (const file of browserSafeFiles) {
      const source = readFileSync(join(projectRoot, file), 'utf8');
      for (const specifier of importSpecifiers(source)) {
        if (isForbiddenSpecifier(specifier)) {
          violations.push(`${file}: ${specifier}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('does not use network APIs in the local import path', () => {
    const forbidden = [
      /\bfetch\s*\(/,
      /new\s+XMLHttpRequest\b/,
      /\bsendBeacon\s*\(/,
      /new\s+WebSocket\b/,
      /new\s+EventSource\b/,
    ];
    const violations: string[] = [];
    for (const file of browserSafeFiles) {
      const source = readFileSync(join(projectRoot, file), 'utf8');
      for (const pattern of forbidden) {
        if (pattern.test(source)) {
          violations.push(`${file}: ${pattern}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('uses a dedicated worker for browser import', () => {
    const client = readFileSync(join(projectRoot, 'src/lib/import/worker/client.ts'), 'utf8');
    expect(client).toContain('new Worker');
    expect(client).toContain('import.worker.ts');
    expect(existsSync(join(projectRoot, 'src/workers/import.worker.ts'))).toBe(true);
  });

  it('no longer depends on yauzl or its type declaration', () => {
    const packageJson = JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    expect(packageJson.dependencies?.yauzl).toBeUndefined();
    expect(packageJson.devDependencies?.yauzl).toBeUndefined();
    expect(existsSync(join(projectRoot, 'src/types/yauzl.d.ts'))).toBe(false);
  });
});

describe('conversation store boundaries', () => {
  it('has store, provider and panel files to check', () => {
    expect(conversationStoreFiles.length).toBeGreaterThan(0);
    for (const file of conversationStoreFiles) {
      expect(existsSync(join(projectRoot, file))).toBe(true);
    }
  });

  it('never persists conversation data in the browser', () => {
    const forbidden = [
      /\blocalStorage\b/,
      /\bsessionStorage\b/,
      /\bindexedDB\b/,
      /\bopenDatabase\b/,
      /\bdocument\.cookie\b/,
      /\bcookieStore\b/,
      /\bcaches\./,
      /\bnavigator\.storage\b/,
    ];
    const violations: string[] = [];
    for (const file of conversationStoreFiles) {
      const source = readFileSync(join(projectRoot, file), 'utf8');
      for (const pattern of forbidden) {
        if (pattern.test(source)) {
          violations.push(`${file}: ${pattern}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('never transmits conversation data over the network', () => {
    const forbidden = [
      /\bfetch\s*\(/,
      /new\s+XMLHttpRequest\b/,
      /\bsendBeacon\s*\(/,
      /new\s+WebSocket\b/,
      /new\s+EventSource\b/,
    ];
    const violations: string[] = [];
    for (const file of conversationStoreFiles) {
      const source = readFileSync(join(projectRoot, file), 'utf8');
      for (const pattern of forbidden) {
        if (pattern.test(source)) {
          violations.push(`${file}: ${pattern}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('never logs conversation data or import results', () => {
    const violations: string[] = [];
    for (const file of conversationStoreFiles) {
      const source = readFileSync(join(projectRoot, file), 'utf8');
      if (/\bconsole\./.test(source)) {
        violations.push(file);
      }
    }
    expect(violations).toEqual([]);
  });

  it('does not use the unsafe parseImportFile export', () => {
    const violations: string[] = [];
    for (const file of conversationStoreFiles) {
      const source = readFileSync(join(projectRoot, file), 'utf8');
      if (/\bparseImportFile\b/.test(source)) {
        violations.push(file);
      }
    }
    expect(violations).toEqual([]);
  });
});
