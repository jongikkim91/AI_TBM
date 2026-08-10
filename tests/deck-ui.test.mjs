import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

test('ladle history includes a deck overview and deck sensor panel', async () => {
  const file = (await fs.readdir('.')).find((name) => name.startsWith('aicctv') && name.endsWith('.html') && !name.includes('v1'));
  const html = await fs.readFile(file, 'utf8');
  assert.equal(html.includes('deck-overview'), true);
  assert.equal(html.includes('name="deckId"'), true);
  assert.equal(html.includes('/api/decks'), true);
  assert.equal(html.includes('/api/deck-events'), true);
  assert.equal(html.includes('deck-sensor-panel'), true);
});
