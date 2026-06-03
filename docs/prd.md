# Product Requirements — Tasks API

> **Fill this in before writing any code.** This file is the single source of truth for the AI agent. Vague intent here turns into wrong code there.

---

## What you're building

A small Tasks API. Authenticated users can create personal tasks with a title, optional description, and completion flag; list all tasks (optionally filtered to completed only); read any task by id; and update their own tasks. Admins can hard-delete any task. No sharing, subtasks, due dates, or tags — those come later.

---

## For whom

- **Primary persona** — a single authenticated user keeping a personal task list.
- **Secondary persona** — an admin who can remove any task from the system.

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
| GET    | `/api/v1/tasks`               | optional          | —                   | `{ items: Task[], limit, offset, completedOnly }` |
| POST   | `/api/v1/tasks`               | session           | `CreateTask`        | `Task` (201)                                  |
| GET    | `/api/v1/tasks/:id`           | optional          | —                   | `Task`                                        |
| PATCH  | `/api/v1/tasks/:id`           | session + owner   | `UpdateTask`        | `Task`                                        |
| DELETE | `/api/v1/tasks/:id`           | session + admin   | —                   | 204                                           |

---

## Request / response shapes

```ts
// CreateTaskBody  (lib/validation/tasks.ts → createTaskSchema)
{
  title: string,           // 1..200
  description?: string,    // max 5_000
  completed?: boolean,     // default false
}

// UpdateTaskBody — Partial<CreateTaskBody>, at least one key.

// Task  (lib/db/schema.ts → task)
{
  id: string,              // nanoid
  title: string,
  description: string | null,
  completed: boolean,
  authorId: string,        // FROM session — never from body
  createdAt: string,       // ISO
  updatedAt: string
}

// List response
{
  items: Task[],
  limit: number,
  offset: number,
  completedOnly: boolean
}

// Error envelope (lib/errors.ts) — already defined
{ error: 'Unauthorized' | 'Forbidden' | 'NotFound' | 'BadRequest' | 'InternalServerError', detail?: unknown }
```

---

## Non-goals

- No sharing or assignment of tasks between users
- No subtasks, due dates, priorities, or tags
- No rate limiting (handled at edge later)
- No file attachments

---

## Acceptance

- `npm run lint && npm run typecheck && npm run test && npm run build` — all four green.
- At least one passing test per route handler covering: happy path, 401, 400 (and 403 for owner-only routes).
