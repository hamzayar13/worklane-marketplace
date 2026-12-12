// NO DATABASE NEEDED: auth guards and validation that run before any MongoDB query.
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET ||= "test-secret";

const { default: request } = await import("supertest");
const { default: app } = await import("../src/app.js");
const { default: ApiError } = await import("../src/utils/ApiError.js");
const { uploadErrorCleanup, deleteUploadedFile } = await import("../src/middleware/upload.js");

const OID = "64b64b64b64b64b64b64b64b";

test("every new protected route rejects anonymous callers with 401", async () => {
  const routes = [
    ["post", "/proposals"], ["get", "/proposals/mine"], [`get`, `/proposals/${OID}`],
    ["put", `/proposals/${OID}`], ["patch", `/proposals/${OID}/withdraw`],
    ["post", `/proposals/${OID}/accept`], ["post", `/proposals/${OID}/reject`],
    ["get", `/projects/${OID}/proposals`],
    ["get", "/contracts"], ["get", `/contracts/${OID}`], ["get", `/contracts/${OID}/submissions`],
    ["post", `/contracts/${OID}/submissions`], ["post", `/contracts/${OID}/approve`],
    ["post", `/contracts/${OID}/request-revision`], ["post", `/contracts/${OID}/cancel`],
    ["post", "/reviews"], ["get", "/reviews/mine"], ["get", `/reviews/contract/${OID}`],
    ["get", "/transactions"], ["get", `/transactions/${OID}`],
    ["get", "/saved-projects"], ["get", "/saved-projects/ids"],
    ["post", `/saved-projects/${OID}`], ["delete", `/saved-projects/${OID}`],
  ];
  for (const [method, url] of routes) {
    const res = await request(app)[method](`/api/v1${url}`).send({});
    assert.equal(res.status, 401, `${method.toUpperCase()} ${url}`);
    assert.equal(res.body.success, false);
  }
});

test("there is no way to create or edit contracts and transactions directly", async () => {
  for (const [method, url] of [
    ["post", "/contracts"], ["put", `/contracts/${OID}`], ["delete", `/contracts/${OID}`],
    ["post", "/transactions"], ["put", `/transactions/${OID}`], ["delete", `/transactions/${OID}`],
  ]) {
    const res = await request(app)[method](`/api/v1${url}`).send({});
    assert.ok([401, 404].includes(res.status), `${method} ${url} -> ${res.status}`);
  }
});

test("public review listing validates the user id without touching the database", async () => {
  const res = await request(app).get("/api/v1/reviews/user/not-an-id");
  assert.equal(res.status, 422);
  const paging = await request(app).get(`/api/v1/reviews/user/${OID}?limit=500`);
  assert.equal(paging.status, 422);
});

test("uploadErrorCleanup passes the original error on", () => {
  const err = new ApiError(422, "x");
  let received;
  uploadErrorCleanup(err, { file: { filename: "does-not-exist.txt" } }, {}, (e) => { received = e; });
  assert.equal(received, err);
  deleteUploadedFile("/etc/passwd"); // ignored: not under /uploads/
  deleteUploadedFile("");
});
