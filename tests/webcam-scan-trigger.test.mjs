import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const projectRoot = path.resolve(import.meta.dirname, '..');

for (const relativePath of ['index.html', 'v2/index.html']) {
  test(`${relativePath} continues analysing a connected webcam after the first frame`, () => {
    const html = fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');
    const webcamBridge = html.match(/<script data-webcam-analysis-bridge>([\s\S]*?)<\/script>/)?.[1] || '';

    assert.match(webcamBridge, /scanButton\.addEventListener\(['"]click['"][\s\S]*?analyzeWebcamFrame/);
    assert.match(webcamBridge, /startWebcam[\s\S]*?scanButton\.disabled\s*=\s*false/);
    assert.match(webcamBridge, /startWebcam[\s\S]*?analyzeWebcamFrame\(\)/,
      'connecting the webcam should automatically analyze the first available frame');
    assert.match(webcamBridge, /badge\.textContent\s*=\s*'웹캠 연결됨 · AI 분석 중'/,
      'the live camera badge should say that AI analysis is already running');
    assert.doesNotMatch(webcamBridge, /badge\.textContent\s*=\s*'웹캠 연결됨 · AI 분석 준비'/,
      'a connected webcam must not be described as merely ready for analysis');
    const repeatBridge = html.match(/<script data-webcam-repeat-analysis>([\s\S]*?)<\/script>/)?.[1] || '';
    assert.match(repeatBridge, /window\.setInterval/,
      'a connected webcam should continuously schedule repeat analysis');
    assert.match(repeatBridge, /scanButton\.click\(\)/,
      'each repeat should use the existing webcam analysis handler');
    assert.match(repeatBridge, /scanButton\.dataset\.webcamAutoScan\s*=\s*'true'/,
      'automatic webcam refreshes should identify themselves to avoid changing the scan button state');
    assert.match(repeatBridge, /scanButton\.disabled\s*=\s*false/,
      'automatic refreshes should restore the scan button before the browser repaints it');
    assert.match(repeatBridge, /clearInterval\(webcamRefreshTimer\)/,
      'stopping the webcam should cancel the pending repeated analysis');
    assert.match(webcamBridge, /webcamConnected/,
      'webcam connection state should prevent the photo picker from hijacking scan clicks');
    assert.match(html, /scan-control-button/);
    assert.match(webcamBridge, /webcam-connect-btn[\s\S]*?scan-control-button/);
    assert.match(html, /(field-scan-photo-input|local-ai-image-input)/);
    assert.doesNotMatch(webcamBridge, /disabled\s*=\s*!file/);
  });
}
