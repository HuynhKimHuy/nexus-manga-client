import http from 'node:http';
import { backendFixture, userA } from '../session/fixture.mjs';

const uuid = (value) => `10000000-0000-4000-8000-${String(value).padStart(12, '0')}`;
export async function adminFixture() {
  const auth = await backendFixture({ ttl: 600 });
  const requests = [], uploads = [];
  const genres = [{ id: uuid(900), name: 'Hành động', slug: 'action', description: null }, { id: uuid(901), name: 'Phiêu lưu', slug: 'adventure', description: null }];
  const mangas = Array.from({ length: 36 }, (_, index) => ({
    id: uuid(index + 1), title: `Ánh trăng ${String(index + 1).padStart(2, '0')}`, slug: `anh-trang-${index + 1}`, author: index % 2 ? 'Thanh Lam' : 'Minh An', artist: 'Hải Nam',
    description: 'Một cuộc phiêu lưu dưới ánh trăng.\n\nNhững người bạn khám phá một thành phố mới.', comicType: index % 2 ? 'manhwa' : 'manga', status: index % 3 ? 'ongoing' : 'completed', releaseYear: 2025,
    coverImage: null, genres: index % 2 ? genres.slice(0, 1) : genres, rating: '4.5', views: String(index * 100), isFeatured: index === 0, updatedAt: '2026-12-01T00:00:00Z',
  }));
  const chapters = new Map(mangas.map((manga, index) => [manga.id, [
    { id: uuid(1000 + index * 10 + 1), mangaId: manga.id, number: '1', title: 'Khởi đầu', status: 'published' },
    { id: uuid(1000 + index * 10 + 2), mangaId: manga.id, number: '2', title: 'Chuyến đi', status: 'published' },
    { id: uuid(1000 + index * 10 + 3), mangaId: manga.id, number: '2.5', title: 'Đêm trở lại', status: 'draft' },
  ]]));
  const pages = new Map();
  let delay = 0, disconnect = false;
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://fixture');
    const path = url.pathname;
    const json = (code, value) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
    try {
      if (path.startsWith('/image/')) {
        res.setHeader('Content-Type', 'image/svg+xml');
        return res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="560"><rect width="400" height="560" fill="#f4eddf"/><rect x="20" y="20" width="360" height="520" fill="#fff" stroke="#152238" stroke-width="4"/><circle cx="200" cy="160" r="80" fill="#ffad0a"/><text x="60" y="330" font-size="32" fill="#152238">Trang ${path.split('/').at(-1)}</text></svg>`);
      }
      if (path.endsWith('/mangas') && req.method === 'GET') {
        requests.push({ path, query: Object.fromEntries(url.searchParams) });
        let data = mangas.filter((manga) => (!url.searchParams.get('comicType') || manga.comicType === url.searchParams.get('comicType')) && (!url.searchParams.get('status') || manga.status === url.searchParams.get('status')) && (!url.searchParams.get('genre') || manga.genres.some((genre) => genre.slug === url.searchParams.get('genre'))));
        const page = Number(url.searchParams.get('page') || 1), limit = Number(url.searchParams.get('limit') || 50);
        return json(200, { data: data.slice((page - 1) * limit, page * limit), meta: { totalPages: Math.ceil(data.length / limit) } });
      }
      if (path.endsWith('/comic-types')) return json(200, { data: [{ value: 'manga', label: 'Manga' }, { value: 'manhwa', label: 'Manhwa' }] });
      if (path.endsWith('/genres') && req.method === 'GET') return json(200, { data: genres });
      const match = path.match(/^\/api\/v1\/mangas\/([^/]+)(?:\/chapters(?:\/([^/]+)(\/pages)?)?)?$/);
      if (match) {
        const [, mangaId, chapterId, isPages] = match;
        const payload = req.headers.authorization?.split('.')[1];
        let claims; try { claims = JSON.parse(Buffer.from(payload ?? '', 'base64url')); } catch {}
        const session = auth.accounts.get(claims?.sub);
        if (!session || session.user.status !== 'ACTIVE') return json(401, { error: { code: 'UNAUTHORIZED' } });
        requests.push({ path, method: req.method });
        const manga = mangas.find((item) => item.id === mangaId);
        if (!manga) return json(404, {});
        if (!path.includes('/chapters')) {
          if (req.method === 'PATCH') {
            let raw = ''; for await (const chunk of req) raw += chunk;
            const body = JSON.parse(raw); Object.assign(manga, body);
            if (body.genreIds) manga.genres = genres.filter((genre) => body.genreIds.includes(genre.id));
          }
          return json(200, { data: manga });
        }
        const list = chapters.get(mangaId);
        const chapter = chapterId ? list.find((item) => item.id === chapterId) : null;
        if (chapterId && !chapter) return json(404, {});
        if (isPages && req.method === 'GET') return json(200, { data: pages.get(chapterId) ?? [] });
        if (req.method === 'GET') return json(200, { data: list, meta: { totalPages: 1 } });
        if (req.method === 'PATCH') {
          let raw = ''; for await (const chunk of req) raw += chunk;
          Object.assign(chapter, JSON.parse(raw)); if (disconnect) return req.socket.destroy(); return json(200, { data: chapter });
        }
        if (req.method === 'DELETE') { chapters.set(mangaId, list.filter((item) => item.id !== chapterId)); pages.delete(chapterId); res.writeHead(204); return res.end(); }
        if (req.method === 'POST') {
          const form = await new Request('http://fixture', { method: 'POST', body: req, headers: req.headers, duplex: 'half' }).formData();
          const files = form.getAll('images');
          const start = Number(form.get('startPage') || 1);
          if (isPages && chapter.status !== 'draft') return json(409, {});
          const target = chapter ?? { id: uuid(9000 + uploads.length), mangaId, number: String(form.get('number')), title: String(form.get('title') || ''), status: 'published' };
          const existing = pages.get(target.id) ?? [];
          if (files.some((_, index) => existing.some((page) => page.pageNumber === start + index))) return json(409, {});
          const added = files.map((_, index) => ({ pageNumber: start + index, url: `http://127.0.0.1:${server.address().port}/image/${start + index}` }));
          pages.set(target.id, [...existing, ...added]); if (!chapter) list.push(target);
          uploads.push({ path, number: target.number, start, count: files.length, names: files.map((file) => file.name) });
          await new Promise((resolve) => setTimeout(resolve, delay));
          if (disconnect) return req.socket.destroy();
          return json(201, { data: isPages ? added : target });
        }
      }
      const upstream = await fetch(auth.url + req.url, { method: req.method, headers: req.headers, ...(req.method !== 'GET' && req.method !== 'HEAD' ? { body: req, duplex: 'half' } : {}) });
      res.writeHead(upstream.status, Object.fromEntries(upstream.headers)); res.end(Buffer.from(await upstream.arrayBuffer()));
    } catch (error) { json(500, { error: { message: error.message } }); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  mangas.forEach((manga) => { manga.coverImage = `${base}/image/cover`; });
  for (const list of chapters.values()) for (const chapter of list) pages.set(chapter.id, [1, 2, 3].map((number) => ({ pageNumber: number, url: `${base}/image/${number}` })));
  return { url: base, requests, uploads, mangas, chapters, user: userA, get delay() { return delay; }, set delay(value) { delay = value; }, set disconnect(value) { disconnect = value; },
    async close() { await new Promise((resolve) => server.close(resolve)); await auth.close(); } };
}
