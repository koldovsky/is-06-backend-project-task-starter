# Notes REST API — Design

**Date:** 2026-06-05
**Resource:** `note` — a private personal note owned by a single user.

## Goal

Ship the Day 6 homework: a small, secure REST API for one resource (`note`) on the
Next.js 16 + Neon + Drizzle + Better Auth + Zod scaffold. Every mutation auth-checked,
every input Zod-validated, every error typed, route handlers covered by tests, all four
local gates green.

## Data model

New `note` table in `lib/db/schema.ts`:

| Column      | Type          | Notes                                            |
| ----------- | ------------- | ------------------------------------------------ |
| `id`        | `text` PK     | nanoid, generated server-side                    |
| `authorId`  | `text` FK     | → `user.id`, `onDelete: 'cascade'`. From session, never body. |
| `title`     | `text` NOT NULL | 1–200 chars (enforced by Zod)                  |
| `body`      | `text` NOT NULL | 1–50 000 chars (enforced by Zod)               |
| `pinned`    | `boolean` NOT NULL default `false` |                             |
| `createdAt` | `timestamp` default `now()` |                                    |
| `updatedAt` | `timestamp` bumped on every update |                             |

## Endpoints (`app/api/v1/notes/`)

| Method | Path                 | Auth            | Behavior                                                              |
| ------ | -------------------- | --------------- | -------------------------------------------------------------------- |
| GET    | `/api/v1/notes`      | optional        | List own notes. `limit` (default 20, max 100), `offset`, `pinnedOnly`. Anonymous → empty list. |
| POST   | `/api/v1/notes`      | session         | Create. `authorId = session.user.id`. → 201                          |
| GET    | `/api/v1/notes/:id`  | optional        | Read one **own** note. 404 if missing or not owner.                  |
| PATCH  | `/api/v1/notes/:id`  | session + owner | Update. `isOwner` → else 403 (404 if missing).                       |
| DELETE | `/api/v1/notes/:id`  | session + admin | `requireRole('admin')`. → 204                                        |

## Scoping decision

Notes are private. There is no public/published concept. List and read-one are scoped to
the session user's own notes; other users' notes return an empty list / 404. This is
stricter than the starter doc's "optional auth" but correct for private data. The
`pinnedOnly` query flag is the homework-required list filter (the "publishedOnly" equivalent).

## Validation (`lib/validation/note.ts`)

- `createNoteSchema` — `title` (1–200), `body` (1–50 000), `pinned` optional boolean.
- `updateNoteSchema` — partial of create, `.refine` requiring at least one key.
- `listNotesQuerySchema` — coerced `limit` (default 20, max 100), `offset` (default 0, min 0),
  `pinnedOnly` optional boolean from query string.

## Handler contract (non-negotiable, per AGENTS.md)

Order inside every handler: **auth → Zod `safeParse` → DB → typed response**, wrapped in
`try/catch`. On caught value, `if (isResponse(e)) return e;` then `console.error(...)` (no
PII — never log session/user/body) and `return serverError()`.

Error helpers from `lib/errors.ts`: `unauthorized()` (401), `forbidden()` (403),
`notFound(name)` (404), `badRequest(detail)` (400), `serverError()` (500).

## Testing (`tests/api/notes.test.ts`)

Mock `getSession` (via `lib/rbac` / `lib/auth`) and the `db` layer so no real Neon is needed.

- POST: 201 happy path, 401 unauthenticated, 400 invalid body.
- PATCH: 200 happy path, 401 unauthenticated, 403 other user's note, 400 invalid body.
- Keep existing `tests/lib/errors.test.ts` green.

## Migration

Add the table to `lib/db/schema.ts`, run `npm run db:generate` to produce
`drizzle/<timestamp>_*.sql`. `db:migrate` and the Vercel preview deploy require the user's
Neon `DATABASE_URL` / Vercel link and are out of scope for this environment.

## Docs to update

- `docs/prd.md` — product brief for Notes.
- `docs/ARCHITECTURE.md` — tables, routes, RBAC for Notes.

## Out of scope (non-goals)

- No sharing between users, no folders/tags.
- No rate limiting, no CSRF tokens (SameSite cookies cover it).
- No soft delete / audit log.
- No email verification flow (schema present, flow off).
