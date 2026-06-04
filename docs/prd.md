# Product Requirements — `notes-api`

> This file is the single source of truth for the AI agent. Vague intent here turns into wrong code there.

---

## What you're building

A small **Notes API**. Authenticated users can create text notes, list their own notes,
read a single note, edit their own notes, and pin/unpin them. Admins can hard-delete any
note. Notes are **private** — there is no sharing, no folders, no tags. The smallest useful
slice: CRUD over a single owned `note` resource with a `pinned` flag and pagination.

---

## For whom

- **Primary persona** — a single user keeping personal notes (create / list / read / edit / pin their own notes).
- **Secondary persona** — an admin moderating content who can hard-delete any note.

---

## Constraints (copy these — do not loosen)

- **Auth inside every mutation** — `requireSession()` (or `requireRole('admin')`) called before any `db.insert/update/delete`.
- **Zod on every input** — request body and query string parsed with `safeParse` before touching the DB.
- **Owner from session, never from body** — `authorId = session.user.id`. Never `body.userId`.
- **Pagination on list endpoints** — `limit` capped at 100, default 20.
- **Typed errors** — every failure routes through `lib/errors.ts`.

---

## Endpoints

| Method | Path                          | Auth              | Body                | Returns                                       |
| ------ | ----------------------------- | ----------------- | ------------------- | --------------------------------------------- |
| GET    | `/api/health`                 | public            | —                   | `{ status, db, latencyMs }` (already wired)   |
| POST   | `/api/auth/sign-up/email`     | public            | `{ email, password, name? }` | session cookie + user (already wired) |
| POST   | `/api/auth/sign-in/email`     | public            | `{ email, password }` | session cookie + user (already wired)       |
| POST   | `/api/auth/sign-out`          | session           | —                   | 200 (already wired)                           |
| GET    | `/api/v1/notes`               | optional          | —                   | `{ items: Note[], limit, offset }`            |
| POST   | `/api/v1/notes`               | session           | `CreateNote`        | `Note` (201)                                  |
| GET    | `/api/v1/notes/:id`           | optional          | —                   | `Note`                                        |
| PATCH  | `/api/v1/notes/:id`           | session + owner   | `UpdateNote`        | `Note`                                        |
| DELETE | `/api/v1/notes/:id`           | session + admin   | —                   | 204                                           |

**List query params:** `limit` (1–100, default 20), `offset` (≥ 0, default 0),
`pinnedOnly` (`"true"`/`"false"`, default false). An anonymous `GET /api/v1/notes` returns
an empty list (notes are private). `GET /api/v1/notes/:id` returns `404` for a note the
caller does not own (existence is hidden).

---

## Request / response shapes

```ts
// CreateNoteBody  (lib/validation/note.ts → createNoteSchema)
{
  title: string,        // trimmed, 1..200
  body:  string,        // trimmed, 1..50_000
  pinned?: boolean      // default false
}

// UpdateNoteBody — Partial<CreateNoteBody>, at least one key (enforced by .refine).

// Note  (lib/db/schema.ts → note)
{
  id: string,                // nanoid
  authorId: string,          // FROM session — never from body
  title: string,
  body: string,
  pinned: boolean,
  createdAt: string,         // ISO
  updatedAt: string          // ISO
}

// Error envelope (lib/errors.ts) — already defined
{ error: 'Unauthorized' | 'Forbidden' | '<Resource> not found' | 'BadRequest' | 'InternalServerError', detail?: unknown }
```

---

## Non-goals

- No sharing between users — every note is private to its author.
- No folders, tags, or full-text search.
- No rate limiting (handled at edge later).
- No file uploads / attachments.
- No soft delete or audit log.

---

## Acceptance

- `npm run lint && npm run typecheck && npm run test && npm run build` — all four green.
- All CodeRabbit pre-merge checks `✅` or explicitly justified in a PR comment.
- `/api/health` returns 200 from the Vercel preview deploy.
- At least one passing test per route handler covering: happy path, 401, 400 (and 403 for owner-only / admin-only routes).
