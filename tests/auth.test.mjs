import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { afterEach, beforeEach, test } from "node:test";
const values = new Map();
const key = Symbol.for("nexus.auth.test.cookies");
const cookieStore = { get: name => values.has(name) ? { value: values.get(name) } : undefined, set: (name, value) => values.set(name, value), delete: name => values.delete(name) };
globalThis[key] = cookieStore;
const service = { valid: async () => ({ token, version: 0, row: { user_id: mangaId } }), invalidate: async () => {} };
globalThis[Symbol.for("nexus.admin.test.service")] = service;
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  if (specifier.endsWith("session/request-session.ts")) return {
    url: "data:text/javascript," + encodeURIComponent(`
      import { SessionError } from "${new URL('../src/lib/session/token.service.ts', import.meta.url).href}";
      export async function assertSameOrigin() {}
      export function sessions() { return globalThis[Symbol.for("nexus.admin.test.service")]; }
      export async function currentSessionId() { const id = globalThis[Symbol.for("nexus.auth.test.cookies")].get("nexus-manga:session")?.value; if (!id) throw new SessionError(401, "MissingSession"); return id; }
    `), shortCircuit: true };
  return next(specifier, context);
} });
const adminModule = await import("../src/lib/admin.ts");
const { POST: uploadRoute } = await import("../src/app/api/admin/uploads/[...target]/route.ts");
const clientUpload = await import("../src/lib/admin-upload.ts");
hooks.deregister();
const originalFetch = globalThis.fetch;
const originalBase = process.env.NEXUS_API_URL;
function json(data) { return Response.json({ success: true, data }); }
beforeEach(() => { values.clear(); process.env.NEXUS_API_URL = "http://api.example.test"; });
afterEach(() => { globalThis.fetch = originalFetch; if (originalBase === undefined) delete process.env.NEXUS_API_URL; else process.env.NEXUS_API_URL = originalBase; });
const mangaId = "550e8400-e29b-41d4-a716-446655440000";
const chapterId = "550e8400-e29b-41d4-a716-446655440001";
const adminUser = { id: mangaId, email: "admin@example.com", role: "ADMIN", status: "ACTIVE" };
const token = `header.${Buffer.from(JSON.stringify({ sub: adminUser.id })).toString("base64url")}.signature`;
function session(role = "ADMIN", handle = () => json(null)) {
  values.set("nexus-manga:session", "a".repeat(43));
  globalThis.fetch = async (url, config) => {
    if (url.endsWith("/auth/refresh")) return json({ accessToken: token }, "rotated");
    if (url.endsWith(`/users/${adminUser.id}`)) return json({ ...adminUser, role });
    assert.equal(new Headers(config.headers).get("Authorization"), `Bearer ${token}`);
    if (config.body instanceof ReadableStream) {
      const body = await new Response(config.body, { headers: config.headers }).formData();
      config = { ...config, body, headers: {} };
    }
    return handle(url, config);
  };
}
async function upload(path, form, owner = mangaId) {
  const request = new Request(`http://localhost/api/admin/uploads/${path}`, { method: "POST", body: form, headers: { "x-upload-owner": owner } });
  return (await uploadRoute(request, { params: Promise.resolve({ target: path.split("/") }) })).json();
}
const uploadChapter = (form, owner) => upload(`mangas/${mangaId}/chapters${form.has("archive") ? "/import" : ""}`, form, owner);
function mangaForm() {
  const form = new FormData();
  for (const [key, value] of Object.entries({ title: "Truyện mới", slug: "truyen-moi", status: "ongoing", author: "Tác giả", releaseYear: "2026", genreIds: chapterId, isFeatured: "on" })) form.set(key, value);
  return form;
}

