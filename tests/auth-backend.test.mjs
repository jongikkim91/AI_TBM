import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createAuthStore } from '../backend/auth-store.mjs';
import { createHttpServer } from '../backend/http-server.mjs';

async function makeStore() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tbm-auth-'));
  const store = await createAuthStore({ filePath: path.join(dir, 'auth.json') });
  return { store, dir };
}

test('accepts a valid password and rejects an invalid password', async () => {
  const { store } = await makeStore();
  const valid = await store.getUserForLogin('manager@demo.local', 'manager-demo-password', 'site-a');
  const invalid = await store.getUserForLogin('manager@demo.local', 'wrong-password', 'site-a');
  assert.equal(valid.role, 'manager');
  assert.equal(valid.siteIds.includes('site-a'), true);
  assert.equal(invalid, null);
});

test('creates a site-scoped session and rejects an expired session', async () => {
  let now = Date.now();
  const { store } = await makeStore();
  const user = await store.getUserForLogin('manager@demo.local', 'manager-demo-password', 'site-a');
  const created = await store.createSession({ userId: user.id, siteId: 'site-a', now });
  assert.equal(store.authenticateSession(created.token, now).siteId, 'site-a');
  assert.equal(store.authenticateSession(created.token, now + 16 * 60 * 1000), null);
});

test('does not allow a user to log into an unavailable site', async () => {
  const { store } = await makeStore();
  const result = await store.getUserForLogin('worker@demo.local', 'worker-demo-password', 'site-b');
  assert.equal(result, null);
});

test('serves login, current user, sites, and logout API routes', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tbm-http-'));
  const server = await createHttpServer({ root: path.resolve('.'), dataFile: path.join(dir, 'auth.json') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const address = server.address();
  const base = `http://127.0.0.1:${address.port}`;
  const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'manager@demo.local', password: 'manager-demo-password', siteId: 'site-a' }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const me = await fetch(`${base}/api/me`, { headers: { cookie } });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).user.role, 'manager');
  const sites = await fetch(`${base}/api/sites`, { headers: { cookie } });
  assert.deepEqual((await sites.json()).map((site) => site.id), ['site-a', 'site-b']);
  const logout = await fetch(`${base}/api/logout`, { method: 'POST', headers: { cookie } });
  assert.equal(logout.status, 204);
  const afterLogout = await fetch(`${base}/api/me`, { headers: { cookie } });
  assert.equal(afterLogout.status, 401);
});

test('dashboard includes the role-aware login entry point', async () => {
  const html = await fs.readFile(path.resolve('aicctv웹페이지.html'), 'utf8');
  assert.match(html, /id="login-modal"/);
  assert.match(html, /\/api\/login/);
  assert.match(html, /Safety Manager/);
  assert.match(html, /작업자/);
});
