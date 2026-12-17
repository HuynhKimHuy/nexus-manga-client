import http from 'node:http';

// Deliberately large, deterministic catalog and chapter. Bind only to loopback.
const port = Number(process.env.NEXUS_FIXTURE_PORT || 3114);
const id = (number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const image = (number) => `http://127.0.0.1:${port}/image/${number}.svg`;
const mangas = Array.from({ length: 120 }, (_, index) => ({
  id: id(index + 1), slug: `manga-${index + 1}`, title: `Truyện kiểm thử ${index + 1}`,
  description: 'Dữ liệu cố định để kiểm tra hiệu năng và thao tác đọc.',
  coverImage: image(index + 1), author: 'Tác giả', status: 'ongoing',
  comicType: ['manga', 'manhwa', 'manhua'][index % 3], rating: '4.8',
  views: String(1000 + index), releaseYear: 2026, updatedAt: '2026-12-01T00:00:00Z',
  genres: [{ name: 'Hành động' }],
}));

http.createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost');
  response.setHeader('Access-Control-Allow-Origin', '*');
  if (url.pathname.includes('/image/')) {
    const number = Number.parseInt(url.pathname.split('/').at(-1));
    const width = number === 0 ? 1200 : 764;
    const height = number === 0 ? 400 : 1200;
    response.setHeader('Content-Type', 'image/svg+xml');
    response.setHeader('Cache-Control', 'public,max-age=3600');
    response.end(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <rect width="100%" height="100%" fill="${number % 2 ? '#e8d9c5' : '#d1e4ef'}"/>
      <rect x="35" y="70" width="${width - 70}" height="${height - 140}" fill="white" stroke="#25354c" stroke-width="8"/>
      <text x="70" y="155" font-size="45" fill="#25354c">Trang ${number}</text></svg>`);
    return;
  }
  response.setHeader('Content-Type', 'application/json');
  if (url.pathname.endsWith('/comic-types')) {
    response.end(JSON.stringify({ data: [
      { value: 'manga', label: 'Manga' }, { value: 'manhwa', label: 'Manhwa' },
      { value: 'manhua', label: 'Manhua' },
    ] }));
    return;
  }
  if (url.pathname.endsWith('/pages')) {
    response.end(JSON.stringify({ data: Array.from({ length: 301 }, (_, index) => ({
      pageNumber: index + 1, url: image(index),
    })) }));
    return;
  }
  let data = [];
  if (url.pathname.endsWith('/chapters')) {
    data = Array.from({ length: 3 }, (_, index) => ({
      id: id(1001 + index), mangaId: id(1), number: String(index + 1),
      title: `Chương ${index + 1}`, updatedAt: '2026-12-01T00:00:00Z',
    }));
  } else if (url.pathname.endsWith('/mangas')) data = mangas;
  const page = Number(url.searchParams.get('page') || 1);
  const limit = Number(url.searchParams.get('limit') || 50);
  response.end(JSON.stringify({ data: data.slice((page - 1) * limit, page * limit),
    meta: { totalPages: Math.ceil(data.length / limit), total: data.length } }));
}).listen(port, '127.0.0.1');
