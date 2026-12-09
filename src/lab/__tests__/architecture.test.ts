/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('lab headless isolation', () => {
  it('contains zero React dependencies inside src/lab/', () => {
    const labDir = resolve(import.meta.dirname, '..');
    const files = readdirSync(labDir).filter(
      (name) => name.endsWith('.ts') && !name.endsWith('.test.ts'),
    );

    expect(files.length).toBeGreaterThanOrEqual(2);

    const forbidden = [/from\s+['"]react/, /from\s+['"]react-dom/, /from\s+['"]react-router/];
    for (const file of files) {
      const content = readFileSync(join(labDir, file), 'utf8');
      for (const pattern of forbidden) {
        expect(content, `${file} matched ${pattern}`).not.toMatch(pattern);
      }
    }
  });
});
