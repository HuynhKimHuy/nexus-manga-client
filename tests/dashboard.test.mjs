import assert from "node:assert/strict";
import { test } from "node:test";
import { dashboardStats } from "../src/lib/dashboard.ts";

test("dashboard aggregates the full catalog and excludes unrated manga from the average", () => {
  const result = dashboardStats([
    { id: "a", status: "ongoing", views: 20, rating: 4, genres: ["Action", "Comedy"] },
    { id: "b", status: "completed", views: 10, rating: 0, genres: ["Action"] },
    { id: "c", status: "hiatus", views: 0, rating: 2, genres: [] },
    { id: "d", status: "cancelled", views: NaN, rating: NaN, genres: [] },
  ]);
  assert.equal(result.total, 4);
  assert.equal(result.views, 30);
  assert.equal(result.rating, 3);
  assert.equal(result.rated, 2);
  assert.equal(result.genres, 2);
  assert.deepEqual(result.statuses, { ongoing: 1, completed: 1, hiatus: 1, cancelled: 1 });
  assert.deepEqual(result.top.map((manga) => manga.id), ["a", "b"]);
});

test("empty dashboard has no fabricated ratings or rankings", () => {
  const result = dashboardStats([]);
  assert.equal(result.total, 0);
  assert.equal(result.views, 0);
  assert.equal(result.rating, null);
  assert.deepEqual(result.top, []);
});
