import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { afterEach, beforeEach, test } from "node:test";

const values = new Map();
const options = new Map();
const key = Symbol.for("nexus.auth.test.cookies");
const cookieStore = {
  get: (name) => values.has(name) ? { value: values.get(name) } : undefined,
  set: (name, value, config) => { values.set(name, value); options.set(name, config); },
  delete: (name) => values.delete(name),
};
globalThis[key] = cookieStore;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "next/headers") return {
      url: "data:text/javascript," + encodeURIComponent('export async function cookies() { return globalThis[Symbol.for("nexus.auth.test.cookies")]; }'),
      shortCircuit: true,
    };
    if (specifier === "./auth" && context.parentURL.endsWith("/admin.ts")) return { url: new URL("./auth.ts", context.parentURL).href, shortCircuit: true };
    return next(specifier, context);
  },
});
const { login, register, restoreSession, logout } = await import("../src/lib/auth.ts");
const admin = await import("../src/lib/admin.ts");
hooks.deregister();
const originalFetch = globalThis.fetch;
const originalBase = process.env.NEXUS_API_URL;
const user = { id: "550e8400-e29b-41d4-a716-446655440000", email: "reader@example.com", role: "reader" };
const cookieName = "nexus-manga:refresh";
function json(data, token) {
  return new Response(JSON.stringify({ success: true, data }), {
    headers: token ? { "Set-Cookie": `refreshToken=${token}; Path=/api/v1/auth; HttpOnly; Expires=Wed, 01 Jan 2031 00:00:00 GMT` } : {},
  });
}
beforeEach(() => {
  globalThis[key] = cookieStore;
  values.clear();
  options.clear();
  process.env.NEXUS_API_URL = "http://api.example.test";
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalBase === undefined) delete process.env.NEXUS_API_URL;
  else process.env.NEXUS_API_URL = originalBase;
});

test("login uses the backend envelope and keeps refresh credentials in HttpOnly cookies", async () => {
  globalThis.fetch = async (url, config) => {
    assert.equal(url, "http://api.example.test/api/v1/auth/login");
    assert.deepEqual(JSON.parse(config.body), { email: user.email, password: "password123" });
    return json({ user, accessToken: "private-access-token" }, "private-refresh-token");
  };
  const result = await login(" Reader@example.com ", "password123");
  assert.deepEqual(result, { user });
  assert.equal(values.get(cookieName), "private-refresh-token");
  assert.equal(options.get(cookieName).httpOnly, true);
  assert.equal(options.get(cookieName).sameSite, "lax");
  assert.equal(options.get(cookieName).path, "/");
  assert.equal(values.get("nexus-manga:access"), "private-access-token");
  assert.equal(options.get("nexus-manga:access").httpOnly, true);
  assert.ok(!JSON.stringify(result).includes("token"));
});

test("invalid credentials show an actionable error without creating a session", async () => {
  globalThis.fetch = async () => new Response(null, { status: 401 });
  const result = await login(user.email, "wrong");
  assert.equal(result.user, null);
  assert.match(result.error, /Email hoặc mật khẩu/);
  assert.equal(values.size, 0);
});

test("login throttling asks users to wait and never creates cookies", async () => {
  globalThis.fetch = async () => new Response(null, { status: 429 });
  const result = await login(user.email, "password123");
  assert.equal(result.user, null);
  assert.match(result.error, /quá nhiều lần/);
  assert.equal(values.size, 0);
});

test("registration creates an account through users without creating a session", async () => {
  globalThis.fetch = async (url, config) => {
    assert.equal(url, "http://api.example.test/api/v1/users");
    assert.equal(config.method, "POST");
    assert.deepEqual(JSON.parse(config.body), { email: user.email, password: " password123 " });
    return json(user);
  };
  assert.deepEqual(await register(" Reader@example.com ", " password123 "), {});
  assert.equal(values.size, 0);
});

