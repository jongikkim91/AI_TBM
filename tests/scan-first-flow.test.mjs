import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const htmlUrl = new URL('../aicctv웹페이지.html', import.meta.url);

test('scan-first flow keeps the integrated diagnosis ordering markers', async () => {
  const html = await readFile(htmlUrl, 'utf8');

  assert.match(
    html,
    /<section id="scan-first-flow" class="scan-first-flow">[\s\S]*?<div id="diagnosis-result" class="diagnosis-result diagnosis-pending" aria-live="polite">[\s\S]*?<article class="panel scan-panel">[\s\S]*?<button class="primary-btn" id="scan-btn" data-action="scan">현장 스캔 시작<\/button>[\s\S]*?<\/article>[\s\S]*?<\/div>/s
  );
  assert.match(
    html,
    /flow\.appendChild\(scanPanel\);[\s\S]*?const revealDiagnosisAfterScan=\(\)=>\{[\s\S]*?const complete=\/DEMO EXAMPLE\|LIVE SCAN COMPLETE\|SCAN COMPLETE\/.test\(scanStatus\.textContent\|\|''\);[\s\S]*?if\(!complete\)return;[\s\S]*?diagnosis\.classList\.remove\('diagnosis-pending'\);[\s\S]*?diagnosis\.setAttribute\('data-scan-complete','true'\);[\s\S]*?\};[\s\S]*?scanButton\?\.addEventListener\('click',\(\)=>\{[\s\S]*?diagnosis\.classList\.add\('diagnosis-pending'\);[\s\S]*?diagnosis\.removeAttribute\('data-scan-complete'\);[\s\S]*?\}\);/s
  );
  assert.match(html, /MutationObserver/);
  assert.match(html, /pre-scan-hidden/);
  assert.match(html, /edgePanel\?\.classList\.add\('pre-scan-hidden'\)/);
  assert.match(html, /actionsSection\?\.classList\.add\('pre-scan-hidden'\)/);
  assert.match(html, /showIntegratedDiagnosis=\(\)=>\{[\s\S]*?edgePanel\?\.classList\.remove\('pre-scan-hidden'\)[\s\S]*?actionsSection\?\.classList\.remove\('pre-scan-hidden'\)/);
  assert.match(html, /scan-pending-view/);
  assert.match(html, /category-scan-gate/);
  assert.match(html, /현장 스캔 후 분석 결과가 표시됩니다/);
  assert.match(html, /refreshCategoryGates\(\)/);
  assert.ok(html.includes("if(view.id==='view-pgpt')"));
  assert.match(html, /syncTime\.textContent/);
  assert.match(html, /updateSyncTime=\(\)=>/);
  assert.match(html, /scanButton\?\.addEventListener\('click',[\s\S]*?updateSyncTime\(\)/);
});
