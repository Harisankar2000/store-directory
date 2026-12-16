# Store Directory

A local microservices application built with Node.js, NestJS, PostgreSQL, Redis, and Kafka.

## Screenshot

![Store Directory search UI](docs/store-search-ui.png)

## Architecture

- **`apps/login-service` (port `3001`)**
  - Registers users with bcrypt-hashed passwords (`bcryptjs`).
  - Authenticates users and issues short-lived JWTs (`15m` by default).
  - Enforces Redis-backed fixed-window rate limiting on login attempts (`5` attempts per `60s` per IP + email key via atomic Lua script), returning `429 Too Many Requests` with `Retry-After`.
  - Publishes `user.logged_in` events to Kafka with a unique `eventId`.
- **`apps/store-service` (port `3002`)**
  - Exposes JWT-protected REST endpoints to create, update, and search stores in PostgreSQL.
  - Supports case-insensitive search (`ILIKE`) across `location` and `owner_name`.
  - Runs a Kafka consumer (`store-service-group`) subscribed to `user.logged_in`.
  - Handles duplicate Kafka deliveries safely by recording `event_id` in `processed_events` (`INSERT ... ON CONFLICT DO NOTHING`) inside the same PostgreSQL transaction as the `login_audit_logs` write.
  - Serves a lightweight browser UI at `http://localhost:3002`.
- **`libs/common`**
  - Shared `JwtAuthGuard`, `@CurrentUser()` decorator, and Kafka topic/event contracts.

## Folder Structure

```text
store-directory/
├── apps/
│   ├── login-service/
│   │   ├── src/
│   │   │   ├── auth/              # Register, login, JWT issuance, unit tests
│   │   │   ├── entities/          # User entity (users table)
│   │   │   ├── rate-limiter/      # Redis Lua-based login rate limiter
│   │   │   ├── app.module.ts
│   │   │   ├── health.controller.ts
│   │   │   └── main.ts
│   │   └── tsconfig.app.json
│   └── store-service/
│       ├── public/
│       │   └── index.html         # Browser UI for login, store CRUD & search
│       ├── src/
│       │   ├── entities/          # Store, ProcessedEvent, LoginAuditLog entities
│       │   ├── events/            # Kafka consumer + idempotent processing tests
│       │   ├── stores/            # Store CRUD, search controller/service, tests
│       │   ├── app.module.ts
│       │   ├── health.controller.ts
│       │   └── main.ts
│       └── tsconfig.app.json
├── libs/
│   └── common/
│       └── src/
│           ├── auth/              # Shared JwtAuthGuard & CurrentUser decorator
│           └── events/            # Shared Kafka topic names & event payloads
├── db/
│   └── seed.ts                    # Demo user and sample store dataset
├── docker-compose.yml             # PostgreSQL 17, Redis 7, Apache Kafka 3.9 (KRaft)
├── nest-cli.json
├── package.json
└── .env.example
```

## Prerequisites

- Node.js 20+ and npm
- Docker and Docker Compose

## Local Setup

1. **Install dependencies and configure environment**

   ```bash
   npm install
   cp .env.example .env
   ```

2. **Start PostgreSQL, Redis, and Kafka**

   ```bash
   docker compose up -d
   ```

   Wait until containers are healthy:

   ```bash
   docker compose ps
   ```

3. **Seed demo data**

   ```bash
   npm run seed
   ```

   Demo credentials created by the seed script:
   - **Email:** `demo@storedirectory.local`
   - **Password:** `Demo@1234`

   Demo stores include records with `Ghatkopar` in `location` (`Ghatkopar West, Mumbai`, `ghatkopar east, Mumbai`) and in `ownerName` (`Meena Ghatkopar`, `Suresh Ghatkopar`), plus other Mumbai neighborhoods.

4. **Run both microservices**

   In terminal 1:

   ```bash
   npm run start:login
   ```

   In terminal 2:

   ```bash
   npm run start:store
   ```

5. **Open the browser UI**

   Visit `http://localhost:3002`, click **Fill demo credentials** (or sign in with `demo@storedirectory.local` / `Demo@1234`), and search for `Ghatkopar` (any casing).

## API Reference

### Login Service (`http://localhost:3001`)

- `POST /auth/register` — Register a new user (`{ name, email, password }`)
- `POST /auth/login` — Authenticate user, receive short-lived JWT, emit `user.logged_in`
- `GET /auth/me` — Verify JWT and inspect current claims
- `GET /health` — Service health check

### Store Service (`http://localhost:3002`, JWT required on `/stores/*`)

- `POST /stores` — Create a store (`{ ownerName, storeName, location, branchName }`)
- `PATCH /stores/:id` / `PUT /stores/:id` — Update store fields
- `GET /stores?q=Ghatkopar` — Case-insensitive search on `location` or `ownerName`
- `GET /stores/:id` — Get store by UUID
- `GET /stores/audit/logins` — View deduplicated `user.logged_in` events consumed from Kafka
- `GET /health` — Service health check

### Quick `curl` Walkthrough

```bash
# 1. Login and capture JWT
TOKEN=$(curl -s -X POST http://localhost:3001/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@storedirectory.local","password":"Demo@1234"}' \
  | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.accessToken)")

# 2. Search stores matching Ghatkopar (case-insensitive across location & ownerName)
curl -s -H "Authorization: Bearer $TOKEN" \
  "http://localhost:3002/stores?q=ghatkopar"

# 3. Create a store
curl -s -X POST http://localhost:3002/stores \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"storeName":"Ghatkopar Organics","ownerName":"Kavita Shah","location":"Ghatkopar East, Mumbai","branchName":"Pant Nagar"}'
```

## Kafka Duplicate Delivery Handling

Every `user.logged_in` message carries a UUID `eventId`. When `store-service` consumes the event, it opens a PostgreSQL transaction and runs:

```sql
INSERT INTO processed_events (event_id, event_type)
VALUES ($1, 'user.logged_in')
ON CONFLICT (event_id) DO NOTHING
RETURNING event_id;
```

If no row is returned, the `eventId` has already been processed, so the consumer skips writing to `login_audit_logs` and logs the duplicate safely.

## Running Tests

```bash
npm test
```
