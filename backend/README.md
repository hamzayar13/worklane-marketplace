# Worklane backend

The Express, MongoDB and Socket.IO API for the complete Worklane marketplace.

For the full clean-install walkthrough, start from the **root `README.md`**. Quick start from this folder:

```bash
cp .env.example .env
npm install
# Edit .env: set JWT_SECRET, admin credentials, RESEND_API_KEY and EMAIL_FROM.
npm run seed:demo
npm run dev
```

The API defaults to `http://localhost:5001/api/v1`; the health endpoint is `/api/v1/health`. MongoDB defaults to the separate `worklane_marketplace` database.

## Checks

```bash
npm run check
npm test
```

The integration workflow tests require a local MongoDB server and a test-only URI:

```bash
MONGO_TEST_URI=mongodb://127.0.0.1:27017 npm run test:integration
```

Integration tests use a throwaway database named `fp_test_workflow_<pid>` and drop it at the end. They do not use the demo database.

**Payments are simulated only.** See the root README and `../docs/INTEGRATION_AUDIT.md` for the complete feature list, limitations and production-readiness notes.

## Email verification

New registrations send a six-digit email code through Resend. The code expires after 10 minutes. The account receives its JWT cookie after the email code is correct. Configure `RESEND_API_KEY` and `EMAIL_FROM` in `.env` before testing a new registration.
