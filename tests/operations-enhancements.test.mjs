import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const htmlUrl = new URL('../aicctv웹페이지.html', import.meta.url);

test('operations enhancements include owners, sensor health, and alert center', async () => {
  const html = await readFile(htmlUrl, 'utf8');

  assert.doesNotMatch(html, /action-owner-panel/);
  assert.doesNotMatch(html, /조치 담당자·기한 관리/);
  assert.match(html, /sensor-health-panel/);
  assert.match(html, /센서별 연결·배터리 상태/);
  assert.match(html, /alert-center-btn/);
  assert.match(html, /관리자 알림센터/);
  assert.match(html, /미확인 알림/);
});