test("every admin entry point denies anonymous requests even with a forged access cookie", async () => {
  values.set("nexus-manga:access", token);
  globalThis.fetch = () => assert.fail("Anonymous requests must never reach the backend");
  const calls = [
    () => adminModule.loadAdminManga(mangaId), () => adminModule.loadAdminGenres(),
    () => adminModule.loadAdminUsers(), () => adminModule.loadAdminCatalog(), () => adminModule.loadAdminMangas({ comicType: '', statuses: [], genres: [] }), () => adminModule.saveAdminManga(null, mangaForm()),
    () => adminModule.saveAdminComicType(mangaId, "manga"),
    () => upload(`mangas/${mangaId}/cover`, new FormData()), () => adminModule.saveAdminGenre(null, new FormData()),
    () => adminModule.loadAdminChapters(mangaId), () => adminModule.saveAdminChapter(mangaId, null, new FormData()),
    () => adminModule.loadAdminPages(mangaId, chapterId), () => upload(`mangas/${mangaId}/chapters/${chapterId}/pages`, new FormData()),
    () => adminModule.deleteAdminRecord("manga", mangaId), () => adminModule.loadAdminUser(mangaId),
  ];
  for (const call of calls) assert.match((await call()).error, /đăng nhập/);
});

test("a reader cannot read admin lists or mutate content", async () => {
  session("USER", () => assert.fail("Non-admin must not access content endpoints"));
  assert.match((await adminModule.loadAdminUsers()).error, /quản trị viên/);
  assert.match((await adminModule.loadAdminCatalog()).error, /quản trị viên/);
  assert.match((await adminModule.loadAdminManga(mangaId)).error, /quản trị viên/);
  assert.match((await adminModule.loadAdminGenres()).error, /quản trị viên/);
  assert.match((await adminModule.loadAdminMangas({ comicType: '', statuses: [], genres: [] })).error, /quản trị viên/);
  assert.match((await adminModule.loadAdminUser(mangaId)).error, /quản trị viên/);
  assert.match((await adminModule.deleteAdminRecord("manga", mangaId)).error, /quản trị viên/);
  assert.match((await adminModule.saveAdminComicType(mangaId, "manga")).error, /quản trị viên/);
});

test("admin manga filters use the existing authenticated controller and read all candidate pages", async () => {
  const requests = [];
  session("ADMIN", (url, config) => {
    const parsed = new URL(url);
    requests.push(parsed);
    assert.equal(config.method, 'GET');
    assert.equal(parsed.pathname, '/api/v1/mangas');
    return Response.json({ data: [{ id: parsed.searchParams.get('page') }], meta: { totalPages: 2 } });
  });
  const result = await adminModule.loadAdminMangas({ comicType: 'manhwa', statuses: ['completed'], genres: ['action', 'adventure'] });
  assert.deepEqual(result.data.map((item) => item.id), ['1', '2']);
  for (const [index, url] of requests.entries()) {
    assert.deepEqual(Object.fromEntries(url.searchParams), { comicType: 'manhwa', status: 'completed', genre: 'action', limit: '50', page: String(index + 1) });
  }
  assert.equal(requests.length, 2);
});

test("admin manga filters reject invalid filters without accessing the catalog", async () => {
  session("ADMIN", () => assert.fail('Invalid filters must not reach the catalog'));
  assert.match((await adminModule.loadAdminMangas({ comicType: '', statuses: ['bad'], genres: [] })).error, /Bộ lọc truyện không hợp lệ/);
});

test("admin detail and genres use existing authenticated endpoints without loading the whole catalog", async () => {
  const requests = [];
  const manga = { id: mangaId, title: 'Ánh trăng', artist: 'Hải Nam', genres: [] };
  session("ADMIN", (url) => {
    requests.push(new URL(url).pathname);
    return json(url.endsWith('/genres') ? [] : manga);
  });
  assert.deepEqual((await adminModule.loadAdminManga(mangaId)).data, manga);
  assert.deepEqual((await adminModule.loadAdminGenres()).data, []);
  assert.deepEqual(requests, [`/api/v1/mangas/${mangaId}`, '/api/v1/genres']);
});

