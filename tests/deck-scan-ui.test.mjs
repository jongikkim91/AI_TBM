import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

test('scan map lets the operator choose a deck and reports its detected ladle', async () => {
  const file = (await fs.readdir('.')).find((name) => name === 'aicctv웹페이지.html');
  const html = await fs.readFile(file, 'utf8');
  assert.match(html, /id="scan-deck-select"/);
  assert.match(html, /activeDeckTarget/);
  assert.match(html, /currentLadles/);
  assert.match(html, /deckId=window\.activeDeckTarget/);
  assert.match(html, /DEMO SENSOR ANALYSIS/);
  assert.match(html, /데크 센서 예시 분석/);
  assert.match(html, /heading\.textContent='현장 스캔 대기'/);
  assert.match(html, /displayNumber/);
  assert.match(html, /steelShop/);
  assert.match(html, /래들 2-07호기/);
  assert.match(html, /데크별 래들 번호 재확인/);
  assert.match(html, /래들 07호기/);
});
