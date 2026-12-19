import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { readUploadResponse, uploadAdminChapter, uploadAdminCover, uploadAdminPages } from '../src/lib/admin-upload.ts';

const original = globalThis.XMLHttpRequest;
afterEach(() => { globalThis.XMLHttpRequest = original; });
const owner = '550e8400-e29b-41d4-a716-446655440000';
const form = () => {
  const body = new FormData(); body.set('number', '1'); body.set('startPage', '1');
  body.set('images', new File(['image'], '1.png', { type: 'image/png' })); return body;
};

test('edge blocks, gateway errors and application denials have distinct outcomes', () => {
  const cf = new Headers({ 'cf-ray': 'ray-test', 'content-type': 'text/html' });
  const blocked = readUploadResponse(403, '<html>Cloudflare</html>', cf);
  assert.equal(blocked.code, 'CLOUDFLARE_ERROR'); assert.equal(blocked.uncertain, false); assert.equal(blocked.requestId, 'ray-test');
  assert.equal(readUploadResponse(524, '<html>Cloudflare timeout</html>', cf).uncertain, true);
  for (const status of [401, 403]) {
    const denied = readUploadResponse(status, JSON.stringify({ error: 'Application denial', code: 'ADMIN_REQUIRED', uncertain: false }), new Headers({ 'x-nexus-upload': '1' }));
    assert.equal(denied.error, 'Application denial'); assert.equal(denied.status, status); assert.equal(denied.uncertain, false);
  }
  assert.equal(readUploadResponse(200, '<html>Unexpected login page</html>', new Headers()).uncertain, true);
  assert.equal(readUploadResponse(502, '{}', new Headers()).uncertain, true);
});

test('all binary transports use multipart HTTP without action headers or browser tokens', async () => {
  const requests = [], progress = [];
  globalThis.XMLHttpRequest = class {
    upload = {}; headers = {}; status = 200; responseText = JSON.stringify({ data: { id: 'saved' } });
    open(method, url) { this.method = method; this.url = url; }
    setRequestHeader(key, value) { this.headers[key] = value; }
    getAllResponseHeaders() { return 'x-nexus-upload: 1\r\ncontent-type: application/json\r\n'; }
    send(body) { requests.push({ ...this, body }); this.upload.onprogress({ lengthComputable: true, loaded: 50, total: 100 }); this.onload(); }
  };
  assert.ok((await uploadAdminChapter(owner, form(), owner, { onProgress: percent => progress.push(percent) })).data);
  const archive = new FormData(); archive.set('number', '2'); archive.set('archive', new File(['zip'], 'Chapter 2.cbz'));
  await uploadAdminChapter(owner, archive, owner);
  const cover = new FormData(); cover.set('coverImage', new File(['image'], 'cover.png', { type: 'image/png' }));
  await uploadAdminCover(owner, cover, owner);
  await uploadAdminPages(owner, owner, form(), owner);
  assert.deepEqual(requests.map(request => request.url), [
    `/api/admin/uploads/mangas/${owner}/chapters`, `/api/admin/uploads/mangas/${owner}/chapters/import`,
    `/api/admin/uploads/mangas/${owner}/cover`, `/api/admin/uploads/mangas/${owner}/chapters/${owner}/pages`,
  ]);
  for (const request of requests) {
    assert.equal(request.method, 'POST'); assert.ok(request.body instanceof FormData);
    assert.deepEqual(request.headers, { 'X-Upload-Owner': owner });
  }
  assert.deepEqual(progress, [50]);
});

test('network loss, timeout and cancellation never resend an uncertain upload', async () => {
  for (const event of ['onerror', 'ontimeout', 'onabort']) {
    let sends = 0;
    globalThis.XMLHttpRequest = class {
      upload = {}; open() {} setRequestHeader() {}
      send() { sends++; this[event](); }
    };
    assert.equal((await uploadAdminChapter(owner, form(), owner)).uncertain, true);
    assert.equal(sends, 1);
  }
  let abortRequest;
  globalThis.XMLHttpRequest = class {
    upload = {}; open() {} setRequestHeader() {} send() { abortRequest = () => this.abort(); }
    abort() { this.onabort(); }
  };
  const controller = new AbortController();
  const pending = uploadAdminChapter(owner, form(), owner, { signal: controller.signal });
  controller.abort(); assert.ok(abortRequest); assert.equal((await pending).code, 'UPLOAD_CANCELLED');
  assert.equal((await uploadAdminChapter(owner, form(), owner, { signal: controller.signal })).uncertain, false);
});