test("invalid manga IDs and IDs containing path separators never reach the detail endpoint", async () => {
  session("ADMIN", () => assert.fail('Invalid identifiers must not access content endpoints'));
  for (const value of ['bad', '../genres', `${mangaId}/chapters`]) assert.match((await adminModule.loadAdminManga(value)).error, /Mã dữ liệu không hợp lệ/);
});

test("admin user lookup reads only existing detail and profile endpoints", async () => {
  const requests = [];
  const account = { id: chapterId, email: "reader@example.com", role: "USER", status: "ACTIVE", createdAt: "2026-01-01T00:00:00+07:00", emailVerifiedAt: null };
  const profile = { userId: chapterId, displayName: "Độc giả Nexus", avatarUrl: null, bio: "Yêu manga." };
  session("ADMIN", (url) => {
    requests.push(url);
    if (url.endsWith(`/users/${chapterId}/profile`)) return json(profile);
    assert.ok(url.endsWith(`/users/${chapterId}`));
    return json(account);
  });
  assert.deepEqual(await adminModule.loadAdminUser(chapterId), { data: { account, profile, profileUnavailable: false } });
  assert.equal(requests.length, 2);
  assert.ok(requests.every(url => !url.endsWith("/users")));
});

test("missing extended user profiles do not hide available account data", async () => {
  session("ADMIN", (url) => {
    assert.ok(url.endsWith("/profile"));
    return new Response(null, { status: 404 });
  });
  const result = await adminModule.loadAdminUser(mangaId);
  assert.equal(result.error, undefined);
  assert.equal(result.data.account.email, adminUser.email);
  assert.equal(result.data.profile, null);
  assert.equal(result.data.profileUnavailable, true);
});

test("invalid and unknown user IDs produce errors without inventing user records", async () => {
  session("ADMIN", () => assert.fail("Invalid ID must not reach lookup endpoints"));
  assert.ok((await adminModule.loadAdminUser("../../users")).error);
  session("ADMIN", () => new Response(null, { status: 404 }));
  const result = await adminModule.loadAdminUser(chapterId);
  assert.ok(result.error);
  assert.equal(result.data, undefined);
});

test("admin manga create and update send only fields supported by the backend", async () => {
  const calls = [];
  session("ADMIN", (url, config) => { calls.push({ url, config }); return json({ id: mangaId }); });
  assert.equal((await adminModule.saveAdminManga(null, mangaForm())).data.id, mangaId);
  assert.equal(calls[0].config.method, "POST");
  assert.deepEqual(JSON.parse(calls[0].config.body), { title: "Truyện mới", slug: "truyen-moi", status: "ongoing", author: "Tác giả", artist: "", description: "", isFeatured: true, genreIds: [chapterId], releaseYear: 2026 });
  await adminModule.saveAdminManga(mangaId, mangaForm());
  assert.equal(calls[1].config.method, "PATCH");
  assert.ok(calls[1].url.endsWith(`/mangas/${mangaId}`));
});

test("admin can create, edit, and clear manga descriptions", async () => {
  const calls = [];
  session("ADMIN", (url, config) => {
    const payload = JSON.parse(config.body);
    calls.push({ method: config.method, description: payload.description });
    return json({ id: mangaId, description: payload.description });
  });
  const form = mangaForm();
  form.set("description", "  Cuộc phiêu lưu trên biển.\n\nMột hành trình mới.  ");
  const created = await adminModule.saveAdminManga(null, form);
  assert.equal(created.data.description, "Cuộc phiêu lưu trên biển.\n\nMột hành trình mới.");
  form.set("description", "Mô tả mới.");
  assert.equal((await adminModule.saveAdminManga(mangaId, form)).data.description, "Mô tả mới.");
  form.set("description", "");
  assert.equal((await adminModule.saveAdminManga(mangaId, form)).data.description, "");
  assert.deepEqual(calls, [
    { method: "POST", description: "Cuộc phiêu lưu trên biển.\n\nMột hành trình mới." },
    { method: "PATCH", description: "Mô tả mới." },
    { method: "PATCH", description: "" },
  ]);
});

