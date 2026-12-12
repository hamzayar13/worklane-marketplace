# HANDOFF — Backend after Batch 2

Read this first, then `API_CONTRACT.md` (endpoints) and `DATABASE_SCHEMA.md` (data).

## Status
| Batch | State |
|---|---|
| 1 — foundation, auth, categories, projects, sockets, seed | ✅ done (previous developer) |
| **2 — proposals, contracts, work submissions, simulated transactions, reviews, saved projects** | ✅ **done and tested (this checkpoint)** |
| 3 — profiles, portfolio + uploads | ⏳ next |
| 4 — conversations, messaging, notifications REST, Socket.IO chat | ⏳ |
| 5 — admin (users, projects, categories), transaction monitoring, activity logs, dashboard stats | ⏳ |

## Audit of the Batch 1 ZIP (what really existed)
- 43 source files under `src/` (+1 test file), ~1,400 lines, Express 4 + Mongoose 8 + Socket.IO 4, ESM, Node ≥ 20. **No README or API docs were included.**
- **16 models**, but only **3 route groups** were mounted: `/auth` (register, login, logout, me), `/categories` (list), `/projects` (public search, mine, CRUD, status).
  `ClientProfile`, `FreelancerProfile`, `PortfolioItem`, `Conversation`, `Message`, `Notification`, `AdminLog`, `Report` had models but no endpoints.
- Already present and reused: `Contract`, `Proposal`, `Transaction`, `Review`, `SavedProject` **models** (with the right unique indexes for proposals, contracts, reviews, saves), `services/notify.js`, `services/rating.js`, `middleware/upload.js` (multer), `sockets/index.js` (`notification:new`).
- Baseline: 12 tests passed (no database needed).

### Problems found
1. **Bug (fixed):** registration used `normalizeEmail()`, which deletes dots/`+tags` from Gmail addresses. A user registering `john.doe@gmail.com` was stored as `johndoe@gmail.com` and then could not log in with the address they typed. Now emails are only lower-cased (`validators/auth.validator.js`). Accounts created earlier in a dev database may still be stored in the old normalized form.
2. **Gotcha (handled, remember it):** `Proposal.isLive` and `Contract.isOpen` are derived in `pre("save")` hooks, which **do not run for `findOneAndUpdate`/`updateMany`**. Any atomic update that changes `status` must also set `isLive`/`isOpen`, otherwise the partial unique indexes silently go stale. Batch 2 code does this everywhere.
3. **Gotcha (handled):** the global `sanitize` middleware runs *before* multer, so multipart text fields were never sanitized. Upload routes now run `sanitize` again after multer.
4. **Gotcha (handled):** files uploaded by a request that later failed validation were left on disk. Routers using multer now end with `uploadErrorCleanup`.
5. `Contract.submission` held only one submission, so "submission history" was impossible → added `WorkSubmission` collection (the embedded field is kept as a "latest" snapshot).
6. `Transaction` had no unique guard → duplicates were possible → added partial unique index `{contract, type}` for `payment`.
7. **Not changed, FYI:** cookie `maxAge` is hard-coded to 7 days while `JWT_EXPIRES_IN` is configurable (keep them equal). Sockets authenticate by cookie only (no Bearer). Uploaded files are served publicly via `/uploads`. The sanitizer strips anything that looks like an HTML tag, so text such as `a<b and c>d` loses the part between `<` and `>`. MIME type of uploads is trusted from the client (extension is chosen server-side, so served content types are safe).

## What Batch 2 added
New files: `models/WorkSubmission.js`, `services/transaction.js`, `validators/{common,proposal,contract,review,transaction}.validator.js`, `controllers/{proposal,contract,review,transaction,savedProject}.controller.js`, `routes/{proposal,contract,review,transaction,savedProject}.routes.js`, tests, and the four docs.
Edited (small): `routes/index.js` (mounts), `routes/project.routes.js` (+`GET /projects/:id/proposals`), `models/Contract.js` & `models/Transaction.js` (fields/indexes), `services/rating.js` (+`getRatings`, `getRatingSummary`; `getRating` unchanged), `services/notify.js` (+`notifySafe`), `middleware/upload.js` (+cleanup helpers), `validators/auth.validator.js` (email fix), `package.json` (scripts), `.env.example`.
Nothing from Batch 1 was removed.

