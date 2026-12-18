import assert from "node:assert/strict";
import { test } from "node:test";
import { reconcileUploads, runUploadQueue, uploadCounts } from "../src/lib/upload-queue.ts";

const chapter = (number) => ({ id: `chapter-${number}`, number: `${number}.00`, title: null, status: "published" });
const items = [1, 2, 3].map(number => ({ number: String(number) }));
const defaults = { entries: {}, shouldStop: () => false, update: () => {}, loadExisting: async () => ({ data: [] }) };

test("chapter queue keeps individual failures visible and continues the remaining chapters", async () => {
  const sent = [], updates = [];
  const result = await runUploadQueue({ ...defaults, chapters: items, update: entries => updates.push(entries), upload: async item => {
    sent.push(item.number);
    return item.number === "2" ? { error: "Invalid page image", status: 400, code: "INVALID_IMAGE", requestId: "request-2" } : { data: chapter(Number(item.number)) };
  } });
  assert.deepEqual(sent, ["1", "2", "3"]);
  assert.equal(result.entries["1"].state, "success");
  assert.equal(result.entries["2"].state, "failed");
  assert.equal(result.entries["2"].requestId, "request-2");
  assert.equal(result.entries["2"].message, "Invalid page image");
  assert.equal(result.entries["3"].state, "success");
  assert.equal(updates[0]["1"].state, "uploading");
  assert.deepEqual(uploadCounts(result.entries, ["1", "2", "3"]), { ready: 0, uploading: 0, success: 2, exists: 0, failed: 1, uncertain: 0 });
});

test("retry uploads only failed or waiting chapters and never resends confirmed successes", async () => {
  const sent = [];
  const result = await runUploadQueue({ ...defaults, chapters: items, entries: { "1": { state: "success", chapterId: "chapter-1" }, "2": { state: "failed", message: "Invalid image" } }, loadExisting: async () => ({ data: [chapter(3)] }), upload: async item => { sent.push(item.number); return { data: chapter(Number(item.number)) }; } });
  assert.deepEqual(sent, ["2"]);
  assert.equal(result.entries["1"].state, "success");
  assert.equal(result.entries["2"].state, "success");
  assert.equal(result.entries["3"].state, "exists");
});

test("a timeout after a successful server write is reconciled without another POST", async () => {
  let loads = 0, writes = 0;
  const result = await runUploadQueue({ ...defaults, chapters: [items[0]], loadExisting: async () => ({ data: ++loads === 1 ? [] : [chapter(1)] }), upload: async () => { writes++; return { error: "Timeout", uncertain: true }; } });
  assert.equal(writes, 1);
  assert.equal(result.entries["1"].state, "exists");
  assert.equal(result.entries["1"].chapterId, "chapter-1");
});

test("an uncertain upload stops the queue and is not automatically retried", async () => {
  const sent = [];
  const result = await runUploadQueue({ ...defaults, chapters: items, upload: async item => { sent.push(item.number); throw Error("Connection lost"); } });
  assert.deepEqual(sent, ["1"]);
  assert.equal(result.entries["1"].state, "uncertain");
  assert.equal(uploadCounts(result.entries, ["1", "2", "3"]).ready, 2);
  const retry = await runUploadQueue({ ...defaults, entries: result.entries, chapters: [items[0]], upload: async () => assert.fail("Uncertain POST must be checked before retry") });
  assert.equal(retry.entries["1"].state, "uncertain");
});

test("verification preserves uncertainty while offline and keeps absent uncertain uploads blocked until their outcome is known", async () => {
  const entries = { "1": { state: "uncertain", message: "Timeout", requestId: "request-1" } };
  const offline = await reconcileUploads(entries, async () => ({ error: "Offline" }));
  assert.equal(offline.entries["1"].state, "uncertain");
  assert.equal(offline.error, "Offline");
  const absent = await reconcileUploads(entries, async () => ({ data: [] }));
  assert.equal(absent.entries["1"].state, "uncertain");
  assert.equal(absent.entries["1"].requestId, "request-1");
  const saved = await reconcileUploads(entries, async () => ({ data: [chapter(1)] }));
  assert.equal(saved.entries["1"].state, "exists");
});

test("stop waits for the current chapter and leaves remaining chapters ready to resume", async () => {
  let stopped = false;
  const result = await runUploadQueue({ ...defaults, chapters: items, shouldStop: () => stopped, upload: async () => { stopped = true; return { data: chapter(1) }; } });
  assert.equal(result.stopped, true);
  assert.equal(result.entries["1"].state, "success");
  assert.equal(uploadCounts(result.entries, ["1", "2", "3"]).ready, 2);
});

test("failed preflight and expired sessions do not send the rest of the queue", async () => {
  const preflight = await runUploadQueue({ ...defaults, chapters: items, loadExisting: async () => ({ error: "Cannot load chapters" }), upload: async () => assert.fail("Failed preflight must not upload") });
  assert.equal(preflight.error, "Cannot load chapters");
  let calls = 0;
  const expired = await runUploadQueue({ ...defaults, chapters: items, upload: async () => { calls++; return { error: "Session expired", status: 401 }; } });
  assert.equal(calls, 1);
  assert.equal(expired.entries["1"].state, "failed");
});
