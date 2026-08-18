import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

for (const relativePath of ['index.html', 'v2/index.html']) {
  test(`${relativePath} keeps the field scan button clickable before photo selection`, () => {
    const html = fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');
    assert.match(html, /scanButton\.disabled\s*=\s*false\s*;/,
      'the scan button should be enabled so it can open the photo picker');
  });
}
