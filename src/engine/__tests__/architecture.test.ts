/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('engine architecture isolation', () => {
  it('contains zero React, DOM, Math.random, or wall-clock dependencies in src/engine/', () => {
    const engineDir = resolve(import.meta.dirname, '..');
    const files = readdirSync(engineDir).filter(
      (name) => name.endsWith('.ts') && !name.endsWith('.test.ts'),
    );

    expect(files.length).toBeGreaterThanOrEqual(8);

    const forbiddenPatterns = [
      /from\s+['"]react/,
      /from\s+['"]react-dom/,
      /from\s+['"]react-router/,
      /\bMath\.random\s*\(/,
      /\bDate\.now\s*\(/,
      /\bwindow\./,
      /\bdocument\./,
      /\brequestAnimationFrame\b/,
    ];

    for (const file of files) {
      const content = readFileSync(join(engineDir, file), 'utf8');
      for (const pattern of forbiddenPatterns) {
        expect(content, `${file} matched forbidden pattern ${pattern}`).not.toMatch(pattern);
      }
    }
  });
});
