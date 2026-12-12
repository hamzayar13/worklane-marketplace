# Worklane — Freelance Marketplace

Worklane is an integrated MERN marketplace for clients, freelancers and administrators. It combines the original frontend foundation, marketplace features and advanced modules into one application with a single Express/MongoDB API and a single React/Vite frontend.

## Included

- Account registration, cookie-based login, logout and role-based access (client, freelancer, admin)
- Public project discovery, project posting/editing, categories and saved projects
- Freelancer proposals, client proposal review, hiring and contracts
- Contract delivery, revision requests, approval, simulated transaction records and reviews
- Client and freelancer profile editing, public profiles and portfolio management
- One-to-one conversations, message history, read receipts and Socket.IO notifications
- Notifications and admin dashboard, user/project moderation and activity log
- Responsive role-specific navigation and a high-contrast light UI using slate, white and blue

**Payment note:** payment records are simulated for coursework/demo use. No real payment gateway is connected.

## Requirements

- Node.js 24.15.0 or newer (recommended), or Node.js 22.22.2 or newer in the 22.x line
- npm (comes with Node.js)
- MongoDB Community Server running locally, or a MongoDB Atlas database
- VS Code (recommended)

Check your versions:

```bash
node -v
npm -v
```

The supplied `.nvmrc` selects Node `24.15.0`. With nvm installed, run `nvm install` and `nvm use` from the project root. Without nvm, install Node 24.15.0 or newer from the official Node.js installer, then reopen VS Code.

## 1. Extract and open the project

1. Extract the downloaded ZIP.
2. Open the extracted `Worklane_Marketplace` folder in VS Code (**open the root folder**, not just `backend` or `frontend`).
3. Open two integrated terminals: one for the backend and one for the frontend.

## 2. Start MongoDB

For a local MongoDB installation, make sure the MongoDB service is running before starting the API. Worklane uses a new database named `worklane_marketplace`, separate from the older `freelancing_platform` database used in earlier project versions.

The default connection string is:

```text
mongodb://127.0.0.1:27017/worklane_marketplace
```

You can use MongoDB Atlas instead by putting your Atlas connection string in `backend/.env` as `MONGO_URI`.

## 3. Configure and start the backend

In Terminal 1, run these commands from the project root:

```bash
cd backend
cp .env.example .env
npm install
```

Open `backend/.env` and check these settings:

```env
NODE_ENV=development
PORT=5001
CLIENT_URL=http://localhost:5173
MONGO_URI=mongodb://127.0.0.1:27017/worklane_marketplace
JWT_SECRET=replace-with-a-long-random-string
JWT_EXPIRES_IN=7d
ADMIN_FULL_NAME=Platform Admin
ADMIN_USERNAME=admin
ADMIN_EMAIL=admin@worklane.test
ADMIN_PASSWORD=WorklaneAdmin@12345
```

Change `JWT_SECRET` and `ADMIN_PASSWORD` to your own values before using the project beyond a local demo. Keep the file named `.env` and do not put secrets in the frontend environment file.

Create the demo users, sample projects, categories and admin account:

```bash
npm run seed:demo
```

Start the backend:

```bash
npm run dev
```

Keep this terminal open. The API should report:

```text
MongoDB connected: 127.0.0.1/worklane_marketplace
API running on http://localhost:5001/api/v1
```

Health endpoint: `http://localhost:5001/api/v1/health`

## 4. Configure and start the frontend

Open Terminal 2. From the project root:

```bash
cd frontend
cp .env.example .env
npm install
```

Check that `frontend/.env` contains:

```env
VITE_API_BASE_URL=/api/v1
VITE_DEV_PROXY_TARGET=http://localhost:5001
VITE_SOCKET_URL=
VITE_ENABLE_SOCKET=true
VITE_APP_NAME=Worklane
```

Start the frontend:

```bash
npm run dev
```

