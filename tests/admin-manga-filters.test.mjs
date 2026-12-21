import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adminMangaQuery, filterAdminMangas } from '../src/lib/admin-manga-filters.ts';

const action = { id: 'a', name: 'Hành động', slug: 'action' };
const adventure = { id: 'b', name: 'Phiêu lưu', slug: 'adventure' };
const records = [
  { id: '1', title: 'Ánh trăng', author: 'Nguyễn Cam', status: 'ongoing', comicType: 'manga', genres: [action, adventure] },
  { id: '2', title: 'Bình minh', author: 'Nguyễn Cam', status: 'completed', comicType: 'manhwa', genres: [action] },
  { id: '3', title: 'Chuyến đi', author: null, status: 'completed', comicType: 'manga', genres: [action, adventure] },
  { id: '4', title: 'Đêm mới', author: null, status: 'hiatus', genres: [] },
];
const empty = { comicType: '', statuses: [], genres: [] };

test('admin filters combine comic type, status OR and genre AND without changing the source catalog', () => {
  const filters = { comicType: 'manga', statuses: ['ongoing', 'completed'], genres: ['action', 'adventure'] };
  assert.deepEqual(filterAdminMangas(records, filters, '', 'default').map((item) => item.id), ['1', '3']);
  assert.deepEqual(filterAdminMangas(records, filters, '  NGUYỄN CAM  ', 'default').map((item) => item.id), ['1']);
  assert.equal(filterAdminMangas(records, { ...filters, comicType: 'manhwa' }, '', 'default').length, 0);
  assert.deepEqual(records.map((item) => item.id), ['1', '2', '3', '4']);
});

test('admin search, sorting and reset preserve all records including unclassified manga', () => {
  assert.deepEqual(filterAdminMangas(records, empty, 'CHUYẾN', 'default').map((item) => item.id), ['3']);
  assert.deepEqual(filterAdminMangas(records, empty, '', 'title-desc').map((item) => item.id), ['4', '3', '2', '1']);
  assert.deepEqual(filterAdminMangas([...records].reverse(), empty, '', 'title-asc').map((item) => item.id), ['1', '2', '3', '4']);
  assert.deepEqual(filterAdminMangas(records, { ...empty, comicType: 'unknown' }, '', 'default').map((item) => item.id), ['4']);
  assert.deepEqual(filterAdminMangas(records, empty, '', 'default'), records);
});

test('admin controller query only uses supported scalar filters and real genre slugs', () => {
  assert.deepEqual(Object.fromEntries(adminMangaQuery({ comicType: 'manga', statuses: ['ongoing'], genres: ['action', 'adventure'] })), {
    comicType: 'manga', status: 'ongoing', genre: 'action',
  });
  assert.deepEqual(Object.fromEntries(adminMangaQuery({ ...empty, statuses: ['ongoing', 'completed'] })), {});
  for (const filters of [null, { ...empty, comicType: 'bad' }, { ...empty, statuses: ['bad'] }, { ...empty, genres: ['Hành động'] }]) {
    assert.throws(() => adminMangaQuery(filters), /Bộ lọc truyện không hợp lệ/);
  }
});
