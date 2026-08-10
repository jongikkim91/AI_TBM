import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';

const htmlUrl = new URL('../aicctv웹페이지.html', import.meta.url);
const demoImageUrl = new URL('../ladle-yard-demo.png', import.meta.url);

test('camera-first scan map behavior keeps the fallback image and camera wiring', async () => {
  const html = await readFile(htmlUrl, 'utf8');
  const waitingLabel = '\uCE74\uBA54\uB77C \uC5F0\uACB0 \uB300\uAE30';
  const fallbackLabel = '\uCE74\uBA54\uB77C \uC5F0\uACB0 \uC2E4\uD328 \u00B7 \uD604\uC7A5 \uC608\uC2DC \uD654\uBA74';

  await access(demoImageUrl);

  assert.match(html, /<section id="scan-first-flow" class="scan-first-flow">[\s\S]*?<article class="panel scan-panel">[\s\S]*?<div class="scan-map">[\s\S]*?scan-camera-view[\s\S]*?<\/div>/s);
  assert.match(html, /startScanCamera/);
  assert.match(html, /navigator\.mediaDevices\.getUserMedia/);
  assert.match(html, /catch\(error\)\{[\s\S]*?(?:showDemoImage\(\)|camera-demo-mode)[\s\S]*?\}/s);
  assert.ok(html.includes(waitingLabel));
  assert.ok(html.includes(fallbackLabel));
  assert.match(html, /duplicateCameraPanel\.remove\(\)/);
  assert.match(html, /ladle-yard-demo\.png/);
  assert.match(html, /scanButton\?\.addEventListener\('click',\(\)=>\{[\s\S]*?showDemoImage\(\);/);
  assert.doesNotMatch(html, /scanButton\?\.addEventListener\('click',\(\)=>\{[\s\S]*?startScanCamera\(\);/);
  assert.ok(html.includes("const text=String(message??'').trim()||'작업이 완료되었습니다.'"));
  assert.match(html, /\.toast\{[^}]*background:#19334b[^}]*color:#fff/);
  assert.match(html, /function finishDemoScan\(\)\{[\s\S]*?toast\(/);
});
