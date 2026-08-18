import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const projectRoot = path.resolve(import.meta.dirname, '..');

for (const relativePath of ['index.html', 'v2/index.html']) {
  test(`${relativePath} exposes webcam analysis controls and frame upload flow`, () => {
    const html = fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');
    assert.match(html, /id=["']webcam-connect-btn["']/);
    assert.match(html, /id=["']webcam-stop-btn["']/);
    assert.match(html, /id=["']webcam-analysis-status["']/);
    assert.match(html, /canvas\.toBlob/);
    assert.match(html, /getUserMedia\(\{video:\{facingMode:'user',frameRate:\{ideal:10,max:12\}\},audio:false\}\)/);
    assert.match(html, /analyzeWebcamFrame/);
    assert.match(html, /127\.0\.0\.1:8001\/analyze/);
    assert.match(html, /pagehide/);
    assert.match(html, /window\.renderScanDiagnosis\s*=/);
    assert.match(html, /window\.renderScanDiagnosis\?\.\(result,\s*'webcam'\)/);
    assert.match(html, /if\(scanButton\.dataset\.webcamConnected === 'true'\) return;/);
  });
}