test("manga actions reject binary files; creation and cover upload use separate requests", async () => {
  const calls = [];
  session("ADMIN", (url, config) => {
    calls.push(url);
    if (url.endsWith("/cover")) {
      assert.ok(config.body instanceof FormData);
      assert.equal(config.body.get("coverImage").name, "cover.png");
      return json({ id: mangaId, coverImage: "https://images.test/cover.png" });
    }
    assert.equal(JSON.parse(config.body).coverFile, undefined);
    return json({ id: mangaId });
  });
  const form = mangaForm(); form.set("coverFile", new File(["png"], "cover.png", { type: "image/png" }));
  assert.ok((await adminModule.saveAdminManga(null, form)).error);
  assert.equal(calls.length, 0);
  const cover = form.get("coverFile"); form.delete("coverFile");
  const created = await adminModule.saveAdminManga(null, form);
  const payload = new FormData(); payload.set("coverImage", cover);
  assert.equal((await upload(`mangas/${created.data.id}/cover`, payload)).data.coverImage, "https://images.test/cover.png");
  assert.equal(calls.length, 2);
});

test("admin catalog loads every backend page and genre records", async () => {
  session("ADMIN", (url) => {
    if (url.endsWith("/genres")) return json([{ id: chapterId, name: "Hành động" }]);
    return new Response(JSON.stringify({ data: [{ id: new URL(url).searchParams.get("page") }], meta: { totalPages: 2 } }));
  });
  const result = await adminModule.loadAdminCatalog();
  assert.deepEqual(result.data.mangas.map(item => item.id), ["1", "2"]);
  assert.equal(result.data.genres[0].name, "Hành động");
});

test("chapter management loads drafts as well as published chapters", async () => {
  session("ADMIN", (url) => {
    assert.ok(!url.includes("status="));
    return new Response(JSON.stringify({ data: [{ id: chapterId, number: "1.50", status: "draft" }], meta: { totalPages: 1 } }));
  });
  assert.equal((await adminModule.loadAdminChapters(mangaId)).data[0].status, "draft");
});

test("chapter creation sends multipart images and never sends an unsupported draft status", async () => {
  session("ADMIN", (url, config) => {
    assert.ok(url.endsWith(`/mangas/${mangaId}/chapters`));
    assert.equal(config.method, "POST"); assert.ok(config.body instanceof FormData);
    assert.equal(config.body.get("number"), "1.5"); assert.equal(config.body.has("status"), false);
    assert.equal(config.body.getAll("images").length, 1);
    assert.equal(config.headers["Content-Type"], undefined);
    return json({ id: chapterId });
  });
  const form = new FormData(); form.set("number", "1.5"); form.append("images", new File([new Uint8Array([255, 216, 255])], "1.jpg", { type: "image/jpeg" }));
  assert.equal((await uploadChapter(form)).data.id, chapterId);
});

test("invalid IDs, chapter numbers and missing images never reach mutation endpoints", async () => {
  session("ADMIN", () => assert.fail("Invalid data must not reach a mutation"));
  assert.ok((await adminModule.deleteAdminRecord("manga", "../../users")).error);
  assert.ok((await adminModule.saveAdminManga("invalid-id", mangaForm())).error);
  const form = new FormData(); form.set("number", "1.555");
  assert.ok((await clientUpload.uploadAdminChapter(mangaId, form, mangaId)).error);
  form.set("number", "1");
  assert.match((await clientUpload.uploadAdminChapter(mangaId, form, mangaId)).error, /ảnh/);
});

test("delete accepts empty 204 responses and surfaces backend permission and conflict errors", async () => {
  session("ADMIN", (url, config) => { assert.equal(config.method, "DELETE"); return new Response(null, { status: 204 }); });
  assert.deepEqual(await adminModule.deleteAdminRecord("chapter", chapterId, mangaId), { data: null });
  session("ADMIN", () => new Response(null, { status: 403 }));
  assert.match((await adminModule.deleteAdminRecord("manga", mangaId)).error, /quyền quản trị/);
  session("ADMIN", () => new Response(null, { status: 409 }));
  assert.match((await adminModule.saveAdminManga(null, mangaForm())).error, /trùng/);
});

