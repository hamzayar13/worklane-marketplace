# DATABASE SCHEMA (MongoDB / Mongoose) — 17 collections

All schemas use `{ timestamps: true }` (`createdAt`, `updatedAt`). Source of truth: `src/models/*.js`.
Batch 1 shipped 16 models; **Batch 2 added 1 model (`WorkSubmission`) and extended `Contract` and `Transaction`** (marked ✚ below).

## Relationships
```
User 1─1 FreelancerProfile | ClientProfile          (created automatically at registration)
User(client) 1─* Project *─1 Category
Project 1─* Proposal *─1 User(freelancer)            one LIVE proposal per (project, freelancer)
Proposal 1─0..1 Contract                              contract created when the proposal is accepted
Project 1─* Contract                                  but only ONE open contract per project
Contract 1─* WorkSubmission                           history of deliveries (round 1,2,3…)
Contract 1─0..1 Transaction(type=payment)             simulated payment, one per contract
Contract 1─0..2 Review                                one from each party
User 1─* SavedProject *─1 Project                     (freelancers)
User 1─* Notification | PortfolioItem
Conversation(2 users) 1─* Message                     (model only; no routes yet)
User 1─* Report (reporter) | AdminLog (admin)         (models only; no routes yet)
```

## Collections

### User
`fullName` (2-60), `username` (unique, lowercase, 3-30, `[a-z0-9_]`), `email` (unique, lowercase), `phone` (optional, unique sparse), `emailVerified`, `password` (bcrypt, `select:false`), `role` (`client|freelancer|admin`), `status` (`active|suspended`), `suspendedReason`, `avatar`, `lastLoginAt`. Email verification-code hash, expiry date and attempt count are private fields (`select:false`). Indexes `{role,status}` and sparse unique `{phone}`. `toJSON` removes the password and email verification secrets.

### FreelancerProfile (`user` unique)
`headline`(120), `bio`(3000), `skills[]`, `experienceLevel` (`entry|intermediate|expert`), `languages[]`, `hourlyRate`, `location`, `availability` (`available|part_time|unavailable`), `links{website,github,linkedin,other}`. Index `{skills}`.

### ClientProfile (`user` unique) — `companyName`, `description`, `location`, `industry`, `website`.

### PortfolioItem — `freelancer`→User, `title`, `description`, `technologies[]`, `images[]`, `link`. *(no routes yet)*

### Category — `name` (unique), `slug` (unique), `description`, `isActive`.

### Project
`client`→User, `title`(5-120), `description`(20-5000), `category`→Category, `skills[]`, `budgetType` (`fixed|hourly`), `budgetMin`, `budgetMax`, `experienceLevel`, `duration` (`lt_1_week|1_4_weeks|1_3_months|3_6_months|6_plus_months`), `deadline`, `requirements`,
`status` (`open|in_progress|completed|closed|removed`), `proposalsCount`, `removedReason`.
Indexes: `{status,createdAt}`, `{client,createdAt}`, `{category,status}`, `{skills}`.
`proposalsCount` is maintained with atomic `$inc`: +1 on submit, −1 on withdraw (never below 0).

### Proposal
`project`→Project, `freelancer`→User, `coverLetter`(30-3000), `price`(≥1), `deliveryDays`(1-730), `experience`, `attachment` (upload path), `status` (`pending|accepted|rejected|withdrawn`), `isLive`.
**Unique partial index `{project, freelancer}` where `isLive:true`** → no duplicate active proposals, re-apply allowed after withdraw/reject.
⚠ `isLive` is recomputed from `status` only by the `pre("save")` hook. **Atomic updates (`findOneAndUpdate`/`updateMany`) skip hooks, so they must set `isLive` explicitly** (Batch 2 code does: rejected/withdrawn → `isLive:false`).

### Contract ✚
`project`→Project, `proposal`→Proposal (**unique**), `client`→User, `freelancer`→User, `price`, `deliveryDays`, `deadline`, `status` (`active|submitted|completed|cancelled`), `isOpen`,
`submission{message,attachment,submittedAt}` (✎ latest submission snapshot only),
✚ `submissionsCount` (atomic `$inc`; equals the latest submission's `round`), ✚ `cancelledBy`→User, ✚ `cancelReason`, ✚ `cancelledAt`, `completedAt`.
**Unique partial index `{project}` where `isOpen:true`** → at most one running contract per project (cancelled/completed contracts do not block a new one).
⚠ Same hook caveat: `isOpen` is derived in `pre("save")`; atomic updates must set `isOpen` explicitly (they do).

### WorkSubmission ✚ (new)
`contract`→Contract, `freelancer`→User, `round` (1,2,…), `message`(10-3000), `attachment`, `status` (`pending|approved|revision_requested`), `feedback` (client's note), `reviewedAt`.
**Unique index `{contract, round}`.** One document per delivery: this is the history.

### Transaction ✚ (SIMULATED)
`contract`→Contract, `payer`→User (client), `payee`→User (freelancer), `amount`, `type` (`payment|refund`), `status` (`pending|completed|refunded|failed`), `reference` (unique, `SIM-…`), `simulated` (**immutable, always true**).
✚ **Unique partial index `{contract, type}` where `type:"payment"`** → one payment record per contract even under concurrent requests. ✚ Indexes `{payer,createdAt}`, `{payee,createdAt}`.
Created only by `services/transaction.js → ensurePaymentTransaction()` when a client approves work. Nothing else writes to this collection yet.

### Review
`contract`→Contract, `reviewer`→User, `reviewee`→User (indexed), `rating` (1-5), `comment`(1500). **Unique `{contract, reviewer}`.**
Averages are computed by aggregation in `services/rating.js` (`getRating`, `getRatings` batch, `getRatingSummary` with distribution); nothing is cached on `User`.

### SavedProject — `user`, `project`. **Unique `{user, project}`.**

### Notification — `user`, `type` (`proposal_received|proposal_accepted|proposal_rejected|new_message|contract_created|project_status|work_submitted|work_approved|payment|review_received|report_update|system`), `title`(120), `message`(300), `link`, `isRead`. Index `{user,isRead,createdAt}`.
Written by `services/notify.js` (`notify`, and `notifySafe` which never throws). `contract_created` is defined but not currently sent (`proposal_accepted` is used).

### Conversation / Message — *models only, no routes yet*
Conversation: `participants[2]`, `pairKey` (unique, sorted `"idA_idB"`), `lastMessage{body,sender,at}`. Message: `conversation`, `sender`, `body`(4000), `readBy[]`.

### Report / AdminLog — *models only, no routes yet*
Report: `reporter`, `targetType` (`user|project`), `target`, `reason`, `details`, `status` (`pending|actioned|dismissed`), `resolvedBy`, `resolutionNote`. AdminLog: `admin`, `action`, `targetType`, `targetId`, `details`.

## Concurrency model (important for future work)
The project is designed to run on a **standalone** MongoDB (the default local install), where multi-document transactions are unavailable. Therefore:
1. State changes use **guarded atomic updates** (`findOneAndUpdate({ _id, status: "expected" }, …)`); only one of two racing requests matches.
2. **Unique (partial) indexes** are the final guard against duplicates (proposals, open contracts, payments, reviews, saves).
3. Multi-step flows (accept proposal, submit work) undo earlier steps if a later step fails.
4. Approve-work is idempotent, so retrying after a partial failure repairs the data.
After pulling a new database (or changing indexes) start the server once so Mongoose builds them (`autoIndex` is on by default).
