# API CONTRACT (Batch 1 + Batch 2)

Base URL: `http://localhost:5001/api/v1` (dev). Only endpoints that **actually exist** are listed.
Modules not built yet (profiles, conversations/messages, notifications API, admin) are listed at the bottom.

## 1. Conventions

**Authentication.** Verification/login set an `httpOnly` cookie named `token` (7 days). Registration creates a pending account and emails a verification code; the JWT session is issued after the email code is verified. Every request from the
browser must send cookies: `fetch(url, { credentials: "include" })` / `axios.create({ withCredentials: true })`.
The API only allows CORS from `CLIENT_URL` (default `http://localhost:5173`). `Authorization: Bearer <jwt>` is also accepted.
Call `GET /auth/me` on page load to restore the session.

**Roles:** `client`, `freelancer`, `admin`. Admins are created only by `npm run seed`, never via the API.

**Success envelope:** `{ "success": true, "message"?: string, "data": ..., "pagination"?: {...}, ...extras }`
**Error envelope:** `{ "success": false, "message": string, "errors"?: [{ "field": string, "message": string }] }`

| Status | Meaning |
|---|---|
| 400 | malformed JSON, bad id cast, rejected upload (wrong type / too large) |
| 401 | not logged in / expired token |
| 403 | wrong role, not your resource, suspended account |
| 404 | not found (also used to hide things you may not know exist) |
| 409 | state conflict (duplicate, wrong status, already handled) |
| 422 | validation failed (`errors[]` lists fields; `message` = first error) |
| 429 | rate limited (300 req/min; auth routes 30 per 15 min) |

**Pagination:** `?page=1&limit=10` (limit max 50). Response: `"pagination": { "page", "limit", "total", "pages" }`.
**IDs** are Mongo ObjectId strings in `_id`. **Dates** are ISO-8601 strings. **Money** values are plain numbers (no currency).
**HTML** tags are stripped from every incoming string; keys starting with `$` or containing `.` are dropped.

**File uploads** (`multipart/form-data`, field name `attachment`, one file, max 5 MB): jpg, png, webp, pdf, zip, txt.
Responses contain `"/uploads/<random>.<ext>"`; display it as `<API origin>` + that path (e.g. `http://localhost:5001/uploads/ab12.pdf`).
Uploaded files are publicly readable by URL (names are unguessable random strings).
Proposals and work submissions accept either JSON (no file) or multipart (with file). In multipart, send numbers as normal form fields.

**Socket.IO.** Connect to the API origin with credentials: `io(API_ORIGIN, { withCredentials: true })`.
Authentication uses the same cookie. Each user is auto-joined to a private room.
Server → client event: **`notification:new`** with the full Notification document
`{ _id, user, type, title, message, link, isRead, createdAt, updatedAt }`. (No client → server events exist yet.)

**Notifications created by Batch 2** (stored in DB and pushed live; there is no REST endpoint to list them yet).
`link` is a *suggested* frontend path; map it to your router as needed.

| type | recipient | when | link |
|---|---|---|---|
| `proposal_received` | client | freelancer submits a proposal | `/proposals/:id` |
| `proposal_accepted` | freelancer | client accepts | `/contracts/:id` |
| `proposal_rejected` | freelancer | client rejects, or another freelancer was hired | `/proposals/:id` |
| `work_submitted` | client | freelancer delivers work. **Also reused for "Revision requested"** (to freelancer) | `/contracts/:id` |
| `work_approved` | freelancer | client approves | `/contracts/:id` |
| `payment` | freelancer | simulated payment recorded | `/contracts/:id` |
| `project_status` | other party | contract cancelled | `/contracts/:id` |
| `review_received` | reviewee | review posted | `/contracts/:id` |

---

## 2. Auth & basics (Batch 1)

### GET `/health` — public → `{ "success": true, "status": "ok" }`

