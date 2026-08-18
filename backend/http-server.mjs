import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createAuthStore } from './auth-store.mjs';
import { createLadleStore } from './ladle-store.mjs';
import { createDeckStore } from './deck-store.mjs';

const SESSION_COOKIE = 'tbm_session';

function sendJson(res, status, body, headers = {}) {
  const payload = body === null ? '' : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; if (body.length > 1_000_000) req.destroy(new Error('payload too large')); });
    req.on('end', () => { try { resolve(body ? JSON.parse(body) : {}); } catch { reject(new Error('invalid json')); } });
    req.on('error', reject);
  });
}

function getCookie(req, name) {
  const cookies = String(req.headers.cookie || '').split(';').map((item) => item.trim());
  const match = cookies.find((item) => item.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

function sessionCookie(token, maxAge = 900) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}

function safeFile(root, requestPath) {
  const decoded = decodeURIComponent(requestPath.split('?')[0]);
  // The default URL must serve the current integrated dashboard. The legacy
  // aicctv page still exists for compatibility, but it contains the old fixed
  // scan image flow and must not be used as the homepage.
  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const filePath = path.resolve(root, relative);
  return filePath.startsWith(path.resolve(root) + path.sep) ? filePath : null;
}

function staticResponse(res, root, requestPath) {
  const filePath = safeFile(root, requestPath);
  if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const contentType = ext === '.html' ? 'text/html; charset=utf-8' : ext === '.png' ? 'image/png' : 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
  fs.createReadStream(filePath).pipe(res);
}

async function fetchPoscoFuturemStock() {
  const response = await fetch('https://finance.naver.com/item/main.nhn?code=003670', { headers: { 'User-Agent': 'Mozilla/5.0 today-tbm-ai/1.0' } });
  if (!response.ok) throw new Error(`stock provider returned ${response.status}`);
  const html = await response.text();
  const priceMatch = html.match(/<p class="no_today">[\s\S]*?<span class="blind">([\d,]+)<\/span>/);
  const changeBlock = html.match(/<p class="no_exday">([\s\S]*?)<\/p>/);
  const changeValues = changeBlock?.[1]?.match(/<span class="blind">([\d,.]+)<\/span>/g)?.map((value) => value.replace(/<[^>]+>/g, '')) || [];
  if (!priceMatch || changeValues.length < 2) throw new Error('stock data unavailable');
  const direction = changeBlock[1].includes('no_down') ? -1 : 1;
  const change = direction * Number(changeValues[0].replace(/,/g, ''));
  return { symbol: '003670', name: '포스코퓨처엠', price: Number(priceMatch[1].replace(/,/g, '')), change, changeRate: direction * Number(changeValues[1]), marketStatus: html.includes('no_today') ? 'OPEN' : 'CLOSED', tradedAt: null, fetchedAt: new Date().toISOString() };
}

export async function createHttpServer({ root, dataFile, ladleFile } = {}) {
  const auth = await createAuthStore({ filePath: dataFile || path.join(root, 'data', 'auth.json') });
  const ladles = await createLadleStore({ filePath: ladleFile || path.join(root, 'data', 'ladles.json') });
  const decks = createDeckStore();
  return http.createServer(async (req, res) => {
    const requestUrl = new URL(req.url || '/', 'http://127.0.0.1');
    try {
      if (requestUrl.pathname === '/v1' || requestUrl.pathname === '/v1/') return staticResponse(res, root, '/aicctv웹페이지-v1.html');
      if (requestUrl.pathname === '/api/login' && req.method === 'POST') {
        const body = await readBody(req);
        const user = await auth.getUserForLogin(body.username, body.password, body.siteId);
        if (!user) return sendJson(res, 401, { error: '아이디, 비밀번호 또는 현장 선택을 확인해 주세요.' });
        const site = auth.getSite(body.siteId);
        const created = await auth.createSession({ userId: user.id, siteId: site.id });
        return sendJson(res, 200, { user, site }, { 'Set-Cookie': sessionCookie(created.token) });
      }
      if (requestUrl.pathname === '/api/me' && req.method === 'GET') {
        const session = auth.authenticateSession(getCookie(req, SESSION_COOKIE));
        return session ? sendJson(res, 200, { user: session.user, site: session.site }) : sendJson(res, 401, { error: '로그인이 필요합니다.' });
      }
      if (requestUrl.pathname === '/api/sites' && req.method === 'GET') {
        const session = auth.authenticateSession(getCookie(req, SESSION_COOKIE));
        return session ? sendJson(res, 200, auth.getSitesForUser(session.user.id)) : sendJson(res, 401, { error: '로그인이 필요합니다.' });
      }
      if (requestUrl.pathname === '/api/logout' && req.method === 'POST') {
        await auth.deleteSession(getCookie(req, SESSION_COOKIE));
        res.writeHead(204, { 'Set-Cookie': sessionCookie('', 0), 'Cache-Control': 'no-store' });
        return res.end();
      }
      if (requestUrl.pathname === '/api/ladles' && req.method === 'GET') return sendJson(res, 200, await ladles.list());
      if (requestUrl.pathname === '/api/ladles' && req.method === 'POST') {
        const created = await ladles.add(await readBody(req));
        return created ? sendJson(res, 201, created) : sendJson(res, 400, { error: '래들 번호와 위치를 입력하고 중복 번호를 확인하세요.' });
      }
      if (requestUrl.pathname === '/api/decks' && req.method === 'GET') return sendJson(res, 200, decks.list(await ladles.list()));
      if (requestUrl.pathname === '/api/deck-events' && req.method === 'POST') {
        const body = await readBody(req);
        const deckId = String(body.deckId || '');
        const ladleNumber = String(body.ladleNumber || '').trim();
        if (!/^deck-[1-8]$/.test(deckId) || !/^\d{1,3}$/.test(ladleNumber)) return sendJson(res, 400, { error: '데크와 래들 번호를 확인해 주세요.' });
        const moved = await ladles.moveToDeck(ladleNumber, deckId, body.steelShop);
        if (!moved) return sendJson(res, 404, { error: '등록된 래들을 찾을 수 없습니다.' });
        const event = decks.recordEvent({ deckId, ladleNumber: moved.number, source: body.source, measurements: body.measurements });
        return sendJson(res, 201, event);
      }
      if (requestUrl.pathname === '/api/stock' && req.method === 'GET') {
        try { return sendJson(res, 200, await fetchPoscoFuturemStock()); }
        catch (error) { console.error(error); return sendJson(res, 503, { error: '주가 정보를 잠시 불러오지 못했습니다.' }); }
      }
      return staticResponse(res, root, req.url || '/');
    } catch (error) {
      if (error.message === 'invalid json') return sendJson(res, 400, { error: '요청 형식이 올바르지 않습니다.' });
      console.error(error);
      return sendJson(res, 500, { error: '서버 처리 중 문제가 발생했습니다.' });
    }
  });
}
