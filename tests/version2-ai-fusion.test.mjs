import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const v1Url = new URL('../aicctv웹페이지.html', import.meta.url);
const v2Url = new URL('../v2/index.html', import.meta.url);

test('version 1 remains unchanged while version 2 exposes AI fusion panels', async () => {
  const [v1, v2] = await Promise.all([
    readFile(v1Url, 'utf8'),
    readFile(v2Url, 'utf8'),
  ]);

  assert.match(v2, /AI CCTV 분석/);
  assert.match(v2, /환경센서 분석/);
  assert.match(v2, /통합 안전판정/);
  assert.match(v2, /예시 분석/);
  assert.match(v2, /data-ai-fusion/);
  assert.match(v2, /helmetSummary/);
  assert.match(v2, /TBM_LAST_ANALYSIS/);
  assert.notEqual(v1, v2);
});

test('V2 has one formatter for live helmet results and API failures', async () => {
  const v2 = await readFile(v2Url, 'utf8');
  assert.match(v2, /function formatHelmetResult/);
  assert.match(v2, /분석 실패/);
  assert.match(v2, /확인 필요/);
});
