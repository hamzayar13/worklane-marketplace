// These tests need NO database: they cover validation, security and auth guards,
// which all run before any MongoDB query happens.
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET ||= "test-secret";

const { default: request } = await import("supertest");
const { default: app } = await import("../src/app.js");
const { clean } = await import("../src/middleware/sanitize.js");
const { parsePagination, pageInfo, escapeRegex } = await import("../src/utils/pagination.js");

const validUser = {
  fullName: "Test User", username: "test_user", email: "test@example.com",
  password: "Passw0rdOK", confirmPassword: "Passw0rdOK", role: "client",
};

test("health check responds", async () => {
  const res = await request(app).get("/api/v1/health");
  assert.equal(res.status, 200);
  assert.equal(res.body.status, "ok");
});

test("unknown route returns JSON 404", async () => {
  const res = await request(app).get("/api/v1/nope");
  assert.equal(res.status, 404);
  assert.equal(res.body.success, false);
});

test("register rejects mismatched passwords", async () => {
  const res = await request(app).post("/api/v1/auth/register")
    .send({ ...validUser, confirmPassword: "different1" });
  assert.equal(res.status, 422);
  assert.ok(res.body.errors.some((e) => e.field === "confirmPassword"));
});

test("register rejects weak password and bad email", async () => {
  const res = await request(app).post("/api/v1/auth/register")
    .send({ ...validUser, email: "not-an-email", password: "short", confirmPassword: "short" });
  assert.equal(res.status, 422);
  const fields = res.body.errors.map((e) => e.field);
  assert.ok(fields.includes("email") && fields.includes("password"));
});

test("register cannot create an admin account", async () => {
  const res = await request(app).post("/api/v1/auth/register").send({ ...validUser, role: "admin" });
  assert.equal(res.status, 422);
  assert.ok(res.body.errors.some((e) => e.field === "role"));
});

test("verification route validates the six-digit email code before database access", async () => {
  const res = await request(app).post("/api/v1/auth/verify").send({
    email: "test@example.com", emailCode: "123",
  });
  assert.equal(res.status, 422);
  const fields = res.body.errors.map((e) => e.field);
  assert.ok(fields.includes("emailCode"));
  assert.ok(!fields.includes("smsCode"));
});

test("login blocks NoSQL injection payloads", async () => {
  const res = await request(app).post("/api/v1/auth/login")
    .send({ identifier: { $gt: "" }, password: { $gt: "" } });
  assert.equal(res.status, 422);
});

test("protected routes require login", async () => {
  for (const [method, url] of [
    ["get", "/api/v1/auth/me"], ["post", "/api/v1/projects"], ["get", "/api/v1/projects/mine"],
  ]) {
    const res = await request(app)[method](url).send({});
    assert.equal(res.status, 401, `${method} ${url}`);
  }
});

test("a forged token is rejected", async () => {
  const res = await request(app).get("/api/v1/auth/me").set("Cookie", "token=not.a.real.jwt");
  assert.equal(res.status, 401);
});

test("project id must be a valid ObjectId", async () => {
  const res = await request(app).get("/api/v1/projects/123");
  assert.equal(res.status, 422);
});

test("malformed JSON gives a clean 400", async () => {
  const res = await request(app).post("/api/v1/auth/login")
    .set("Content-Type", "application/json").send("{bad json");
  assert.equal(res.status, 400);
});

test("sanitize strips $ operators, dotted keys and HTML tags", () => {
  const out = clean({ a: { $gt: 1, ok: "<b>hi</b> there" }, "x.y": 1, password: "<pw>" });
  assert.deepEqual(out, { a: { ok: "hi there" }, password: "<pw>" });
});

test("pagination helpers clamp and compute pages", () => {
  const p = parsePagination({ page: "-3", limit: "999" });
  assert.deepEqual([p.page, p.limit, p.skip], [1, 50, 0]);
  assert.equal(pageInfo({ page: 1, limit: 10 }, 25).pages, 3);
  assert.equal(escapeRegex("a.b*c"), "a\\.b\\*c");
});
