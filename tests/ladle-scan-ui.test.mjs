import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

test('scan screen lets the operator choose a connected ladle before scanning', async () => {
  const html = await fs.readFile('aicctv웹페이지.html', 'utf8');
  assert.match(html, /id="scan-ladle-select"/);
  assert.match(html, /activeLadleTarget/);
  assert.match(html, /body\.cameraId=window\.activeLadleTarget/);
});
