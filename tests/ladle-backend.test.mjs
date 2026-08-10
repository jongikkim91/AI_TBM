import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createHttpServer } from '../backend/http-server.mjs';

test('registers a new ladle and returns it from the ladle history API', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tbm-ladle-'));
  const server = await createHttpServer({ root: path.resolve('.'), dataFile: path.join(dir, 'auth.json'), ladleFile: path.join(dir, 'ladles.json') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const created = await fetch(`${base}/api/ladles`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ number: '12', location: '서측 작업장', status: '정상', notes: '신규 등록', cameraId: 'CAM-05' }) });
  assert.equal(created.status, 201);
  const ladle = await created.json();
  assert.equal(ladle.number, '12');
  assert.equal(ladle.cameraId, 'CAM-05');
  const list = await fetch(`${base}/api/ladles`);
  assert.equal(list.status, 200);
  assert.equal((await list.json()).some((item) => item.number === '12'), true);
});

test('keeps the same ladle number distinct between 2 steelmaking and 3 steelmaking', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tbm-ladle-shop-'));
  const server = await createHttpServer({ root: path.resolve('.'), dataFile: path.join(dir, 'auth.json'), ladleFile: path.join(dir, 'ladles.json') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const steelShop of ['2', '3']) {
    const response = await fetch(`${base}/api/ladles`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ number: '15', steelShop, location: '데크 1' }) });
    assert.equal(response.status, 201);
  }
  const items = await (await fetch(`${base}/api/ladles`)).json();
  assert.deepEqual(items.filter((item) => item.number === '15').map((item) => item.displayNumber).sort(), ['2-15', '3-15']);
});
