/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('sandbox renderer isolation', () => {
  it('contains zero React dependencies inside src/sandbox/', () => {
    const sandboxDir = resolve(import.meta.dirname, '..');
    const files = readdirSync(sandboxDir).filter(
      (name) => name.endsWith('.ts') && !name.endsWith('.test.ts'),
    );

    expect(files.length).toBeGreaterThanOrEqual(4);

    const forbidden = [/from\s+['"]react/, /from\s+['"]react-dom/, /from\s+['"]react-router/];
    for (const file of files) {
      const content = readFileSync(join(sandboxDir, file), 'utf8');
      for (const pattern of forbidden) {
        expect(content, `${file} matched ${pattern}`).not.toMatch(pattern);
      }
    }
  });
});