Open **http://localhost:5173** in Chrome. Keep both terminals running while using the application. Use `localhost` consistently (do not switch to `127.0.0.1` for the browser URL) so the authentication cookie uses the expected origin.

## 5. Demo login accounts

| Role | Email | Password |
|---|---|---|
| Client | `client@demo.test` | `Demo@12345` |
| Freelancer | `freelancer@demo.test` | `Demo@12345` |
| Admin | `admin@worklane.test` | The `ADMIN_PASSWORD` you set in `backend/.env` |

The demo admin email/password are read from `backend/.env`. If you change the admin credentials, run `npm run seed:demo` again from `backend` to synchronize the admin account.

## 6. Suggested end-to-end walkthrough

1. Sign in as the client and open **Post a project**.
2. Create a project and confirm it appears under **My projects**.
3. Sign out and sign in as the freelancer.
4. Open **Find work**, view the project details and submit a proposal.
5. Confirm the project is no longer shown in that freelancer's open job search while the proposal is live. It remains visible under **My proposals**.
6. Sign back in as the client. Open **My projects → View proposals** and inspect the proposal.
7. Accept the proposal. Worklane creates the contract and creates/reuses a private conversation for the client and freelancer.
8. Open **Messages** from both accounts. Existing accepted contracts are also backfilled into the inbox the next time Messages is opened.
9. Open the contract, submit work as the freelancer, request a revision or approve it as the client, and review the simulated transaction.
10. Test profile editing and portfolio management from the freelancer account. Test the admin dashboard, users and project moderation from the admin account.

Users can also start a conversation from a project, proposal or public profile using the **Message** action. The recipient must have an active client/freelancer account.

## 7. Run the checks

Backend:

```bash
cd backend
npm run check
npm test
```

Optional MongoDB-backed integration tests (set `MONGO_TEST_URI` to the MongoDB host, without a database name):

```bash
MONGO_TEST_URI=mongodb://127.0.0.1:27017 npm run test:integration
```

Frontend:

```bash
cd frontend
npm run lint
npm test
npm run build
```

## 8. Troubleshooting

- **Port 5000 is already in use:** Worklane's default API port is `5001`. Confirm `PORT=5001` in `backend/.env` and `VITE_DEV_PROXY_TARGET=http://localhost:5001` in `frontend/.env`.
- **MongoDB connection refused:** start MongoDB or change `MONGO_URI` to your Atlas connection string.
- **Login/session issue:** open the frontend using `http://localhost:5173`, confirm `CLIENT_URL=http://localhost:5173`, and keep the backend on port 5001.
- **Admin login issue:** use `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `backend/.env`, then run `npm run seed:demo` again.
- **No conversation in the inbox:** open Messages again; conversations for existing contracts are backfilled automatically. You can also use Message from a project, proposal or profile page.
- **Socket connection issue:** REST messaging still works without live Socket.IO updates; check `VITE_ENABLE_SOCKET=true` and the backend terminal if live updates do not connect.
- **Upload/image issue:** confirm the backend is running and that `backend/uploads` is writable.
- **Node version warning:** use Node 24 LTS and reopen VS Code terminals after upgrading.

## 9. Important limitations

- Payment processing is simulated; no real funds are charged or transferred.
- Email delivery, external identity verification and production deployment configuration are not included.
- Admin categories, admin transaction management and admin reports are not implemented as separate screens; corresponding sidebar items remain disabled rather than linking to unfinished pages.
- This project is configured for local development. Before production deployment, configure HTTPS, secure secrets, production CORS/cookie settings, upload storage, backups, monitoring and a real payment provider.

## Project structure

```text
Worklane_Marketplace/
├── backend/       Express API, MongoDB models, auth, uploads, sockets, seed and tests
├── frontend/      React 19 + Vite app, role layouts and marketplace modules
├── docs/          API, schema, handoff and integration notes
├── .nvmrc         Node major version
└── README.md      This setup guide
```