test("registration rejects invalid input before contacting the backend", async () => {
  globalThis.fetch = async () => { assert.fail("Invalid registration must not send a request"); };
  for (const [email, password] of [["bad-email", "password123"], [user.email, "short"], [user.email, "x".repeat(129)], [null, "password123"]]) {
    assert.ok((await register(email, password)).error);
  }
});

test("registration reports duplicate email, throttling, and connection errors", async () => {
  globalThis.fetch = async () => new Response(null, { status: 409 });
  assert.match((await register(user.email, "password123")).error, /Email này đã được sử dụng/);
  globalThis.fetch = async () => new Response(null, { status: 429 });
  assert.match((await register(user.email, "password123")).error, /quá nhiều lần/);
  globalThis.fetch = async () => { throw new Error("offline"); };
  assert.match((await register(user.email, "password123")).error, /kết nối máy chủ/);
  assert.equal(values.size, 0);
});

test("session restore rotates refresh cookies and loads the user with the issued access token", async () => {
  process.env.NEXUS_API_URL = "http://api.example.test/api/v1/";
  values.set(cookieName, "old-token");
  const accessToken = `header.${Buffer.from(JSON.stringify({ sub: user.id })).toString("base64url")}.signature`;
  globalThis.fetch = async (url, config) => {
    if (url.endsWith("/auth/refresh")) {
      assert.equal(config.headers.Cookie, "refreshToken=old-token");
      return json({ accessToken }, "rotated-token");
    }
    assert.equal(url, `http://api.example.test/api/v1/users/${user.id}`);
    assert.equal(config.headers.Authorization, `Bearer ${accessToken}`);
    return json(user);
  };
  assert.deepEqual(await restoreSession(), { user });
  assert.equal(values.get(cookieName), "rotated-token");
});

test("expired sessions clear the cookie while connection failures allow a retry", async () => {
  values.set(cookieName, "expired-token");
  globalThis.fetch = async () => { throw new Error("offline"); };
  assert.ok((await restoreSession()).error);
  assert.equal(values.get(cookieName), "expired-token");
  globalThis.fetch = async () => new Response(null, { status: 401 });
  assert.deepEqual(await restoreSession(), { user: null, status: 401 });
  assert.equal(values.has(cookieName), false);
});

test("logout clears browser credentials even when backend revocation fails", async () => {
  values.set(cookieName, "session-token");
  values.set("nexus-manga:access", "access-token");
  globalThis.fetch = async (url, config) => {
    assert.equal(url, "http://api.example.test/api/v1/auth/revoke-refresh-token");
    assert.equal(config.headers.Cookie, "refreshToken=session-token");
    return new Response(null, { status: 503 });
  };
  assert.ok((await logout()).error);
  assert.equal(values.has(cookieName), false);
  assert.equal(values.has("nexus-manga:access"), false);
  values.set(cookieName, "another-session");
  globalThis.fetch = async () => json(null);
  assert.deepEqual(await logout(), {});
  assert.equal(values.has(cookieName), false);
  assert.equal(values.has("nexus-manga:access"), false);
});

test("production session cookies are Secure and respect backend Max-Age", async () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ data: { user, accessToken: "private-access" } }), {
      headers: { "Set-Cookie": "refreshToken=private-refresh; Max-Age=3600; HttpOnly" },
    });
    assert.deepEqual(await login(user.email, "password123"), { user });
    for (const name of [cookieName, "nexus-manga:access"]) {
      assert.equal(options.get(name).secure, true);
      assert.equal(options.get(name).httpOnly, true);
      assert.equal(options.get(name).domain, undefined);
    }
    assert.equal(options.get(cookieName).maxAge, 3600);
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
});