test("a banned admin is denied before any content request", async () => {
  session("ADMIN", () => assert.fail("No content access"));
  globalThis.fetch = async () => json({ ...adminUser, status: "BANNED" });
  assert.equal((await adminModule.loadAdminCatalog()).status, 403);
});

test("cover URL updates use the manga PATCH contract and reject unsafe protocols", async () => {
  session("ADMIN", (url, config) => {
    assert.ok(url.endsWith(`/mangas/${mangaId}`));
    assert.equal(config.method, "PATCH");
    assert.deepEqual(JSON.parse(config.body), { coverImage: "https://images.example.com/new-cover.jpg" });
    return json({ id: mangaId, coverImage: "https://images.example.com/new-cover.jpg" });
  });
  const form = new FormData(); form.set("coverUrl", "https://images.example.com/new-cover.jpg");
  assert.equal((await adminModule.saveAdminCoverUrl(mangaId, String(form.get("coverUrl")))).data.coverImage, "https://images.example.com/new-cover.jpg");
  session("ADMIN", () => assert.fail("Invalid cover URLs must never reach a mutation endpoint"));
  for (const url of ["javascript:alert(1)", "file:///tmp/cover.jpg", "not-a-url"]) {
    form.set("coverUrl", url);
    assert.ok((await adminModule.saveAdminCoverUrl(mangaId, String(form.get("coverUrl")))).error);
  }
});


test("folder CBZ import creates a chapter through the archive endpoint with admin credentials", async () => {
  session("ADMIN", (url, config) => {
    assert.ok(url.endsWith(`/mangas/${mangaId}/chapters/import`));
    assert.equal(config.method, "POST");
    assert.equal(config.headers["Content-Type"], undefined);
    assert.equal(config.body.get("number"), "2");
    assert.equal(config.body.get("archive").name, "Chapter 2.cbz");
    assert.equal(config.body.has("images"), false);
    return json({ id: chapterId });
  });
  const form = new FormData(); form.set("number", "2");
  form.set("archive", new File(["archive content"], "Chapter 2.cbz"));
  assert.equal((await uploadChapter(form)).data.id, chapterId);
});

test("folder CBZ import rejects mixed sources, invalid extensions and empty archives", async () => {
  session("ADMIN", () => assert.fail("Invalid archive must not reach a mutation"));
  const form = new FormData(); form.set("number", "2");
  form.set("archive", new File(["data"], "chapter.zip"));
  assert.ok((await clientUpload.uploadAdminChapter(mangaId, form, mangaId)).error);
  form.set("archive", new File([], "chapter.cbz"));
  assert.ok((await clientUpload.uploadAdminChapter(mangaId, form, mangaId)).error);
  form.set("archive", new File(["data"], "chapter.cbz"));
  form.set("images", new File(["data"], "1.png", { type: "image/png" }));
  assert.ok((await clientUpload.uploadAdminChapter(mangaId, form, mangaId)).error);
});


test("upload failures retain backend error details and request IDs for the result screen", async () => {
  session("ADMIN", () => new Response(JSON.stringify({ message: "Image page-03.png is invalid", error: { code: "INVALID_IMAGE", message: "Image page-03.png is invalid" }, requestId: "request-image-03" }), { status: 400, headers: { "Content-Type": "application/json" } }));
  const form = new FormData(); form.set("number", "1"); form.set("images", new File(["bad-image"], "page-03.png", { type: "image/png" }));
  const result = await uploadChapter(form);
  assert.match(result.error, /page-03.png/);
  assert.equal(result.status, 400);
  assert.equal(result.code, "INVALID_IMAGE");
  assert.equal(result.requestId, "request-image-03");
  assert.equal(result.uncertain, false);
});

