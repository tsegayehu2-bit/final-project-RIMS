import assert from "node:assert/strict";
import test from "node:test";
import app from "../app.js";

test("Neon database health and unauthenticated route guards", async (t) => {
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const health = await fetch(`${baseUrl}/api/health`);
  assert.ok([200, 503].includes(health.status));
  const healthBody = await health.json();
  assert.equal(healthBody.databaseProvider, "neon-postgresql");
  assert.equal(healthBody.databaseAvailable, health.status === 200);
  assert.equal(healthBody.connectionStatus, health.status === 200 ? "connected" : "disconnected");

  const databaseHealth = await fetch(`${baseUrl}/api/db/health`);
  assert.equal(databaseHealth.status, health.status);
  assert.equal((await databaseHealth.json()).databaseProvider, "neon-postgresql");

  const session = await fetch(`${baseUrl}/api/auth/me`);
  assert.equal(session.status, 401);

  const rejectedOrigin = await fetch(`${baseUrl}/api/auth/logout`, {
    method: "POST",
    headers: { Origin: "https://untrusted.invalid" }
  });
  assert.equal(rejectedOrigin.status, 403);

  const viteDevOrigin = await fetch(`${baseUrl}/api/auth/logout`, {
    method: "POST",
    headers: { Origin: "http://localhost:5174" }
  });
  assert.equal(viteDevOrigin.status, 200);
  assert.equal(viteDevOrigin.headers.get("access-control-allow-origin"), "http://localhost:5174");
});

test("public research discovery validates filters and returns only catalog fields", async (t) => {
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const invalidCategory = await fetch(`${baseUrl}/api/public/research?category=all_records`);
  assert.equal(invalidCategory.status, 400);

  const invalidRecommendation = await fetch(`${baseUrl}/api/public/recommendations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ researchInterest: "", keywords: "", communityProblem: "" })
  });
  assert.equal(invalidRecommendation.status, 400);

  const health = await fetch(`${baseUrl}/api/health`);
  if (health.status !== 200) return;

  const catalogResponse = await fetch(`${baseUrl}/api/public/research?limit=5`);
  assert.equal(catalogResponse.status, 200);
  const catalog = await catalogResponse.json();
  assert.ok(Array.isArray(catalog.items));
  assert.ok(catalog.items.length <= 5);
  for (const item of catalog.items) {
    assert.ok(["proposal", "ongoing_project", "completed_research", "publication"].includes(item.category));
    assert.equal("searchText" in item, false);
    assert.equal("owner" in item, false);
    assert.equal("email" in item, false);
  }

  const recommendationsResponse = await fetch(`${baseUrl}/api/public/recommendations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      researchInterest: "Artificial intelligence in agriculture",
      keywords: "AI, crop disease",
      communityProblem: "Crop diseases can reduce harvests for local farmers."
    })
  });
  assert.equal(recommendationsResponse.status, 200);
  const recommendations = await recommendationsResponse.json();
  assert.equal(recommendations.engine, "MAU-RIMS database matching");
  assert.ok(Array.isArray(recommendations.relatedResearch));
  assert.ok(Array.isArray(recommendations.thematicAreas));
  assert.ok(Array.isArray(recommendations.supervisors));
  assert.equal("email" in (recommendations.supervisors[0] || {}), false);
});
