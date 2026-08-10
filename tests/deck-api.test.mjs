import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createHttpServer } from '../backend/http-server.mjs';

test('returns eight decks and assigns a newly registered ladle to a deck', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tbm-deck-'));
  const server = await createHttpServer({ root: path.resolve('.'), dataFile: path.join(dir, 'auth.json'), ladleFile: path.join(dir, 'ladles.json') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const decks = await fetch(`${base}/api/decks`);
  assert.equal(decks.status, 200);
  assert.equal((await decks.json()).length, 8);
  const created = await fetch(`${base}/api/ladles`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ number: '22', location: '데크 4', status: '정상', cameraId: 'CAM-08', deckId: 'deck-4' }) });
  assert.equal(created.status, 201);
  const deckFour = (await (await fetch(`${base}/api/decks`)).json()).find((deck) => deck.id === 'deck-4');
  assert.equal(deckFour.currentLadle.number, '22');
});

test('records a deck sensor event and moves the detected ladle to that deck', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tbm-deck-event-'));
  const server = await createHttpServer({ root: path.resolve('.'), dataFile: path.join(dir, 'auth.json'), ladleFile: path.join(dir, 'ladles.json') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const recorded = await fetch(`${base}/api/deck-events`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ deckId: 'deck-5', ladleNumber: '07', source: 'demo-sensor', measurements: { surfaceTemp: 684, oxygen: 20.8 } })
  });
  assert.equal(recorded.status, 201);
  const event = await recorded.json();
  assert.equal(event.deckId, 'deck-5');
  assert.equal(event.ladleNumber, '07');

  const deckFive = (await (await fetch(`${base}/api/decks`)).json()).find((deck) => deck.id === 'deck-5');
  assert.equal(deckFive.currentLadle.number, '07');
  assert.equal(deckFive.latestMeasurements.surfaceTemp, 684);
  assert.equal(deckFive.sensorStatus, 'CONNECTED');
});

test('rejects a deck sensor event for an unknown deck', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tbm-deck-event-invalid-'));
  const server = await createHttpServer({ root: path.resolve('.'), dataFile: path.join(dir, 'auth.json'), ladleFile: path.join(dir, 'ladles.json') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/deck-events`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ deckId: 'deck-99', ladleNumber: '07', measurements: {} })
  });
  assert.equal(response.status, 400);
});