test("session restoration rejects mismatched backend account IDs", async () => {
  values.set(cookieName, "refresh");
  const accessToken = `header.${Buffer.from(JSON.stringify({ sub: user.id })).toString("base64url")}.signature`;
  globalThis.fetch = async (url) => url.endsWith("/auth/refresh")
    ? json({ accessToken }, "rotated")
    : json({ ...user, id: "different-user", role: "ADMIN" });
  const result = await restoreSession();
  assert.equal(result.user, null);
  assert.ok(result.error);
  assert.equal(values.has("nexus-manga:access"), false);
});

test("missing refresh credentials remove a stale access cookie", async () => {
  values.set("nexus-manga:access", "stale");
  assert.deepEqual(await restoreSession(), { user: null });
  assert.equal(values.has("nexus-manga:access"), false);
});

const mangaId = "550e8400-e29b-41d4-a716-446655440000";
const chapterId = "550e8400-e29b-41d4-a716-446655440001";
const adminUser = { id: mangaId, email: "admin@example.com", role: "ADMIN", status: "ACTIVE" };
const token = `header.${Buffer.from(JSON.stringify({ sub: adminUser.id })).toString("base64url")}.signature`;
function session(role = "ADMIN", handle = () => json(null)) {
  values.set("nexus-manga:refresh", "refresh");
  globalThis.fetch = async (url, config) => {
    if (url.endsWith("/auth/refresh")) return json({ accessToken: token }, "rotated");
    if (url.endsWith(`/users/${adminUser.id}`)) return json({ ...adminUser, role });
    assert.equal(config.headers.Authorization, `Bearer ${token}`);
    return handle(url, config);
  };
}
function mangaForm() {
  const form = new FormData();
  for (const [key, value] of Object.entries({ title: "Truyện mới", slug: "truyen-moi", status: "ongoing", author: "Tác giả", releaseYear: "2026", genreIds: chapterId, isFeatured: "on" })) form.set(key, value);
  return form;
}

test("every admin entry point denies anonymous requests even with a forged access cookie", async () => {
  values.set("nexus-manga:access", token);
  globalThis.fetch = () => assert.fail("Anonymous requests must never reach the backend");
  const calls = [
    () => admin.loadAdminUsers(), () => admin.loadAdminCatalog(), () => admin.saveAdminManga(null, mangaForm()),
    () => admin.saveAdminComicType(mangaId, "manga"),
    () => admin.uploadAdminCover(mangaId, new FormData()), () => admin.saveAdminGenre(null, new FormData()),
    () => admin.loadAdminChapters(mangaId), () => admin.saveAdminChapter(mangaId, null, new FormData()),
    () => admin.loadAdminPages(mangaId, chapterId), () => admin.uploadAdminPages(mangaId, chapterId, new FormData()),
    () => admin.deleteAdminRecord("manga", mangaId), () => admin.loadAdminUser(mangaId),
  ];
  for (const call of calls) assert.match((await call()).error, /đăng nhập/);
});

test("a reader cannot read admin lists or mutate content", async () => {
  session("USER", () => assert.fail("Non-admin must not access content endpoints"));
  assert.match((await admin.loadAdminUsers()).error, /quản trị viên/);
  assert.match((await admin.loadAdminCatalog()).error, /quản trị viên/);
  assert.match((await admin.loadAdminUser(mangaId)).error, /quản trị viên/);
  assert.match((await admin.deleteAdminRecord("manga", mangaId)).error, /quản trị viên/);
  assert.match((await admin.saveAdminComicType(mangaId, "manga")).error, /quản trị viên/);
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
  assert.deepEqual(await admin.loadAdminUser(chapterId), { data: { account, profile, profileUnavailable: false } });
  assert.equal(requests.length, 2);
  assert.ok(requests.every(url => !url.endsWith("/users")));
});

test("missing extended user profiles do not hide available account data", async () => {
  session("ADMIN", (url) => {
    assert.ok(url.endsWith("/profile"));
    return new Response(null, { status: 404 });
  });
  const result = await admin.loadAdminUser(mangaId);
  assert.equal(result.error, undefined);
  assert.equal(result.data.account.email, adminUser.email);
  assert.equal(result.data.profile, null);
  assert.equal(result.data.profileUnavailable, true);
});

