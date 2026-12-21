import http from 'node:http';
import { randomUUID } from 'node:crypto';

export const userA = { id: '550e8400-e29b-41d4-a716-446655440000', email: 'admin@example.test', role: 'ADMIN', status: 'ACTIVE' };
export const userB = { ...userA, id: '550e8400-e29b-41d4-a716-446655440001', email: 'other@example.test' };
export const jwt = (user, sid, ttl = 60) => `header.${Buffer.from(JSON.stringify({ sub: user.id, sid, iat: Math.floor(Date.now()/1000), exp: Math.floor(Date.now()/1000)+ttl })).toString('base64url')}.signature`;
export async function backendFixture({ ttl = 60 } = {}) {
  const sessions = new Map(), tokens = new Map(), writes = new Map();
  let refreshCalls = 0, revokeCalls = 0, mode = 'ok', delayMs = 30, uploadStatus = 200, uploadDelay = 0, afterWrite = () => {};
  const manga = { id: userA.id, slug: 'session-test', title: 'Session Upload Test', genres: [], status: 'ongoing', comicType: 'manga', coverImage: null, author: null, artist: null, description: null, rating: '0', views: '0', updatedAt: new Date().toISOString() };
  function credentials(user, sid = randomUUID(), expires = new Date(Date.now() + 86400000).toUTCString()) {
    const token = randomUUID();
    const session = sessions.get(sid) ?? { user, sid, expires, revoked: false, refreshes: 0 };
    sessions.set(sid, session); tokens.set(token, { session, used: false });
    return { data: { accessToken: jwt(user, sid, ttl), user }, token, session };
  }
  function response(value) {
    return Response.json({ data: value.data }, { headers: { 'Set-Cookie': `refreshToken=${value.token}; HttpOnly; Expires=${value.session.expires}` } });
  }
  const server = http.createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://fixture').pathname;
    const json = (status, data, cookie) => { res.writeHead(status, { 'Content-Type': 'application/json', ...(cookie ? { 'Set-Cookie': cookie } : {}) }); res.end(JSON.stringify(data)); };
    if (pathname.endsWith('/auth/login')) {
      let body = ''; for await (const chunk of req) body += chunk;
      const input = JSON.parse(body);
      if (input.password !== 'password123') return json(401, { error: { code: 'UNAUTHORIZED' } });
      const fresh = credentials(input.email === userB.email ? userB : userA);
      return json(200, { data: fresh.data }, `refreshToken=${fresh.token}; HttpOnly; Expires=${fresh.session.expires}`);
    }
    if (req.method === 'GET' && pathname.endsWith('/mangas')) return json(200, { data: [manga], meta: { totalPages: 1 } });
    if (req.method === 'GET' && pathname.endsWith('/genres')) return json(200, { data: [] });
    if (req.method === 'GET' && pathname.endsWith('/comic-types')) return json(200, { data: [{ value: 'manga', label: 'Manga' }] });
    const raw = decodeURIComponent(req.headers.cookie?.match(/refreshToken=([^;]+)/)?.[1] ?? '');
    if (pathname.endsWith('/auth/revoke-refresh-token')) {
      revokeCalls++; if (tokens.get(raw)) tokens.get(raw).session.revoked = true;
      return json(200, { data: null });
    }
    if (pathname.endsWith('/auth/refresh')) {
      refreshCalls++;
      const current = tokens.get(raw);
      if (!current || current.used || current.session.revoked || mode === 'expired') {
        if (current?.used) current.session.revoked = true;
        return json(401, { error: { code: 'UNAUTHORIZED' } });
      }
      current.used = true; current.session.refreshes++;
      const fresh = credentials(current.session.user, current.session.sid, current.session.expires);
      await new Promise(resolve => setTimeout(resolve, delayMs));
      if (mode === 'disconnect') return req.socket.destroy();
      if (mode === 'unavailable') return json(503, {});
      return json(200, { data: fresh.data }, `refreshToken=${fresh.token}; HttpOnly; Expires=${fresh.session.expires}`);
    }
    const payload = req.headers.authorization?.split('.')[1];
    let claims; try { claims = JSON.parse(Buffer.from(payload ?? '', 'base64url').toString()); } catch {}
    const session = sessions.get(claims?.sid);
    if (!session || session.revoked || claims.exp <= Date.now()/1000) return json(401, { error: { code: 'UNAUTHORIZED' } });
    if (pathname.includes('/users/')) return json(200, { data: session.user });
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
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, sessions, tokens, writes, credentials, response,
    get refreshCalls() { return refreshCalls; }, get revokeCalls() { return revokeCalls; },
    set uploadDelay(value) { uploadDelay = value; }, set afterWrite(value) { afterWrite = value; },
    set mode(value) { mode = value; }, set delayMs(value) { delayMs = value; }, set uploadStatus(value) { uploadStatus = value; },
    async close() { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); } };
}
