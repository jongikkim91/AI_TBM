import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

const projectMain = path.resolve('aicctv웹페이지.html');
const projectV1 = path.resolve('aicctv웹페이지-v1.html');
const desktopCopy = 'C:\\Users\\POSCOFUTUREM\\Desktop\\aicctv웹페이지.html';
const exactKoreanCopy = 'C:\\Users\\POSCOFUTUREM\\Desktop\\과제\\aicctv웹페이지.html';

const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');

const readTracked = async (filePath) => {
  const content = await readFile(filePath);
  return { filePath, content, hash: sha256(content) };
};

test('synchronized HTML copies match the main file content and SHA-256', async () => {
  const main = await readTracked(projectMain);
  const trackedCopies = [projectV1, desktopCopy, exactKoreanCopy];

  for (const copyPath of trackedCopies) {
    const copy = await readTracked(copyPath);
    assert.equal(
      copy.hash,
      main.hash,
      `${copyPath} SHA-256 should match ${projectMain}`
    );
    assert.deepEqual(
      copy.content,
      main.content,
      `${copyPath} content should match ${projectMain}`
    );
  }
});