test("invalid and unknown user IDs produce errors without inventing user records", async () => {
  session("ADMIN", () => assert.fail("Invalid ID must not reach lookup endpoints"));
  assert.ok((await admin.loadAdminUser("../../users")).error);
  session("ADMIN", () => new Response(null, { status: 404 }));
  const result = await admin.loadAdminUser(chapterId);
  assert.ok(result.error);
  assert.equal(result.data, undefined);
});

test("admin manga create and update send only fields supported by the backend", async () => {
  const calls = [];
  session("ADMIN", (url, config) => { calls.push({ url, config }); return json({ id: mangaId }); });
  assert.equal((await admin.saveAdminManga(null, mangaForm())).data.id, mangaId);
  assert.equal(calls[0].config.method, "POST");
  assert.deepEqual(JSON.parse(calls[0].config.body), { title: "Truyện mới", slug: "truyen-moi", status: "ongoing", author: "Tác giả", artist: "", description: "", isFeatured: true, genreIds: [chapterId], releaseYear: 2026 });
  await admin.saveAdminManga(mangaId, mangaForm());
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
  const created = await admin.saveAdminManga(null, form);
  assert.equal(created.data.description, "Cuộc phiêu lưu trên biển.\n\nMột hành trình mới.");
  form.set("description", "Mô tả mới.");
  assert.equal((await admin.saveAdminManga(mangaId, form)).data.description, "Mô tả mới.");
  form.set("description", "");
  assert.equal((await admin.saveAdminManga(mangaId, form)).data.description, "");
  assert.deepEqual(calls, [
    { method: "POST", description: "Cuộc phiêu lưu trên biển.\n\nMột hành trình mới." },
    { method: "PATCH", description: "Mô tả mới." },
    { method: "PATCH", description: "" },
  ]);
});

test("creating manga with a local cover sends JSON then uploads only the selected file", async () => {
  const calls = [];
  session("ADMIN", (url, config) => {
    calls.push(url);
    if (url.endsWith("/cover")) {
      assert.equal(config.method, "POST");
      assert.ok(config.body instanceof FormData);
      assert.deepEqual([...config.body.keys()], ["coverImage"]);
      assert.equal(config.body.get("coverImage").name, "cover.png");
      assert.equal(config.headers["Content-Type"], undefined);
      return json({ id: mangaId, coverImage: "https://images.test/cover.png" });
    }
    assert.equal(config.method, "POST");
    assert.equal(JSON.parse(config.body).coverFile, undefined);
    assert.equal(JSON.parse(config.body).coverImage, undefined);
    return json({ id: mangaId, coverImage: null });
  });
  const form = mangaForm();
  form.set("coverFile", new File([new Uint8Array([137, 80, 78, 71])], "cover.png", { type: "image/png" }));
  const result = await admin.saveAdminManga(null, form);
  assert.equal(result.data.coverImage, "https://images.test/cover.png");
  assert.equal(result.warning, undefined);
  assert.equal(calls.length, 2);
  assert.ok(calls[1].endsWith(`/mangas/${mangaId}/cover`));
});

test("invalid local covers are rejected before creating manga", async () => {
  session("ADMIN", () => assert.fail("Invalid cover must not create manga"));
  for (const file of [
    new File(["text"], "cover.txt", { type: "text/plain" }),
    new File([new Uint8Array(5 * 1024 * 1024 + 1)], "large.png", { type: "image/png" }),
  ]) {
    const form = mangaForm(); form.set("coverFile", file);
    assert.ok((await admin.saveAdminManga(null, form)).error);
  }
  const form = mangaForm();
  form.set("coverFile", new File(["png"], "cover.png", { type: "image/png" }));
  form.set("coverImage", "https://images.test/cover.png");
  assert.ok((await admin.saveAdminManga(null, form)).error);
});

