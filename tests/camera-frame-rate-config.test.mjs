import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

for (const file of ['index.html', 'v2/index.html']) {
  test(`${file} requests a camera stream capped at 12 FPS`, () => {
    const html = fs.readFileSync(file, 'utf8');
    assert.match(html, /frameRate:\s*\{\s*ideal:\s*10,\s*max:\s*12\s*\}/);
  });
}