### POST `/auth/register` — public (30/15min)
Body: `{ fullName (2-60), username (3-30, a-z 0-9 _), email, password (8-72, letter+digit), confirmPassword, role: "client"|"freelancer" }`
→ **201** `{ success, message, data: { email } }`. Creates an unverified account and sends a six-digit code to the email address. It does **not** issue a JWT or set the cookie yet. `role: "admin"` → 422.
Errors: 409 email/username taken, 422 validation, 503 if email is not configured, 502 if the provider rejects delivery. Email is lowercased only.

### POST `/auth/verify` — public (30/15min)
Body: `{ email, emailCode (six digits) }` → **200** `{ success, message, data: { user, profile } }` and sets the HTTP-only JWT cookie after the email code is correct. The code expires after 10 minutes; five incorrect attempts are allowed.

### POST `/auth/resend-verification` — public (30/15min)
Body: `{ email }` → **200** with a generic success message; sends a new email code when the account exists and is still pending verification.

The `user` object excludes passwords and verification-code hashes.

### POST `/auth/login` — public (30/15min)
Body: `{ identifier: email-or-username, password }` → **200** `{ data: { user } }` + cookie. 401 wrong credentials, 403 suspended or email not yet verified.

### POST `/auth/logout` → 200 (clears cookie)
### GET `/auth/me` — any logged-in → `{ data: { user, profile } }` (`profile` = FreelancerProfile or ClientProfile document, `null` for admin)

### GET `/categories` — public → `{ data: [{ _id, name, slug, description, isActive }] }`

### Projects (Batch 1)
| Method & path | Who | Notes |
|---|---|---|
| GET `/projects` | public | open projects only. Query: `q, category(id), skills(comma list), minBudget, maxBudget, experienceLevel(entry\|intermediate\|expert), budgetType(fixed\|hourly), sort(newest\|budget_high\|budget_low), page, limit`. Each item has `category{name,slug}` and `client{fullName,username,avatar}` populated |
| GET `/projects/mine` | client | own projects. Query `status=open\|in_progress\|completed\|closed`, paging |
| POST `/projects` | client | body: `title(5-120), description(20-5000), category(id), skills[1-15], budgetType, budgetMin, budgetMax, experienceLevel, duration?, deadline?(future ISO), requirements?` → 201 project |
| GET `/projects/:id` | public (cookie optional) | `data: { project, client: { profile, rating:{average,count} }, viewer: { isOwner, hasApplied, isSaved } }` |
| PUT `/projects/:id` | owner client | only while status `open`; same fields, all optional |
| PATCH `/projects/:id/status` | owner client | body `{ status: "open"\|"closed" }`; 409 if project is `in_progress`/`completed` |
| DELETE `/projects/:id` | owner client | 409 if any contract exists; also deletes its proposals and saves |

Project `status`: `open`, `in_progress` (hired), `completed`, `closed` (client closed), `removed` (admin; hidden everywhere).
`proposalsCount` = proposals submitted and not withdrawn (pending + accepted + rejected).

---

## 3. Proposals (Batch 2)

Proposal object: `{ _id, project, freelancer, coverLetter, price, deliveryDays, experience, attachment, status: "pending"|"accepted"|"rejected"|"withdrawn", isLive, createdAt, updatedAt }`.
`isLive` is internal (true while pending/accepted); a freelancer can have only one live proposal per project but may re-apply after withdrawing or being rejected.

### POST `/proposals` — freelancer — JSON or multipart
Body: `{ project(id), coverLetter(30-3000), price(>=1), deliveryDays(1-730 integer), experience?(<=1500), attachment?(file) }`
→ **201** `{ message: "Proposal submitted", data: proposal }`. Client of the project is notified.
Errors: 403 not a freelancer · 404 project missing/removed · **409** `"You already have an active proposal on this project"` or `"This project is no longer accepting proposals"` (project not `open`) · 422.

### GET `/proposals/mine` — freelancer
Query: `status?, sort?(newest|oldest|price_low|price_high), page, limit`. → `data: [proposal]` where `project` is populated
(`title status budgetType budgetMin budgetMax proposalsCount category{name,slug} client{fullName,username,avatar}`), plus `pagination`.