test("a failed cover upload returns the created manga so the form can retry without duplicating it", async () => {
  let creations = 0;
  session("ADMIN", (url) => {
    if (url.endsWith("/cover")) return new Response(null, { status: 503 });
    creations++;
    return json({ id: mangaId, coverImage: null });
  });
  const form = mangaForm();
  form.set("coverFile", new File(["png"], "cover.png", { type: "image/png" }));
  const result = await admin.saveAdminManga(null, form);
  assert.equal(result.data.id, mangaId);
  assert.equal(result.error, undefined);
  assert.match(result.warning, /Truyện đã được tạo/);
  assert.equal(creations, 1);
});

test("admin catalog loads every backend page and genre records", async () => {
  session("ADMIN", (url) => {
    if (url.endsWith("/genres")) return json([{ id: chapterId, name: "Hành động" }]);
    return new Response(JSON.stringify({ data: [{ id: new URL(url).searchParams.get("page") }], meta: { totalPages: 2 } }));
  });
  const result = await admin.loadAdminCatalog();
  assert.deepEqual(result.data.mangas.map(item => item.id), ["1", "2"]);
  assert.equal(result.data.genres[0].name, "Hành động");
});

test("chapter management loads drafts as well as published chapters", async () => {
  session("ADMIN", (url) => {
    assert.ok(!url.includes("status="));
    return new Response(JSON.stringify({ data: [{ id: chapterId, number: "1.50", status: "draft" }], meta: { totalPages: 1 } }));
  });
  assert.equal((await admin.loadAdminChapters(mangaId)).data[0].status, "draft");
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
  assert.equal((await admin.saveAdminChapter(mangaId, null, form)).data.id, chapterId);
});

test("invalid IDs, chapter numbers and missing images never reach mutation endpoints", async () => {
  session("ADMIN", () => assert.fail("Invalid data must not reach a mutation"));
  assert.ok((await admin.deleteAdminRecord("manga", "../../users")).error);
  assert.ok((await admin.saveAdminManga("invalid-id", mangaForm())).error);
  const form = new FormData(); form.set("number", "1.555");
  assert.ok((await admin.saveAdminChapter(mangaId, null, form)).error);
  form.set("number", "1");
  assert.match((await admin.saveAdminChapter(mangaId, null, form)).error, /ảnh/);
});

test("delete accepts empty 204 responses and surfaces backend permission and conflict errors", async () => {
  session("ADMIN", (url, config) => { assert.equal(config.method, "DELETE"); return new Response(null, { status: 204 }); });
  assert.deepEqual(await admin.deleteAdminRecord("chapter", chapterId, mangaId), { data: null });
  session("ADMIN", () => new Response(null, { status: 403 }));
  assert.match((await admin.deleteAdminRecord("manga", mangaId)).error, /quyền quản trị/);
  session("ADMIN", () => new Response(null, { status: 409 }));
  assert.match((await admin.saveAdminManga(null, mangaForm())).error, /trùng/);
});

test("a banned admin is denied and both session cookies are cleared", async () => {
  values.set(cookieName, "refresh"); values.set("nexus-manga:access", token);
  globalThis.fetch = async (url) => {
    if (url.endsWith("/auth/refresh")) return json({ accessToken: token }, "rotated");
    if (url.endsWith(`/users/${adminUser.id}`)) return json({ ...adminUser, status: "BANNED" });
    assert.fail("Banned admin must not reach a content endpoint");
  };
  assert.match((await admin.loadAdminCatalog()).error, /không thể truy cập/);
  assert.equal(values.has(cookieName), false);
  assert.equal(values.has("nexus-manga:access"), false);
});

