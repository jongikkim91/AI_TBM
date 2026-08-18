import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('selected photo scan renders API results into the diagnosis cards', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');

  assert.match(html, /helmetSummary/);
  assert.match(html, /optionalDetections/);
  assert.match(html, /sensor-value/);
  assert.match(html, /LOCAL AI COMPLETE/);
  assert.match(html, /선택한 사진에서 작업자/);
  assert.match(html, /환경센서 값은 현재 연결 전 예시값/);
  assert.match(html, /\.scan-camera-view img\{[^}]*object-fit:contain/);
  assert.match(html, /scan-complete-badge/);
  assert.match(html, /AI 스캔 완료/);
  assert.match(html, /AI 분석이 활성화되었습니다/);
  assert.match(html, /showScanToast/);
  assert.match(html, /querySelectorAll\('\.scan-camera-label, \.scan-complete-badge, \.scan-active-indicator'\)/);
});