### GET `/proposals/:id` — the proposal's freelancer, the project's client, or admin
→ `data: { proposal, contract, freelancerProfile?, freelancerRating? }`. `proposal.freelancer` and `proposal.project` are populated.
`contract` = `{ _id, status }` when the proposal was accepted, else `null`. `freelancerProfile`/`freelancerRating` are included only for the client/admin view.
Clients get 404 for withdrawn proposals. 403 for anyone else.

### PUT `/proposals/:id` — owner freelancer — JSON or multipart
Any of `coverLetter, price, deliveryDays, experience, attachment(file; replaces old)`. Only while `pending` **and** the project is `open`
(else 409). 422 if nothing sent. → `data: proposal`.

### PATCH `/proposals/:id/withdraw` — owner freelancer
Only `pending` → 200 `data: proposal` (status `withdrawn`). Accepted proposals cannot be withdrawn (409, cancel the contract instead).

### GET `/projects/:id/proposals` — client who owns the project
Query: `status?(pending|accepted|rejected), sort?, page, limit`. Withdrawn proposals are never returned (`status=withdrawn` → 422).
→ `{ data: [ { ...proposal, freelancer:{_id,fullName,username,avatar}, freelancerProfile:{headline,skills,experienceLevel,hourlyRate,location}|null, freelancerRating:{average,count} } ], pagination, project:{_id,title,status} }`.
403 if not your project.

### POST `/proposals/:id/accept` — client who owns the project  *(this is "hire")*
No body. Atomically: project `open → in_progress`, proposal `pending → accepted`, **contract created**, every other pending proposal on the project becomes `rejected`.
→ **200** `data: { proposal, contract, project, rejectedCount }`.
409 if the proposal is not pending, or the project is not open (already hired / closed). Two simultaneous accepts: exactly one succeeds.

### POST `/proposals/:id/reject` — client who owns the project
No body. `pending → rejected`. → 200 `data: proposal`. 409 if not pending.

---

## 4. Contracts, work submissions (Batch 2)

Contracts are created **only** by accepting a proposal. There is no POST/PUT/DELETE on `/contracts`.

Contract object: `{ _id, project, proposal, client, freelancer, price, deliveryDays, deadline, status, isOpen, submission:{message,attachment,submittedAt} /* latest only */, submissionsCount, completedAt, cancelledBy, cancelReason, cancelledAt, createdAt, updatedAt }`.
`price`/`deliveryDays` are copied from the accepted proposal. `deadline` = acceptance time + `deliveryDays` (informational; not enforced).

**Status machine**
```
active ──freelancer submits──▶ submitted ──client approves──▶ completed   (terminal; creates simulated payment)
  ▲                               │
  └────── client requests revision┘
active ──either party cancels──▶ cancelled                                (terminal; project reopens)
```
`cancel` is only allowed while `active`. While `submitted`, the client must approve or request a revision.
Only one open (`active`/`submitted`) contract can exist per project (database-enforced).

### GET `/contracts` — client or freelancer
Own contracts (as client or as freelancer, by role). Query: `status?, page, limit`.
→ `data: [contract]` with `project{title,status}`, `client{...}`, `freelancer{...}` populated (`fullName username avatar`).

### GET `/contracts/:id` — the two parties (or admin)
→ `data: { contract /*populated*/, transaction /*or null*/, viewer }` where
`viewer = { role, canSubmitWork, canApprove, canRequestRevision, canCancel, canReview, hasReviewed }` — use these booleans to show/hide buttons.

### GET `/contracts/:id/submissions` — the two parties (or admin)
→ `data: [WorkSubmission]` oldest first: `{ _id, contract, freelancer, round, message, attachment, status:"pending"|"approved"|"revision_requested", feedback, reviewedAt, createdAt }`.

### POST `/contracts/:id/submissions` — the contract's freelancer — JSON or multipart
Body `{ message(10-3000), attachment?(file) }`. Allowed only while `active`. → **201** `data: { submission, contract }`; contract becomes `submitted`; client notified.
409 if work is already awaiting review or the contract is completed/cancelled. 403 for anyone else.