## Design decisions the frontend should know
- **Hiring = accepting a proposal.** `POST /proposals/:id/accept` creates the contract in the same call and auto-rejects all other pending proposals. There is no "create contract" endpoint.
- **Use `viewer` flags** from `GET /contracts/:id` (`canSubmitWork`, `canApprove`, `canCancel`, `canReview`…) instead of re-deriving permissions.
- **Payment is simulated and automatic** on approval; `simulated: true` is always present. Amount = contract price.
- **Save/unsave are idempotent** (no 409 on repeats).
- Reviews can be written by both parties only after `completed`; ratings are integers 1-5.
- Revision requests reuse notification type `work_submitted` (no dedicated type existed).

## Known limitations (deliberate; revisit if needed)
- `cancel` only while `active`. If a client never reviews submitted work, the freelancer has no way out until the **admin batch** adds an override. Likewise no refunds/disputes yet (`Transaction.type=refund` exists but nothing creates it).
- After a contract is cancelled, that freelancer's proposal stays `accepted`, so they cannot re-apply to the *same* project (everyone else can).
- Auto-rejecting other proposals on hire is permanent; if the contract is later cancelled they must re-apply.
- Hourly projects: no time tracking; price is just the agreed amount.
- `deadline` is informational; nothing enforces or reminds.
- Notifications are stored and pushed over Socket.IO, but there is **no REST endpoint to list/mark-read yet** (Batch 4).
- No multi-document transactions (standalone MongoDB assumed); consistency relies on guarded atomic updates + unique indexes (see DATABASE_SCHEMA.md).

## Tests — what was actually run
| Suite | Command | Needs MongoDB | Result in my environment |
|---|---|---|---|
| Batch 1 unit tests (12) | `npm test` | no | ✅ 12/12 |
| Batch 2 no-DB tests (4): 401 guard on all 24 new routes, no direct write routes, id/paging validation, upload cleanup | `npm test` | no | ✅ 4/4 |
| **Batch 2 integration tests (15)**: proposals (dup/edit/withdraw/re-apply/visibility), accept + auto-reject, **two race tests** (simultaneous accepts → 1 contract; 10 simultaneous identical proposals → 1), full lifecycle (submit → revision → resubmit → approve), double-approve → 1 transaction, reviews (rules + exact 4.3 average), cancel + reopen + rehire, saved projects, upload cleanup, multipart sanitize, Gmail-dot login | `MONGO_TEST_URI=mongodb://127.0.0.1:27017 npm run test:integration` | **yes** | ✅ 15/15 on MongoDB **5.0.0 standalone** |
Without `MONGO_TEST_URI` the 15 integration tests are reported as *skipped* (not passed). I also temporarily removed the atomic project guard in `acceptProposal` and confirmed the race test failed, then restored it.
Also run: `node --check` on all 63 JS files (OK); real server boot + `npm run seed -- --demo` + login + new routes via curl (OK).
**Not tested:** Socket.IO live delivery of `notification:new` (code path unchanged from Batch 1; `emitToUser` is a no-op without a running socket server), MongoDB Atlas / replica sets / newer MongoDB versions, browser cookie behavior across origins, load.

## Suggested next step — Batch 3 (profiles & portfolio)
`GET/PUT /profiles/me`, `GET /profiles/:userId` (public: profile + rating via `getRatingSummary` + portfolio), avatar upload (`imageUpload`, update `User.avatar`), `/portfolio` CRUD with image uploads (use `uploadErrorCleanup` and run `sanitize` after multer — see `routes/proposal.routes.js` for the pattern). Then messaging (Batch 4).

## Working rules for whoever continues
Inspect before changing; keep `{ success, message, data }`; verify ownership on the server; set `isLive`/`isOpen` in atomic updates; use `notifySafe` inside workflows; update `API_CONTRACT.md` + `DATABASE_SCHEMA.md` + this file with every batch; add integration tests next to `tests/integration/workflow.test.js`.
