// INTEGRATION TESTS: need a real MongoDB.
//   MONGO_TEST_URI=mongodb://127.0.0.1:27017 npm run test:integration
// They use a throwaway database (fp_test_workflow_<pid>) which is dropped at the end.
// Without MONGO_TEST_URI every test here is skipped.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET ||= "test-secret";
const URI = process.env.MONGO_TEST_URI;
const skip = !URI && "MONGO_TEST_URI not set (needs MongoDB)";

let mongoose, request, app, M;
const agents = {};
const ids = {};

const reg = async (key, role) => {
  const a = request.agent(app);
  const body = {
    fullName: `Test ${key}`, username: `u_${key}`, email: `${key}@Example.com`,
    password: "Passw0rdOK", confirmPassword: "Passw0rdOK", role,
  };
  const res = await a.post("/api/v1/auth/register").send(body);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const verified = await a.post("/api/v1/auth/verify").send({
    email: body.email, emailCode: "123456",
  });
  assert.equal(verified.status, 200, JSON.stringify(verified.body));
  agents[key] = a;
  ids[key] = verified.body.data.user._id;
};
const newProject = async (title = "Build a landing page") => {
  const res = await agents.client.post("/api/v1/projects").send({
    title, description: "A detailed description of the work that needs doing.",
    category: ids.category, skills: ["React"], budgetType: "fixed", budgetMin: 100, budgetMax: 500,
    experienceLevel: "entry",
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data._id;
};
const proposal = (key, project, extra = {}) => agents[key].post("/api/v1/proposals").send({
  project, coverLetter: "I have built many similar sites and can deliver this quickly.",
  price: 250, deliveryDays: 7, ...extra,
});
// Runs the whole hire flow and returns { project, proposalId, contractId }.
const hire = async (freelancer = "f1") => {
  const project = await newProject();
  const p = await proposal(freelancer, project);
  assert.equal(p.status, 201, JSON.stringify(p.body));
  const acc = await agents.client.post(`/api/v1/proposals/${p.body.data._id}/accept`);
  assert.equal(acc.status, 200, JSON.stringify(acc.body));
  return { project, proposalId: p.body.data._id, contractId: acc.body.data.contract._id };
};

before(async () => {
  if (skip) return;
  mongoose = (await import("mongoose")).default;
  request = (await import("supertest")).default;
  app = (await import("../../src/app.js")).default;
  await mongoose.connect(URI, { dbName: `fp_test_workflow_${process.pid}` });
  const names = ["User", "Category", "Project", "Proposal", "Contract", "WorkSubmission", "Transaction",
    "Review", "SavedProject", "Notification", "FreelancerProfile", "ClientProfile", "Conversation", "Message"];
  M = {};
  for (const n of names) M[n] = (await import(`../../src/models/${n}.js`)).default;
  for (const m of Object.values(M)) await m.init(); // make sure unique indexes exist before racing
  ids.category = String((await M.Category.create({ name: "Web", slug: "web" }))._id);
  await reg("client", "client"); await reg("client2", "client");
  await reg("f1", "freelancer"); await reg("f2", "freelancer"); await reg("f3", "freelancer");
});

after(async () => {
  if (skip || !mongoose) return;
  // remove files uploaded by the tests so the uploads/ folder stays clean
  const { deleteUploadedFile } = await import("../../src/middleware/upload.js");
  for (const doc of [...await M.WorkSubmission.find().lean(), ...await M.Proposal.find().lean()]) {
    deleteUploadedFile(doc.attachment);
  }
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test("login works with the email exactly as typed (Gmail-style dots are preserved)", { skip }, async () => {
  const a = request.agent(app);
  const email = "first.last+tag@gmail.com";
  const r = await a.post("/api/v1/auth/register").send({
    fullName: "Dot User", username: "dot_user", email, password: "Passw0rdOK",
    confirmPassword: "Passw0rdOK", role: "client",
  });
  assert.equal(r.status, 201);
  const verified = await a.post("/api/v1/auth/verify").send({
    email, emailCode: "123456",
  });
  assert.equal(verified.status, 200);
  const l = await request(app).post("/api/v1/auth/login").send({ identifier: email, password: "Passw0rdOK" });
  assert.equal(l.status, 200);
});

// ---------------- proposals ----------------
test("proposals: submit, duplicate blocked, role + ownership rules, counter", { skip }, async () => {
  const project = await newProject();
  assert.equal((await agents.client.post("/api/v1/proposals").send({ project })).status, 403); // clients cannot apply

  const bad = await proposal("f1", project, { price: 0, coverLetter: "short" });
  assert.equal(bad.status, 422);

  const ok = await proposal("f1", project);
  assert.equal(ok.status, 201);
  assert.equal(ok.body.data.status, "pending");
  assert.equal(ok.body.data.freelancer, ids.f1); // taken from the session, never from the body

  const dup = await proposal("f1", project);
  assert.equal(dup.status, 409);
  assert.equal((await M.Project.findById(project)).proposalsCount, 1); // failed duplicate did not inflate the count

  const missing = await proposal("f1", "64b64b64b64b64b64b64b64b");
  assert.equal(missing.status, 404);
});

test("proposals: edit, withdraw, re-apply after withdrawing", { skip }, async () => {
  const project = await newProject();
  const p = (await proposal("f1", project)).body.data;

  assert.equal((await agents.f2.put(`/api/v1/proposals/${p._id}`).send({ price: 1 })).status, 403);
  const edit = await agents.f1.put(`/api/v1/proposals/${p._id}`).send({ price: 400, deliveryDays: 10 });
  assert.equal(edit.status, 200);
  assert.equal(edit.body.data.price, 400);
  assert.equal((await agents.f1.put(`/api/v1/proposals/${p._id}`).send({ price: -5 })).status, 422);

  assert.equal((await agents.f1.patch(`/api/v1/proposals/${p._id}/withdraw`)).status, 200);
  assert.equal((await M.Project.findById(project)).proposalsCount, 0);
  assert.equal((await agents.f1.patch(`/api/v1/proposals/${p._id}/withdraw`)).status, 409);
  assert.equal((await agents.f1.put(`/api/v1/proposals/${p._id}`).send({ price: 5 })).status, 409);

  const again = await proposal("f1", project); // allowed: the old one is no longer live
  assert.equal(again.status, 201);
  assert.equal((await M.Project.findById(project)).proposalsCount, 1);
});

test("proposals: client sees only their own project's non-withdrawn proposals", { skip }, async () => {
  const project = await newProject();
  const a = (await proposal("f1", project)).body.data;
  const b = (await proposal("f2", project, { price: 100 })).body.data;
  await agents.f2.patch(`/api/v1/proposals/${b._id}/withdraw`);

  const list = await agents.client.get(`/api/v1/projects/${project}/proposals`);
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.data.map((x) => x._id), [a._id]);
  assert.ok(list.body.data[0].freelancerRating);
  assert.equal(list.body.data[0].freelancer.password, undefined);

  assert.equal((await agents.client2.get(`/api/v1/projects/${project}/proposals`)).status, 403);
  assert.equal((await agents.f1.get(`/api/v1/projects/${project}/proposals`)).status, 403);
  assert.equal((await agents.client.get(`/api/v1/projects/${project}/proposals?status=withdrawn`)).status, 422);

  // detail visibility
  assert.equal((await agents.f1.get(`/api/v1/proposals/${a._id}`)).status, 200);
  assert.equal((await agents.client.get(`/api/v1/proposals/${a._id}`)).status, 200);
  assert.equal((await agents.f3.get(`/api/v1/proposals/${a._id}`)).status, 403);
  assert.equal((await agents.client.get(`/api/v1/proposals/${b._id}`)).status, 404); // withdrawn

  const mine = await agents.f1.get("/api/v1/proposals/mine");
  assert.equal(mine.status, 200);
  assert.ok(mine.body.pagination);
});

test("proposals: reject, accept creates contract and rejects the rest", { skip }, async () => {
  const project = await newProject();
  const a = (await proposal("f1", project)).body.data;
  const b = (await proposal("f2", project)).body.data;
  const c = (await proposal("f3", project)).body.data;

  assert.equal((await agents.client2.post(`/api/v1/proposals/${a._id}/accept`)).status, 403);
  assert.equal((await agents.f1.post(`/api/v1/proposals/${a._id}/accept`)).status, 403);

  assert.equal((await agents.client.post(`/api/v1/proposals/${c._id}/reject`)).status, 200);
  assert.equal((await agents.client.post(`/api/v1/proposals/${c._id}/reject`)).status, 409);

  const acc = await agents.client.post(`/api/v1/proposals/${a._id}/accept`);
  assert.equal(acc.status, 200);
  const { contract } = acc.body.data;
  assert.equal(contract.status, "active");
  assert.equal(contract.client, ids.client);
  assert.equal(contract.freelancer, ids.f1);
  assert.equal(contract.price, 250);
  assert.ok(contract.deadline);
  assert.equal(acc.body.data.rejectedCount, 1);

  assert.equal((await M.Project.findById(project)).status, "in_progress");
  assert.equal((await M.Proposal.findById(b._id)).status, "rejected");
  assert.equal((await M.Proposal.findById(a._id)).status, "accepted");
  assert.equal((await agents.client.post(`/api/v1/proposals/${b._id}/accept`)).status, 409);
  assert.equal((await agents.f1.patch(`/api/v1/proposals/${a._id}/withdraw`)).status, 409); // has a contract
  assert.equal((await proposal("f3", project)).status, 409); // project no longer open
  assert.ok(await M.Notification.findOne({ user: ids.f1, type: "proposal_accepted" }));
  assert.ok(await M.Notification.findOne({ user: ids.f2, type: "proposal_rejected" }));
});

test("RACE: accepting two proposals at once creates exactly one contract", { skip }, async () => {
  const project = await newProject();
  const a = (await proposal("f1", project)).body.data;
  const b = (await proposal("f2", project)).body.data;
  const results = await Promise.all([
    agents.client.post(`/api/v1/proposals/${a._id}/accept`),
    agents.client.post(`/api/v1/proposals/${b._id}/accept`),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  assert.equal(await M.Contract.countDocuments({ project }), 1);
  assert.equal((await M.Project.findById(project)).status, "in_progress");
});

test("RACE: ten simultaneous identical proposals leave exactly one", { skip }, async () => {
  const project = await newProject();
  const rs = await Promise.all(Array.from({ length: 10 }, () => proposal("f3", project)));
  assert.equal(rs.filter((r) => r.status === 201).length, 1);
  assert.equal(await M.Proposal.countDocuments({ project }), 1);
  assert.equal((await M.Project.findById(project)).proposalsCount, 1);
});

// ---------------- contracts, submissions, transactions, reviews ----------------
test("contract visibility and no manual contract creation", { skip }, async () => {
  const { contractId } = await hire("f1");
  assert.equal((await agents.client.get(`/api/v1/contracts/${contractId}`)).status, 200);
  assert.equal((await agents.f1.get(`/api/v1/contracts/${contractId}`)).status, 200);
  assert.equal((await agents.f2.get(`/api/v1/contracts/${contractId}`)).status, 403);
  assert.equal((await agents.client2.get(`/api/v1/contracts/${contractId}`)).status, 403);
  assert.equal((await agents.client.post("/api/v1/contracts").send({})).status, 404);

  const mineC = await agents.client.get("/api/v1/contracts");
  const mineF = await agents.f1.get("/api/v1/contracts?status=active");
  assert.ok(mineC.body.data.some((c) => c._id === contractId));
  assert.ok(mineF.body.data.some((c) => c._id === contractId));
  assert.equal((await agents.f2.get("/api/v1/contracts")).body.data.some((c) => c._id === contractId), false);

  const detail = (await agents.f1.get(`/api/v1/contracts/${contractId}`)).body.data;
  assert.equal(detail.viewer.canSubmitWork, true);
  assert.equal(detail.viewer.canApprove, false);
});

test("messaging: inbox backfills hired contracts and both parties can exchange messages", { skip }, async () => {
  const { contractId } = await hire("f1");
  const pairKey = [ids.client, ids.f1].sort().join("_");

  // Simulate a contract created before conversations were added to the application.
  await M.Conversation.deleteOne({ pairKey });

  const inbox = await agents.client.get("/api/v1/conversations");
  assert.equal(inbox.status, 200, JSON.stringify(inbox.body));
  const conversation = inbox.body.data.find((item) => item.pairKey === pairKey);
  assert.ok(conversation, "opening the inbox should backfill a conversation for an existing contract");

  const startAgain = await agents.f1.post("/api/v1/conversations").send({ userId: ids.client });
  assert.equal(startAgain.status, 200, JSON.stringify(startAgain.body));
  assert.equal(startAgain.body.data._id, conversation._id, "starting the same pair should reuse the conversation");

  const sent = await agents.client
    .post(`/api/v1/conversations/${conversation._id}/messages`)
    .send({ body: "Hello, let's discuss the project brief." });
  assert.equal(sent.status, 201, JSON.stringify(sent.body));

  const received = await agents.f1.get(`/api/v1/conversations/${conversation._id}/messages`);
  assert.equal(received.status, 200, JSON.stringify(received.body));
  assert.equal(received.body.data.at(-1).body, "Hello, let's discuss the project brief.");

  const read = await agents.f1.patch(`/api/v1/conversations/${conversation._id}/read`);
  assert.equal(read.status, 200, JSON.stringify(read.body));
  const stored = await M.Message.findById(sent.body.data._id).lean();
  assert.ok(stored.readBy.some((id) => String(id) === String(ids.f1)));

  // Neither a third freelancer nor an unrelated client can read this private thread.
  assert.equal((await agents.f2.get(`/api/v1/conversations/${conversation._id}/messages`)).status, 404);
  assert.equal((await agents.client2.get(`/api/v1/conversations/${conversation._id}/messages`)).status, 404);
  assert.ok(await M.Contract.findById(contractId));
});

test("full lifecycle: submit, revision, resubmit, approve, simulated payment, reviews", { skip }, async () => {
  const { project, contractId } = await hire("f1");
  const url = (s) => `/api/v1/contracts/${contractId}${s}`;

  // nothing to approve yet
  assert.equal((await agents.client.post(url("/approve"))).status, 409);
  // wrong people
  assert.equal((await agents.f2.post(url("/submissions")).send({ message: "I did the thing for you" })).status, 403);
  assert.equal((await agents.client.post(url("/submissions")).send({ message: "I did the thing for you" })).status, 403);
  assert.equal((await agents.f1.post(url("/submissions")).send({ message: "short" })).status, 422);

  // round 1 (with a real file upload)
  const s1 = await agents.f1.post(url("/submissions")).field("message", "First delivery of the website files.")
    .attach("attachment", Buffer.from("hello"), { filename: "work.txt", contentType: "text/plain" });
  assert.equal(s1.status, 201, JSON.stringify(s1.body));
  assert.equal(s1.body.data.submission.round, 1);
  assert.match(s1.body.data.submission.attachment, /^\/uploads\/[0-9a-f]{32}\.txt$/);
  assert.equal(s1.body.data.contract.status, "submitted");
  assert.equal((await agents.f1.post(url("/submissions")).send({ message: "Second delivery already?!" })).status, 409);
  assert.equal((await agents.f1.post(url("/cancel")).send({ reason: "changed my mind" })).status, 409); // submitted

  // revision requested
  assert.equal((await agents.f1.post(url("/request-revision")).send({ feedback: "Please fix the header." })).status, 403);
  assert.equal((await agents.client.post(url("/request-revision")).send({ feedback: "no" })).status, 422);
  assert.equal((await agents.client.post(url("/request-revision")).send({ feedback: "Please fix the header layout." })).status, 200);
  assert.equal((await M.Contract.findById(contractId)).status, "active");

  // round 2
  const s2 = await agents.f1.post(url("/submissions")).send({ message: "Second delivery with the header fixed." });
  assert.equal(s2.status, 201);
  assert.equal(s2.body.data.submission.round, 2);

  const hist = await agents.client.get(url("/submissions"));
  assert.deepEqual(hist.body.data.map((s) => [s.round, s.status]), [[1, "revision_requested"], [2, "pending"]]);
  assert.equal(hist.body.data[0].feedback, "Please fix the header layout.");
  assert.equal((await agents.f2.get(url("/submissions"))).status, 403);

  // reviews and payments are impossible before completion
  assert.equal((await agents.client.post("/api/v1/reviews").send({ contract: contractId, rating: 5 })).status, 409);
  assert.equal(await M.Transaction.countDocuments({ contract: contractId }), 0);

  // approve (only the client), and a double approve must not duplicate the payment
  assert.equal((await agents.f1.post(url("/approve"))).status, 403);
  const [ap1, ap2] = await Promise.all([agents.client.post(url("/approve")), agents.client.post(url("/approve"))]);
  assert.deepEqual([ap1.status, ap2.status], [200, 200]);
  assert.equal(await M.Transaction.countDocuments({ contract: contractId }), 1);
  const tx = ap1.body.data.transaction;
  assert.equal(tx.simulated, true);
  assert.equal(tx.amount, 250);
  assert.equal(tx.status, "completed");
  assert.match(tx.reference, /^SIM-/);
  assert.equal(tx.payer, ids.client);
  assert.equal(tx.payee, ids.f1);
  assert.equal((await M.Project.findById(project)).status, "completed");
  assert.equal((await M.Contract.findById(contractId)).isOpen, false);
  assert.equal((await M.WorkSubmission.findOne({ contract: contractId, round: 2 })).status, "approved");
  assert.equal(await M.Notification.countDocuments({ user: ids.f1, type: "work_approved" }) >= 1, true);

  // terminal state: nothing else is allowed
  assert.equal((await agents.f1.post(url("/submissions")).send({ message: "One more delivery please" })).status, 409);
  assert.equal((await agents.client.post(url("/cancel")).send({ reason: "too late now" })).status, 409);
  assert.equal((await agents.client.post(url("/request-revision")).send({ feedback: "Changed my mind later" })).status, 409);

  // transactions API
  const txc = await agents.client.get("/api/v1/transactions");
  assert.equal(txc.status, 200);
  assert.ok(txc.body.notice.includes("Simulated"));
  assert.ok(txc.body.data.every((t) => t.simulated === true));
  const earned = await agents.f1.get("/api/v1/transactions");
  assert.ok(earned.body.summary.totalAmount >= 250);
  assert.equal((await agents.f1.get(`/api/v1/transactions/${tx._id}`)).status, 200);
  assert.equal((await agents.f2.get(`/api/v1/transactions/${tx._id}`)).status, 403);
  assert.equal((await agents.client.put(`/api/v1/transactions/${tx._id}`).send({ amount: 1 })).status, 404); // read-only API

  // reviews
  const rv = (who, body) => agents[who].post("/api/v1/reviews").send({ contract: contractId, ...body });
  assert.equal((await rv("client", { rating: 6 })).status, 422);
  assert.equal((await rv("client", { rating: 4.5 })).status, 422);
  assert.equal((await rv("f2", { rating: 5 })).status, 403);
  const r1 = await rv("client", { rating: 5, comment: "Great work" });
  assert.equal(r1.status, 201);
  assert.equal(r1.body.data.reviewee, ids.f1); // derived server-side
  assert.equal((await rv("client", { rating: 1 })).status, 409); // one per person per contract
  assert.equal((await rv("f1", { rating: 4, comment: "Clear client" })).status, 201);

  const profile = await request(app).get(`/api/v1/reviews/user/${ids.f1}`);
  assert.equal(profile.status, 200);
  assert.deepEqual([profile.body.summary.average, profile.body.summary.count], [5, 1]);
  assert.equal(profile.body.summary.distribution[5], 1);
  const cr = await agents.client.get(`/api/v1/reviews/contract/${contractId}`);
  assert.equal(cr.body.data.length, 2);
  assert.equal(cr.body.viewer.canReview, false);
  assert.equal((await agents.f2.get(`/api/v1/reviews/contract/${contractId}`)).status, 403);
  assert.equal((await agents.f1.get("/api/v1/reviews/mine?direction=given")).body.data.length, 1);
});

test("rating average is exact across several reviews", { skip }, async () => {
  const stars = [5, 4, 4];
  for (const s of stars) {
    const { contractId } = await hire("f2");
    await agents.f2.post(`/api/v1/contracts/${contractId}/submissions`).send({ message: "Here is the finished work." });
    await agents.client.post(`/api/v1/contracts/${contractId}/approve`);
    assert.equal((await agents.client.post("/api/v1/reviews").send({ contract: contractId, rating: s })).status, 201);
  }
  const res = await request(app).get(`/api/v1/reviews/user/${ids.f2}`);
  assert.deepEqual([res.body.summary.average, res.body.summary.count], [4.3, 3]); // 13/3 = 4.33 -> 4.3
  const detail = await agents.client.get(`/api/v1/projects/${(await M.Project.findOne({ client: ids.client }))._id}`);
  assert.equal(detail.status, 200);
});

test("cancel: either party while active; project reopens; freelancers may re-apply", { skip }, async () => {
  const { project, contractId } = await hire("f1");
  const url = `/api/v1/contracts/${contractId}/cancel`;
  assert.equal((await agents.f2.post(url).send({ reason: "not mine to cancel" })).status, 403);
  assert.equal((await agents.f1.post(url).send({ reason: "x" })).status, 422);
  const c = await agents.f1.post(url).send({ reason: "I am no longer available" });
  assert.equal(c.status, 200);
  assert.equal(c.body.data.contract.status, "cancelled");
  assert.equal(c.body.data.contract.cancelledBy, ids.f1);
  assert.equal((await M.Project.findById(project)).status, "open");
  assert.equal((await agents.client.post(url).send({ reason: "already cancelled" })).status, 409);
  assert.equal(await M.Transaction.countDocuments({ contract: contractId }), 0); // no payment for cancelled work

  // a new freelancer can be hired on the reopened project: only one OPEN contract per project at any time
  const p = await proposal("f3", project);
  assert.equal(p.status, 201);
  assert.equal((await agents.client.post(`/api/v1/proposals/${p.body.data._id}/accept`)).status, 200);
  assert.equal(await M.Contract.countDocuments({ project, isOpen: true }), 1);
  assert.equal(await M.Contract.countDocuments({ project }), 2);
});

test("a project that has a contract cannot be closed by hand or deleted", { skip }, async () => {
  const { project } = await hire("f1");
  assert.equal((await agents.client.patch(`/api/v1/projects/${project}/status`).send({ status: "closed" })).status, 409);
  assert.equal((await agents.client.delete(`/api/v1/projects/${project}`)).status, 409);
});

// ---------------- saved projects ----------------
test("saved projects: idempotent save, no duplicates, list, unsave, role rules", { skip }, async () => {
  const project = await newProject("Saved project test");
  const url = `/api/v1/saved-projects/${project}`;
  assert.equal((await agents.client.post(url)).status, 403);

  const first = await agents.f1.post(url);
  assert.equal(first.status, 201);
  const rs = await Promise.all([agents.f1.post(url), agents.f1.post(url), agents.f1.post(url)]);
  assert.ok(rs.every((r) => r.status === 200 && r.body.data.alreadySaved === true));
  assert.equal(await M.SavedProject.countDocuments({ user: ids.f1, project }), 1);

  const list = await agents.f1.get("/api/v1/saved-projects");
  assert.equal(list.status, 200);
  assert.equal(list.body.data[0].project._id, project);
  assert.ok(list.body.data[0].project.category.name);
  assert.ok((await agents.f1.get("/api/v1/saved-projects/ids")).body.data.includes(project));
  assert.equal((await agents.f2.get("/api/v1/saved-projects")).body.data.some((x) => x.project._id === project), false);

  const detail = await agents.f1.get(`/api/v1/projects/${project}`);
  assert.equal(detail.body.data.viewer.isSaved, true);

  assert.equal((await agents.f1.delete(url)).status, 200);
  assert.equal((await agents.f1.delete(url)).status, 200); // idempotent
  assert.equal(await M.SavedProject.countDocuments({ user: ids.f1, project }), 0);

  assert.equal((await agents.f1.post("/api/v1/saved-projects/64b64b64b64b64b64b64b64b")).status, 404);
  assert.equal((await agents.f1.post("/api/v1/saved-projects/nope")).status, 422);

  await M.Project.updateOne({ _id: project }, { status: "removed" });
  assert.equal((await agents.f1.post(url)).status, 404);
});

test("upload cleanup: a rejected request leaves no orphan file", { skip }, async () => {
  const fs = await import("node:fs");
  const dir = new URL("../../uploads/", import.meta.url);
  const before = fs.readdirSync(dir).length;
  const project = await newProject();
  const res = await agents.f1.post("/api/v1/proposals").field("project", project).field("coverLetter", "too short")
    .field("price", "100").field("deliveryDays", "3")
    .attach("attachment", Buffer.from("x"), { filename: "a.txt", contentType: "text/plain" });
  assert.equal(res.status, 422);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(fs.readdirSync(dir).length, before);

  const bad = await agents.f1.post("/api/v1/proposals").field("project", project)
    .attach("attachment", Buffer.from("MZ"), { filename: "evil.exe", contentType: "application/x-msdownload" });
  assert.equal(bad.status, 400);
});

test("multipart text fields are sanitized too (HTML stripped)", { skip }, async () => {
  const project = await newProject();
  const res = await agents.f2.post("/api/v1/proposals").field("project", project)
    .field("coverLetter", "<script>alert(1)</script>I can build this for you with great care and speed.")
    .field("price", "120").field("deliveryDays", "5");
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.ok(!res.body.data.coverLetter.includes("<script>"));
  assert.equal(typeof res.body.data.price, "number");
});