test("server and network upload errors are uncertain and never expose internal server messages", async () => {
  const form = new FormData(); form.set("number", "1"); form.set("images", new File(["image"], "1.png", { type: "image/png" }));
  session("ADMIN", () => new Response(JSON.stringify({ message: "Sensitive internal stack", error: { code: "INTERNAL_ERROR", message: "Sensitive internal stack" }, requestId: "request-server" }), { status: 500 }));
  const failed = await uploadChapter(form);
  assert.equal(failed.uncertain, true);
  assert.equal(failed.requestId, "request-server");
  assert.ok(!failed.error.includes("Sensitive"));
  session("ADMIN", () => { throw new TypeError("fetch failed"); });
  assert.equal((await uploadChapter(form)).uncertain, true);
});


test("admin creates and edits comic classification while omitted fields stay omitted", async () => {
  const calls = [];
  session("ADMIN", (url, config) => {
    calls.push({ method: config.method, payload: JSON.parse(config.body) });
    return json({ id: mangaId, comicType: JSON.parse(config.body).comicType ?? "unknown" });
  });
  const form = mangaForm(); form.set("comicType", "manhwa");
  assert.equal((await adminModule.saveAdminManga(null, form)).data.comicType, "manhwa");
  form.set("comicType", "other");
  assert.equal((await adminModule.saveAdminManga(mangaId, form)).data.comicType, "other");
  form.delete("comicType");
  await adminModule.saveAdminManga(mangaId, form);
  assert.deepEqual(calls.map((call) => call.method), ["POST", "PATCH", "PATCH"]);
  assert.equal(calls[0].payload.comicType, "manhwa");
  assert.equal(calls[1].payload.comicType, "other");
  assert.equal(Object.hasOwn(calls[2].payload, "comicType"), false);
});

test("admin rejects invalid comic classifications before sending a write", async () => {
  session("ADMIN", () => assert.fail("Invalid comic type must not reach the backend"));
  for (const value of ["webtoon", "MANHWA", "", "constructor"]) {
    const form = mangaForm(); form.set("comicType", value);
    assert.ok((await adminModule.saveAdminManga(null, form)).error);
  }
});


test("quick classification changes only comicType and preserves the rest of the manga", async () => {
  const stored = { id: mangaId, title: "Tên truyện", author: "Tác giả", description: "Mô tả", genreIds: [chapterId], comicType: "unknown" };
  session("ADMIN", (url, config) => {
    assert.equal(url, `http://api.example.test/api/v1/mangas/${mangaId}`);
    assert.equal(config.method, "PATCH");
    assert.deepEqual(JSON.parse(config.body), { comicType: "manhua" });
    return json({ ...stored, ...JSON.parse(config.body) });
  });
  assert.deepEqual((await adminModule.saveAdminComicType(mangaId, "manhua")).data, { ...stored, comicType: "manhua" });
});

test("quick classification rejects invalid IDs and types and reports failed saves", async () => {
  session("ADMIN", () => assert.fail("Invalid classification must not reach a write"));
  assert.ok((await adminModule.saveAdminComicType("bad-id", "manga")).error);
  for (const value of ["mangua", "webtoon", "", "constructor"]) assert.ok((await adminModule.saveAdminComicType(mangaId, value)).error);
  session("ADMIN", () => new Response(null, { status: 503 }));
  assert.match((await adminModule.saveAdminComicType(mangaId, "manhwa")).error, /503/);
});


test("admin account directory preserves pagination and safely encodes email search", async () => {
  const accounts = [{ id: chapterId, email: "new+reader@example.com", role: "USER", status: "ACTIVE" }];
  const meta = { page: 2, limit: 20, total: 21, totalPages: 2 };
  session("ADMIN", (url, config) => {
    const request = new URL(url);
    assert.equal(request.pathname, "/api/v1/users");
    assert.equal(request.searchParams.get("page"), "2");
    assert.equal(request.searchParams.get("limit"), "20");
    assert.equal(request.searchParams.get("search"), "new+reader@example.com");
    assert.equal(config.cache, "no-store");
    return new Response(JSON.stringify({ data: accounts, meta }));
  });
  assert.deepEqual(await adminModule.loadAdminUsers(2, " new+reader@example.com "), { data: { users: accounts, meta } });
});

