import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('field scan requires a user-selected photo and has no automatic demo fallback', async () => {
  const html = await readFile(new URL('../v2/index.html', import.meta.url), 'utf8');

  assert.match(html, /data-photo-selection-required/);
  assert.match(html, /fileInput\.click\(\)/);
  assert.match(html, /scanButton\.disabled\s*=\s*true/);
  assert.match(html, /if \(!fileInput\.files\?\.\[0\]\)\s*\{/s);
  assert.match(html, /fileInput\.click\(\);/);
  assert.match(html, /return;/);
  assert.doesNotMatch(html, /fetch\('\/helmet-example\.jpg'/);
});
