import http from 'node:http';
import { generateKeyPairSync, sign, verify, randomUUID } from 'node:crypto';

export const userA = { id: '550e8400-e29b-41d4-a716-446655440000', email: 'admin@example.test', role: 'ADMIN', status: 'ACTIVE' };
export const userB = { ...userA, id: '550e8400-e29b-41d4-a716-446655440001', email: 'other@example.test' };
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
export const jwt = (user, ttl = 60, tokenUse = 'access') => {
  const input = `${Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify({ sub: user.id, tokenUse, iat: Math.floor(Date.now()/1000), exp: Math.floor(Date.now()/1000)+ttl })).toString('base64url')}`;
  return `${input}.${sign('RSA-SHA256', Buffer.from(input), privateKey).toString('base64url')}`;
};
export function verifyJwt(token) {
  try {
    const [header, payload, signature] = token.split('.');
    if (!verify('RSA-SHA256', Buffer.from(`${header}.${payload}`), publicKey, Buffer.from(signature, 'base64url'))) return;
    return JSON.parse(Buffer.from(payload, 'base64url'));
  } catch {}
}
export async function backendFixture({ ttl = 60 } = {}) {
  const accounts = new Map(), tokens = new Map(), writes = new Map();
  let refreshCalls = 0, revokeCalls = 0, mode = 'ok', delayMs = 30, uploadStatus = 200, uploadDelay = 0, afterWrite = () => {};
  const manga = { id: userA.id, slug: 'session-test', title: 'Session Upload Test', genres: [], status: 'ongoing', comicType: 'manga', coverImage: null, author: null, artist: null, description: null, rating: '0', views: '0', updatedAt: new Date().toISOString() };
  function credentials(user, expires = new Date(Math.floor(Date.now()/1000)*1000 + 86400000).toUTCString()) {
    const account = accounts.get(user.id) ?? { user: { ...user }, refreshes: 0 };
    accounts.set(user.id, account);
    const token = jwt(user, Math.floor(new Date(expires).getTime()/1000) - Math.floor(Date.now()/1000), 'refresh');
    tokens.set(token, { account, expires });
    return { data: { accessToken: jwt(user, ttl), user: account.user }, token, account, expires };
  }
  function response(value) {
    return Response.json({ data: value.data }, { headers: { 'Set-Cookie': `refreshToken=${value.token}; HttpOnly; Expires=${value.expires}` } });
  }
  const server = http.createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://fixture').pathname;
    const json = (status, data, cookie) => { res.writeHead(status, { 'Content-Type': 'application/json', ...(cookie ? { 'Set-Cookie': cookie } : {}) }); res.end(JSON.stringify(data)); };
    if (pathname.endsWith('/auth/login')) {
      let body = ''; for await (const chunk of req) body += chunk;
      const input = JSON.parse(body);
      if (input.password !== 'password123') return json(401, { error: { code: 'UNAUTHORIZED' } });
      const fresh = credentials(input.email === userB.email ? userB : userA);
      return json(200, { data: fresh.data }, `refreshToken=${fresh.token}; HttpOnly; Expires=${fresh.expires}`);
    }
    if (req.method === 'GET' && pathname.endsWith('/mangas')) return json(200, { data: [manga], meta: { totalPages: 1 } });
    if (req.method === 'GET' && pathname.endsWith('/genres')) return json(200, { data: [] });
    if (req.method === 'GET' && pathname.endsWith('/comic-types')) return json(200, { data: [{ value: 'manga', label: 'Manga' }] });
    const raw = decodeURIComponent(req.headers.cookie?.match(/refreshToken=([^;]+)/)?.[1] ?? '');
    if (pathname.endsWith('/auth/revoke-refresh-token') || pathname.endsWith('/auth/logout')) {
      revokeCalls++;
      return json(200, { data: null });
    }
    if (pathname.endsWith('/auth/refresh')) {
      refreshCalls++;
      const current = tokens.get(raw);
      if (!current || mode === 'expired' || verifyJwt(raw)?.exp <= Date.now()/1000) return json(401, { error: { code: 'UNAUTHORIZED' } });
      if (current.account.user.status === 'BANNED') return json(403, { error: { code: 'FORBIDDEN' } });
      current.account.refreshes++;
      const fresh = { data: { accessToken: jwt(current.account.user, ttl) }, token: raw, account: current.account, expires: current.expires };
      await new Promise(resolve => setTimeout(resolve, delayMs));
      if (mode === 'disconnect') return req.socket.destroy();
      if (mode === 'unavailable') return json(503, {});
      return json(200, { data: fresh.data }, `refreshToken=${fresh.token}; HttpOnly; Expires=${fresh.expires}`);
    }
    const claims = verifyJwt(req.headers.authorization?.replace(/^Bearer /, '') ?? '');
    const account = accounts.get(claims?.sub);
    if (!account || claims.tokenUse !== 'access' || claims.exp <= Date.now()/1000 || mode === 'expired') return json(401, { error: { code: 'UNAUTHORIZED' } });
    if (account.user.status === 'BANNED') return json(403, { error: { code: 'FORBIDDEN' } });
    if (pathname.includes('/users/')) return json(200, { data: account.user });
    if (req.method !== 'GET' && account.user.role !== 'ADMIN') return json(403, { error: { code: 'FORBIDDEN' } });
    if (req.method === 'GET' && pathname.endsWith(`/mangas/${manga.id}`)) return json(200, { data: manga });
    if (req.method === 'GET' && pathname.endsWith('/chapters')) return json(200, { data: [...writes.values()], meta: { totalPages: 1 } });
    if (req.method === 'POST') {
      // Test contract: authorization is rejected before the write handler runs.
      if (uploadStatus !== 200) return json(uploadStatus, { error: { code: uploadStatus === 401 ? 'UNAUTHORIZED' : 'INTERNAL_ERROR' } });
      let body = ''; for await (const chunk of req) body += chunk;
      const number = body.match(/name="number"\r\n\r\n([^\r]+)/)?.[1] ?? '1';
      if (writes.has(number)) return json(409, { error: { code: 'CHAPTER_NUMBER_ALREADY_EXISTS' } });
      const chapter = { id: randomUUID(), number, status: 'published', pageCount: 1 };
      writes.set(number, chapter);
      await new Promise(resolve => setTimeout(resolve, uploadDelay));
      afterWrite(chapter);
      if (mode === 'upload-disconnect') return req.socket.destroy();
      return json(200, { data: chapter });
    }
    return json(200, { data: [] });
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return { url: `http://127.0.0.1:${server.address().port}`, accounts, tokens, writes, credentials, response,
    get refreshCalls() { return refreshCalls; }, get revokeCalls() { return revokeCalls; },
    set uploadDelay(value) { uploadDelay = value; }, set afterWrite(value) { afterWrite = value; },
    set mode(value) { mode = value; }, set delayMs(value) { delayMs = value; }, set uploadStatus(value) { uploadStatus = value; },
    async close() { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); } };
}
