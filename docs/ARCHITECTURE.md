# Architecture — Tasks API

> **Fill this in before writing any code.** This is the contract every route handler obeys.

---

## Layers

```
HTTP request
    ↓
Route handler  (app/api/v1/tasks/...)
    ↓ 1. requireSession / requireRole          ← lib/rbac.ts
    ↓ 2. Zod safeParse(body / query)           ← lib/validation/tasks.ts
    ↓ 3. db.select / insert / update / delete  ← lib/db
    ↓ 4. Response.json(...)  OR  return typed error from lib/errors.ts
HTTP response
```

**Never skip a step. Never reorder steps. Never inline an env var.**

---

## Data model

| Table   | Column        | Type        | Notes                               |
| ------- | ------------- | ----------- | ----------------------------------- |
| `task`  | `id`          | `text` PK   | nanoid generated server-side        |
| `task`  | `authorId`    | `text` FK   | → `user.id`, `onDelete: 'cascade'`  |
| `task`  | `title`       | `text`      | not null, max 200 enforced by Zod   |
| `task`  | `description` | `text`      | nullable, max 5_000 enforced by Zod |
| `task`  | `completed`   | `boolean`   | not null, default `false`           |
| `task`  | `createdAt`   | `timestamp` | default `now()`                     |
| `task`  | `updatedAt`   | `timestamp` | bumped on every update              |

The Better Auth tables (`user`, `session`, `account`, `verification`) are managed by Better Auth's Drizzle adapter — **do not rename them**. Add a column if you need to (e.g. extending `user.role`); do not wrap them in a parent table.

---

## Authentication

- Provider: **Better Auth** (`lib/auth.ts`) with email + password, Drizzle adapter, session cookies (`http-only`, `same-site=lax`, `secure` in production).
- Catch-all route: `app/api/auth/[...all]/route.ts` (already wired).
- Session read: `auth.api.getSession({ headers: req.headers })`.
- Helpers:
  - `requireSession(req)` — throws a typed `401 Response`.
  - `requireRole(req, 'admin')` — throws `401` or `403`.
  - `isOwner(session, ownerId)` — pure boolean, use inside route handlers.

---

## Authorization (RBAC + row-level)

| Action                        | Rule                                       |
| ----------------------------- | ------------------------------------------ |
| `POST /api/v1/tasks`          | any authenticated session                  |
| `GET  /api/v1/tasks`          | public (optional `completedOnly` filter)   |
| `GET  /api/v1/tasks/:id`      | public                                     |
| `PATCH /api/v1/tasks/:id`     | session + `isOwner(session, row.authorId)` |
| `DELETE /api/v1/tasks/:id`    | session + `requireRole(req, 'admin')`      |

---

## Validation

All Zod schemas live in `lib/validation/tasks.ts`. Each route handler imports and `safeParse`s before doing any DB work.

```ts
const parsed = createTaskSchema.safeParse(await req.json());
if (!parsed.success) {
  return badRequest(parsed.error.format());
}
```

Schemas: `createTaskSchema`, `updateTaskSchema`, `listTasksQuerySchema`.

---

## Error handling

| Helper            | Status | Use when                                    |
| ----------------- | ------ | ------------------------------------------- |
| `unauthorized()`  | 401    | no session, or session expired              |
| `forbidden()`     | 403    | session present but not allowed (RBAC, owner) |
| `notFound()`      | 404    | row not found                               |
| `badRequest(d?)`  | 400    | Zod failure, or invalid query param         |
| `serverError()`   | 500    | unhandled exception (last resort)           |

Wrap each mutating handler in:

```ts
export async function POST(req: Request) {
  try {
    // ... auth → validate → db → respond
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("[v1/tasks] POST failed", e);
    return serverError();
  }
}
```

The `e instanceof Response` branch is what makes `throw unauthorized()` work cleanly from helpers.

---

## Database

- Driver: `@neondatabase/serverless` (HTTP) → works in Edge and Node runtimes.
- ORM: Drizzle ORM (`drizzle-orm/neon-http`).
- Schema-first: edit `lib/db/schema.ts`, then:
  - `npm run db:generate` — creates `drizzle/<timestamp>_*.sql`.
  - `npm run db:migrate` — applies migrations to `DATABASE_URL`.
  - `npm run db:push` — only for scratch dev DBs (skips migration files).
- Connection: a single module-level `db` exported from `lib/db/index.ts`. Do **not** instantiate per request.

---

## Environments

- **Local** — `.env.local` (gitignored). `DATABASE_URL` from `vercel env pull`. `BETTER_AUTH_SECRET` generated with `openssl rand -base64 32`. `BETTER_AUTH_URL=http://localhost:3000`.
- **Preview** — Vercel preview deploy uses the Neon **preview branch** automatically when the Neon Marketplace integration is installed.
- **Production** — separate Neon production branch + a separate `BETTER_AUTH_SECRET`. Rotate on compromise.

See `docs/ENV.md` for the full variable surface.

---

## Testing

- **Unit** — `tests/lib/*.test.ts`. No network, no DB. The `tests/setup.ts` file stubs env vars so importing modules doesn't crash.
- **Route** — `tests/api/**/*.test.ts`. Mock `@/lib/db` and `@/lib/rbac` for handler-level coverage.
- **Integration** (bonus) — `tests/integration/*.test.ts`, gated by `INTEGRATION=1`. Uses a real Neon branch. Each test starts a transaction and rolls back.
- **Required coverage** — see `README.md` → "What you must deliver".

---

## CI / CD

- `.github/workflows/ci.yml` runs `lint`, `typecheck`, `test`, `build` in parallel on every push and PR.
- Stub env vars for the `build` job are provided in the workflow file — these are placeholders, not secrets. Real secrets live in Vercel project settings.

---

## What the AI is allowed to touch

✅ `app/api/v1/tasks/...` — route handlers.
✅ `lib/db/schema.ts` — add your domain table(s).
✅ `lib/validation/tasks.ts` — your Zod schemas.
✅ `tests/lib/**`, `tests/api/**` — tests.
✅ `docs/prd.md`, `docs/ARCHITECTURE.md` — keep them in sync with code.

⚠️ Touch with care, review every diff:
- `lib/auth.ts` — Better Auth config.
- `lib/rbac.ts` — auth helpers.
- `lib/env.ts` — env schema.
- `lib/errors.ts` — error envelopes.

❌ Do not touch without a strong reason:
- `app/api/auth/[...all]/route.ts` — Better Auth catch-all.
- `app/api/health/route.ts` — health probe.
- `.coderabbit.yaml`'s pre-merge checks — the bar, not a suggestion.
- Better Auth tables in `lib/db/schema.ts` — adapter contract.