test("cover URL updates use the manga PATCH contract and reject unsafe protocols", async () => {
  session("ADMIN", (url, config) => {
    assert.ok(url.endsWith(`/mangas/${mangaId}`));
    assert.equal(config.method, "PATCH");
    assert.deepEqual(JSON.parse(config.body), { coverImage: "https://images.example.com/new-cover.jpg" });
    return json({ id: mangaId, coverImage: "https://images.example.com/new-cover.jpg" });
  });
  const form = new FormData(); form.set("coverUrl", "https://images.example.com/new-cover.jpg");
  assert.equal((await admin.uploadAdminCover(mangaId, form)).data.coverImage, "https://images.example.com/new-cover.jpg");
  session("ADMIN", () => assert.fail("Invalid cover URLs must never reach a mutation endpoint"));
  for (const url of ["javascript:alert(1)", "file:///tmp/cover.jpg", "not-a-url"]) {
    form.set("coverUrl", url);
    assert.ok((await admin.uploadAdminCover(mangaId, form)).error);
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
  assert.equal((await admin.saveAdminChapter(mangaId, null, form)).data.id, chapterId);
});

test("folder CBZ import rejects mixed sources, invalid extensions and empty archives", async () => {
  session("ADMIN", () => assert.fail("Invalid archive must not reach a mutation"));
  const form = new FormData(); form.set("number", "2");
  form.set("archive", new File(["data"], "chapter.zip"));
  assert.ok((await admin.saveAdminChapter(mangaId, null, form)).error);
  form.set("archive", new File([], "chapter.cbz"));
  assert.ok((await admin.saveAdminChapter(mangaId, null, form)).error);
  form.set("archive", new File(["data"], "chapter.cbz"));
  form.set("images", new File(["data"], "1.png", { type: "image/png" }));
  assert.ok((await admin.saveAdminChapter(mangaId, null, form)).error);
});


test("upload failures retain backend error details and request IDs for the result screen", async () => {
  session("ADMIN", () => new Response(JSON.stringify({ message: "Image page-03.png is invalid", error: { code: "INVALID_IMAGE", message: "Image page-03.png is invalid" }, requestId: "request-image-03" }), { status: 400, headers: { "Content-Type": "application/json" } }));
  const form = new FormData(); form.set("number", "1"); form.set("images", new File(["bad-image"], "page-03.png", { type: "image/png" }));
  const result = await admin.saveAdminChapter(mangaId, null, form);
  assert.match(result.error, /page-03.png/);
  assert.equal(result.status, 400);
  assert.equal(result.code, "INVALID_IMAGE");
  assert.equal(result.requestId, "request-image-03");
  assert.equal(result.uncertain, false);
});

test("server and network upload errors are uncertain and never expose internal server messages", async () => {
  const form = new FormData(); form.set("number", "1"); form.set("images", new File(["image"], "1.png", { type: "image/png" }));
  session("ADMIN", () => new Response(JSON.stringify({ message: "Sensitive internal stack", error: { code: "INTERNAL_ERROR", message: "Sensitive internal stack" }, requestId: "request-server" }), { status: 500 }));
  const failed = await admin.saveAdminChapter(mangaId, null, form);
  assert.equal(failed.uncertain, true);
  assert.equal(failed.requestId, "request-server");
  assert.ok(!failed.error.includes("Sensitive"));
  session("ADMIN", () => { throw new TypeError("fetch failed"); });
  assert.equal((await admin.saveAdminChapter(mangaId, null, form)).uncertain, true);
});


test("admin creates and edits comic classification while omitted fields stay omitted", async () => {
  const calls = [];
  session("ADMIN", (url, config) => {
    calls.push({ method: config.method, payload: JSON.parse(config.body) });
    return json({ id: mangaId, comicType: JSON.parse(config.body).comicType ?? "unknown" });
  });
  const form = mangaForm(); form.set("comicType", "manhwa");
  assert.equal((await admin.saveAdminManga(null, form)).data.comicType, "manhwa");
  form.set("comicType", "other");
  assert.equal((await admin.saveAdminManga(mangaId, form)).data.comicType, "other");
  form.delete("comicType");
  await admin.saveAdminManga(mangaId, form);
  assert.deepEqual(calls.map((call) => call.method), ["POST", "PATCH", "PATCH"]);
  assert.equal(calls[0].payload.comicType, "manhwa");
  assert.equal(calls[1].payload.comicType, "other");
  assert.equal(Object.hasOwn(calls[2].payload, "comicType"), false);
});

test("admin rejects invalid comic classifications before sending a write", async () => {
  session("ADMIN", () => assert.fail("Invalid comic type must not reach the backend"));
  for (const value of ["webtoon", "MANHWA", "", "constructor"]) {
    const form = mangaForm(); form.set("comicType", value);
    assert.ok((await admin.saveAdminManga(null, form)).error);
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
  assert.deepEqual((await admin.saveAdminComicType(mangaId, "manhua")).data, { ...stored, comicType: "manhua" });
});

test("quick classification rejects invalid IDs and types and reports failed saves", async () => {
  session("ADMIN", () => assert.fail("Invalid classification must not reach a write"));
  assert.ok((await admin.saveAdminComicType("bad-id", "manga")).error);
  for (const value of ["mangua", "webtoon", "", "constructor"]) assert.ok((await admin.saveAdminComicType(mangaId, value)).error);
  session("ADMIN", () => new Response(null, { status: 503 }));
  assert.match((await admin.saveAdminComicType(mangaId, "manhwa")).error, /503/);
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
  assert.deepEqual(await admin.loadAdminUsers(2, " new+reader@example.com "), { data: { users: accounts, meta } });
});

test("admin account directory rejects invalid filters and surfaces backend errors", async () => {
  session("ADMIN", () => assert.fail("Invalid filters must not reach the directory endpoint"));
  for (const [page, search] of [[0, ""], [1.5, ""], [1000001, ""], [1, "x".repeat(256)], [1, null]]) {
    assert.ok((await admin.loadAdminUsers(page, search)).error);
  }
  session("ADMIN", () => new Response(null, { status: 403 }));
  assert.match((await admin.loadAdminUsers()).error, /quyền quản trị/);
});


test("valid access credentials are verified by the backend without rotating refresh tokens", async () => {
  values.set(cookieName, "refresh"); values.set("nexus-manga:access", token);
  let lookups = 0;
  globalThis.fetch = async (url, config) => {
    assert.ok(url.endsWith(`/users/${adminUser.id}`));
    assert.equal(config.headers.Authorization, `Bearer ${token}`);
    lookups++;
    return json(adminUser);
  };
  assert.deepEqual(await restoreSession(), { user: { id: adminUser.id, email: adminUser.email, role: "ADMIN" } });
  await restoreSession();
  assert.equal(lookups, 2);
  assert.equal(values.get(cookieName), "refresh");
});

test("expired access credentials refresh once and verify the new token", async () => {
  values.set(cookieName, "refresh"); values.set("nexus-manga:access", token);
  const fresh = `header.${Buffer.from(JSON.stringify({ sub: adminUser.id, exp: 9999999999 })).toString("base64url")}.signature`;
  const calls = [];
  globalThis.fetch = async (url, config) => {
    calls.push(url);
    if (url.endsWith("/auth/refresh")) return json({ accessToken: fresh }, "rotated");
    return config.headers.Authorization === `Bearer ${fresh}` ? json(adminUser) : new Response(null, { status: 401 });
  };
  assert.equal((await restoreSession()).user.id, adminUser.id);
  assert.equal(calls.length, 3);
  assert.equal(values.get("nexus-manga:access"), fresh);
});

test("backend outages do not consume refresh credentials or erase the session", async () => {
  values.set(cookieName, "refresh"); values.set("nexus-manga:access", token);
  globalThis.fetch = async (url) => {
    assert.ok(!url.endsWith("/auth/refresh"));
    return new Response(null, { status: 503 });
  };
  const result = await restoreSession();
  assert.equal(result.status, 503);
  assert.ok(result.error);
  assert.equal(values.get(cookieName), "refresh");
});

test("an upload rejected with 401 refreshes and retries once with the same multipart body", async () => {
  const fresh = `header.${Buffer.from(JSON.stringify({ sub: adminUser.id, exp: 9999999999 })).toString("base64url")}.signature`;
  values.set(cookieName, "refresh"); values.set("nexus-manga:access", token);
  let refreshes = 0, uploads = 0, firstBody;
  globalThis.fetch = async (url, config) => {
    if (url.endsWith("/auth/refresh")) { refreshes++; return json({ accessToken: fresh }, "rotated"); }
    if (url.endsWith(`/users/${adminUser.id}`)) return json(adminUser);
    uploads++;
    if (uploads === 1) { firstBody = config.body; return new Response(null, { status: 401 }); }
    assert.equal(config.headers.Authorization, `Bearer ${fresh}`);
    assert.equal(config.body, firstBody);
    return json({ id: chapterId });
  };
  const form = new FormData(); form.set("number", "1"); form.set("images", new File(["image"], "1.png", { type: "image/png" }));
  assert.equal((await admin.saveAdminChapter(mangaId, null, form)).data.id, chapterId);
  assert.equal(refreshes, 1); assert.equal(uploads, 2);
});

test("persistent 401 stops after one retry and reports status to the upload queue", async () => {
  let uploads = 0;
  session("ADMIN", () => { uploads++; return new Response(null, { status: 401 }); });
  assert.equal((await admin.deleteAdminRecord("manga", mangaId)).status, 401);
  assert.equal(uploads, 2);
});

test("session rejection reaches the queue as HTTP 401 before any upload", async () => {
  values.set(cookieName, "expired");
  globalThis.fetch = async (url) => {
    assert.ok(url.endsWith("/auth/refresh"));
    return new Response(null, { status: 401 });
  };
  const result = await admin.saveAdminChapter(mangaId, null, new FormData());
  assert.equal(result.status, 401); assert.equal(result.uncertain, false);
});

test("diagnostic logs contain request context without credentials or server payloads", async () => {
  const originalError = console.error;
  const logs = [];
  console.error = (...args) => logs.push(args);
  try {
    session("ADMIN", () => new Response(JSON.stringify({ error: { code: "INTERNAL_ERROR", message: "secret-stack" }, requestId: "request-test" }), { status: 500 }));
    await admin.deleteAdminRecord("manga", mangaId);
    const output = JSON.stringify(logs);
    assert.match(output, /request-test/); assert.match(output, /500/); assert.match(output, /DELETE/);
    for (const secret of [token, "secret-stack", "Bearer", "refreshToken"]) assert.ok(!output.includes(secret));
  } finally { console.error = originalError; }
});


test("parallel protected reads share one refresh after access expiry", async () => {
  values.set(cookieName, "refresh"); values.set("nexus-manga:access", token);
  const fresh = `header.${Buffer.from(JSON.stringify({ sub: adminUser.id, exp: 9999999999 })).toString("base64url")}.signature`;
  let refreshes = 0;
  globalThis.fetch = async (url, config) => {
    if (url.endsWith("/auth/refresh")) { refreshes++; return json({ accessToken: fresh }, "rotated"); }
    if (url.endsWith(`/users/${adminUser.id}`)) return json(adminUser);
    if (config.headers.Authorization !== `Bearer ${fresh}`) return new Response(null, { status: 401 });
    return json(url.endsWith("/profile") ? { userId: chapterId } : { id: chapterId });
  };
  const result = await admin.loadAdminUser(chapterId);
  assert.equal(result.data.account.id, chapterId);
  assert.equal(result.data.profileUnavailable, false);
  assert.equal(refreshes, 1);
});
