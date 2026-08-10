import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const DEFAULT_TTL_MS = 15 * 60 * 1000;

const seedUsers = [
  { id: 'user-manager-a', username: 'manager@demo.local', displayName: '현장 A Safety Manager', role: 'manager', siteIds: ['site-a', 'site-b'], password: 'manager-demo-password' },
  { id: 'user-worker-a', username: 'worker@demo.local', displayName: '현장 A 작업자', role: 'worker', siteIds: ['site-a'], password: 'worker-demo-password' },
];

const seedSites = [
  { id: 'site-a', name: '포스코퓨처엠 A현장', location: '광양 제철소' },
  { id: 'site-b', name: '포스코퓨처엠 B현장', location: '포항 공장' },
];

export async function createPasswordHash(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scrypt(password, salt, 64);
  return { salt, hash: derived.toString('hex') };
}

export async function verifyPassword(password, record) {
  if (!record?.salt || !record?.hash) return false;
  const derived = await scrypt(password, record.salt, 64);
  const expected = Buffer.from(record.hash, 'hex');
  return expected.length === derived.length && crypto.timingSafeEqual(expected, derived);
}

async function writeJson(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(value, null, 2), 'utf8');
  await fs.rename(tempPath, filePath);
}

async function createSeedData() {
  const users = [];
  for (const user of seedUsers) {
    const password = await createPasswordHash(user.password);
    users.push({ id: user.id, username: user.username, displayName: user.displayName, role: user.role, siteIds: user.siteIds, ...password });
  }
  return { users, sites: seedSites, sessions: [] };
}

export async function createAuthStore({ filePath, sessionTtlMs = DEFAULT_TTL_MS } = {}) {
  if (!filePath) throw new Error('filePath is required');
  let data;
  try {
    data = JSON.parse(await fs.readFile(filePath, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    data = await createSeedData();
    await writeJson(filePath, data);
  }
  data.sessions ||= [];

  const persist = () => writeJson(filePath, data);
  const publicUser = (user) => user && ({ id: user.id, username: user.username, displayName: user.displayName, role: user.role, siteIds: user.siteIds });

  return {
    async getUserForLogin(username, password, siteId) {
      const user = data.users.find((candidate) => candidate.username.toLowerCase() === String(username || '').trim().toLowerCase());
      if (!user || !user.siteIds.includes(siteId) || !(await verifyPassword(password, user))) return null;
      return publicUser(user);
    },
    getSitesForUser(userId) {
      const user = data.users.find((candidate) => candidate.id === userId);
      return user ? data.sites.filter((site) => user.siteIds.includes(site.id)) : [];
    },
    getSite(siteId) {
      return data.sites.find((site) => site.id === siteId) || null;
    },
    async createSession({ userId, siteId, now = Date.now() }) {
      const token = crypto.randomBytes(32).toString('base64url');
      const session = { token, userId, siteId, createdAt: now, expiresAt: now + sessionTtlMs };
      data.sessions = data.sessions.filter((item) => item.expiresAt > now);
      data.sessions.push(session);
      await persist();
      return { token, session };
    },
    authenticateSession(token, now = Date.now()) {
      if (!token) return null;
      const session = data.sessions.find((item) => item.token === token && item.expiresAt > now);
      if (!session) return null;
      const user = data.users.find((candidate) => candidate.id === session.userId);
      const site = data.sites.find((candidate) => candidate.id === session.siteId);
      if (!user || !site || !user.siteIds.includes(site.id)) return null;
      return { ...session, user: publicUser(user), site };
    },
    async deleteSession(token) {
      data.sessions = data.sessions.filter((item) => item.token !== token);
      await persist();
    },
  };
}