### POST `/contracts/:id/approve` — the contract's client
Body `{ feedback?(<=2000) }`. Only while `submitted`. Contract → `completed`, project → `completed`, **simulated payment created**.
→ 200 `data: { contract, transaction }`. Calling it again on a completed contract returns 200 (same transaction; never a second one). 409 if nothing has been submitted.

### POST `/contracts/:id/request-revision` — the contract's client
Body `{ feedback(10-2000) }` (required). `submitted → active`; the latest submission becomes `revision_requested`. → 200 `data: { contract }`.

### POST `/contracts/:id/cancel` — client or freelancer of the contract
Body `{ reason(5-500) }`. Only while `active`. → 200 `data: { contract }`. The project returns to `open` (other freelancers may apply/get hired; the cancelled freelancer's proposal stays `accepted`, so they cannot re-apply to that same project).

---

## 5. Transactions — SIMULATED ONLY (Batch 2)

No real payment exists. A transaction is created automatically when a client approves work. Every transaction has `simulated: true` (immutable) and a `SIM-...` reference; list/detail responses also carry `"notice": "Simulated transactions only. No real money is moved."`. There are no write endpoints.

Transaction: `{ _id, contract, payer, payee, amount, type:"payment"|"refund", status:"pending"|"completed"|"refunded"|"failed", reference, simulated:true, createdAt, updatedAt }`. Amount = contract price (for hourly projects this is simply the agreed price, no hours tracking). Only `payment`/`completed` records are created by the system today.

### GET `/transactions` — client (what they paid) or freelancer (what they received)
Query: `type?, status?, page, limit`. → `{ notice, data:[transaction with contract{project{title},status}, payer, payee populated], pagination, summary:{ totalAmount, completedCount } }`.
`summary` covers all pages (completed payments only): client = total spent, freelancer = total earned.

### GET `/transactions/:id` — payer, payee or admin → `{ notice, data }`. 403 otherwise.

---

## 6. Reviews (Batch 2)

Review: `{ _id, contract, reviewer, reviewee, rating(1-5 integer), comment, createdAt }`. `reviewee` is always derived on the server (the other party of the contract).
Rating averages are computed live from reviews (1 decimal, e.g. 4.3) — never stored.

### POST `/reviews` — client or freelancer of a **completed** contract
Body `{ contract(id), rating(1-5 integer), comment?(<=1500) }` → **201** `data: review`.
403 not a party · 404 contract · 409 `"...only after the contract is completed"` or `"You have already reviewed this contract"` · 422 (rating 6, 4.5, ...).

### GET `/reviews/user/:userId` — public
Query: paging. → `{ data:[review with reviewer{fullName,username,avatar,role} and contract{project{title}}], summary:{ average, count, distribution:{ "1":n,..."5":n } }, pagination }`. 404 for unknown users and admins.

### GET `/reviews/mine` — client/freelancer. Query `direction=received(default)|given`, paging → `data:[review with reviewer & reviewee]`.
### GET `/reviews/contract/:contractId` — the two parties (or admin) → `{ data:[reviews], viewer:{ hasReviewed, canReview } }`.

---

## 7. Saved projects (Batch 2) — freelancer only

Saving is idempotent: saving twice never creates a duplicate and never errors.

| Method & path | Result |
|---|---|
| GET `/saved-projects` | `data:[{ savedAt, project /*populated: category, client*/ }]`, newest saved first, + `pagination`. Removed projects are hidden |
| GET `/saved-projects/ids` | `data:[projectId,...]` (use to draw "saved" hearts on lists) |
| POST `/saved-projects/:projectId` | **201** first time / **200** if already saved → `data:{ projectId, saved:true, alreadySaved }`. 404 if project missing/removed |
| DELETE `/saved-projects/:projectId` | always 200 → `data:{ projectId, saved:false }` |

---

## 8. Not implemented yet (do not call)

`/profiles/*` (profile editing, portfolio, avatar upload) · `/conversations`, `/messages` and Socket.IO chat events ·
`/notifications` REST (list / mark read) · `/admin/*` (users, projects, categories, transactions, logs, stats) · reports.
Their database models already exist (see DATABASE_SCHEMA.md).