test("admin account directory rejects invalid filters and surfaces backend errors", async () => {
  session("ADMIN", () => assert.fail("Invalid filters must not reach the directory endpoint"));
  for (const [page, search] of [[0, ""], [1.5, ""], [1000001, ""], [1, "x".repeat(256)], [1, null]]) {
    assert.ok((await adminModule.loadAdminUsers(page, search)).error);
  }
  session("ADMIN", () => new Response(null, { status: 403 }));
  assert.match((await adminModule.loadAdminUsers()).error, /quyền quản trị/);
});


test("chapter/page uploads reject a changed account before sending a write", async () => {
  session("ADMIN", () => assert.fail("Changed account must never upload"));
  for (const call of [
    () => uploadChapter(new FormData(), chapterId),
    () => upload(`mangas/${mangaId}/chapters/${chapterId}/pages`, new FormData(), chapterId),
  ]) {
    const result = await call();
    assert.equal(result.status, 401); assert.equal(result.code, "UPLOAD_ACCOUNT_CHANGED");
    assert.equal(result.uncertain, false);
  }
});

test("upload handler checks live ADMIN role and restricts forwarding to multipart upload paths", async () => {
  session("USER", () => assert.fail("Non-admin must not upload"));
  assert.equal((await upload(`mangas/${mangaId}/cover`, new FormData())).status, 403);
  session("ADMIN", () => assert.fail("Invalid paths must not reach the backend"));
  for (const path of ['users', `mangas/${mangaId}`, `mangas/${mangaId}/chapters/${chapterId}`, 'mangas/invalid/cover']) {
    assert.equal((await upload(path, new FormData())).status, 404);
  }
  const path = `mangas/${mangaId}/cover`;
  const headers = { 'x-upload-owner': mangaId, 'content-type': 'application/json' };
  const request = new Request(`http://localhost/${path}`, { method: 'POST', body: '{}', headers });
  assert.equal((await uploadRoute(request, { params: Promise.resolve({ target: path.split('/') }) })).status, 415);
  headers['content-type'] = 'multipart/form-data; boundary=test'; headers['content-length'] = String(6 * 1024 * 1024);
  const oversized = new Request(`http://localhost/${path}`, { method: 'POST', body: 'data', headers });
  assert.equal((await uploadRoute(oversized, { params: Promise.resolve({ target: path.split('/') }) })).status, 413);
});

test("single-use upload streams are never replayed even after a recognized guard 401", async () => {
  let calls = 0;
  session("ADMIN", () => { calls++; return Response.json({ error: { code: 'UNAUTHORIZED' } }, { status: 401 }); });
  const form = new FormData(); form.set('number', '1'); form.set('images', new File(['image'], '1.png', { type: 'image/png' }));
  const result = await uploadChapter(form);
  assert.equal(calls, 1); assert.equal(result.status, 401); assert.equal(result.uncertain, false);
});

test("stream size is bounded even when the client omits Content-Length", async () => {
  let sent = 0;
  session();
  globalThis.fetch = async (url, config) => {
    if (url.endsWith(`/users/${mangaId}`)) return json(adminUser);
    for await (const chunk of config.body) { assert.ok(chunk.byteLength); }
    sent++; return json({});
  };
  const path = `mangas/${mangaId}/cover`;
  const request = new Request(`http://localhost/${path}`, {
    method: 'POST', duplex: 'half', headers: { 'x-upload-owner': mangaId, 'content-type': 'multipart/form-data; boundary=test' },
    body: new ReadableStream({ start(controller) { for (let index = 0; index < 7; index++) controller.enqueue(new Uint8Array(1024 * 1024)); controller.close(); } }),
  });
  const result = await (await uploadRoute(request, { params: Promise.resolve({ target: path.split('/') }) })).json();
  assert.equal(result.status, 413); assert.equal(result.code, 'UPLOAD_TOO_LARGE'); assert.equal(result.uncertain, true); assert.equal(sent, 0);
});
