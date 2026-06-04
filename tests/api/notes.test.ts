import { beforeEach, describe, expect, it, vi } from "vitest";
import { forbidden, unauthorized } from "@/lib/errors";

// --- Mocks ---------------------------------------------------------------
// We mock the data + auth layers so route tests need no real Neon / Better Auth.
// The handler's job under test is the contract: auth -> Zod -> db -> typed response.

const { dbMock, rbacMock } = vi.hoisted(() => ({
  dbMock: {} as {
    insert: ReturnType<typeof vi.fn>;
    select: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  },
  rbacMock: {} as {
    requireSession: ReturnType<typeof vi.fn>;
    requireRole: ReturnType<typeof vi.fn>;
    getSession: ReturnType<typeof vi.fn>;
  },
}));

vi.mock("@/lib/db", () => ({ db: dbMock }));

vi.mock("@/lib/rbac", () => ({
  requireSession: (req: Request) => rbacMock.requireSession(req),
  requireRole: (req: Request, role: string) => rbacMock.requireRole(req, role),
  getSession: (req: Request) => rbacMock.getSession(req),
  // isOwner is a pure function — keep the real behavior.
  isOwner: (
    session: { user: { id: string } },
    ownerId: string,
  ): boolean => session.user.id === ownerId,
}));

// A drizzle query-builder stand-in: every method returns the same proxy, and
// awaiting the proxy resolves to `result`. Lets us stub any chain shape.
function chain(result: unknown): unknown {
  const proxy: unknown = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === "then") {
          return (resolve: (v: unknown) => void, reject: (e: unknown) => void) =>
            Promise.resolve(result).then(resolve, reject);
        }
        return () => proxy;
      },
    },
  );
  return proxy;
}

const USER = { user: { id: "user-1", role: "user" } };
const ADMIN = { user: { id: "admin-1", role: "admin" } };

const NOTE_ROW = {
  id: "note-1",
  authorId: "user-1",
  title: "Hello",
  body: "World",
  pinned: false,
  createdAt: new Date("2026-06-05T00:00:00Z"),
  updatedAt: new Date("2026-06-05T00:00:00Z"),
};

function jsonRequest(method: string, body: unknown): Request {
  return new Request("http://localhost/api/v1/notes", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  dbMock.insert = vi.fn();
  dbMock.select = vi.fn();
  dbMock.update = vi.fn();
  dbMock.delete = vi.fn();
  rbacMock.requireSession = vi.fn();
  rbacMock.requireRole = vi.fn();
  rbacMock.getSession = vi.fn();
});

// --- POST /api/v1/notes --------------------------------------------------

describe("POST /api/v1/notes", () => {
  it("creates a note for the session user (201)", async () => {
    const { POST } = await import("@/app/api/v1/notes/route");
    rbacMock.requireSession.mockResolvedValue(USER);
    dbMock.insert.mockReturnValue(chain([NOTE_ROW]));

    const res = await POST(jsonRequest("POST", { title: "Hello", body: "World" }));

    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ id: "note-1", authorId: "user-1" });
  });

  it("returns 401 when unauthenticated", async () => {
    const { POST } = await import("@/app/api/v1/notes/route");
    rbacMock.requireSession.mockRejectedValue(unauthorized());

    const res = await POST(jsonRequest("POST", { title: "Hello", body: "World" }));

    expect(res.status).toBe(401);
    expect(dbMock.insert).not.toHaveBeenCalled();
  });

  it("returns 400 on invalid body", async () => {
    const { POST } = await import("@/app/api/v1/notes/route");
    rbacMock.requireSession.mockResolvedValue(USER);

    const res = await POST(jsonRequest("POST", { title: "", body: "World" }));

    expect(res.status).toBe(400);
    expect(dbMock.insert).not.toHaveBeenCalled();
  });

  it("ignores a client-supplied authorId (owner from session)", async () => {
    const { POST } = await import("@/app/api/v1/notes/route");
    rbacMock.requireSession.mockResolvedValue(USER);
    let captured: Record<string, unknown> = {};
    dbMock.insert.mockReturnValue({
      values: (v: Record<string, unknown>) => {
        captured = v;
        return { returning: () => Promise.resolve([NOTE_ROW]) };
      },
    });

    await POST(
      jsonRequest("POST", {
        title: "Hello",
        body: "World",
        authorId: "user-2",
        userId: "user-2",
      }),
    );

    expect(captured.authorId).toBe("user-1");
  });
});

// --- GET /api/v1/notes ---------------------------------------------------

describe("GET /api/v1/notes", () => {
  it("returns the session user's notes (200)", async () => {
    const { GET } = await import("@/app/api/v1/notes/route");
    rbacMock.getSession.mockResolvedValue(USER);
    dbMock.select.mockReturnValue(chain([NOTE_ROW]));

    const res = await GET(new Request("http://localhost/api/v1/notes?limit=10"));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.items).toHaveLength(1);
    expect(body.limit).toBe(10);
  });

  it("returns an empty list when unauthenticated", async () => {
    const { GET } = await import("@/app/api/v1/notes/route");
    rbacMock.getSession.mockResolvedValue(null);

    const res = await GET(new Request("http://localhost/api/v1/notes"));

    expect(res.status).toBe(200);
    expect((await res.json()).items).toEqual([]);
    expect(dbMock.select).not.toHaveBeenCalled();
  });

  it("returns 400 on a bad query param", async () => {
    const { GET } = await import("@/app/api/v1/notes/route");
    rbacMock.getSession.mockResolvedValue(USER);

    const res = await GET(new Request("http://localhost/api/v1/notes?limit=999"));

    expect(res.status).toBe(400);
  });
});

// --- PATCH /api/v1/notes/:id --------------------------------------------

describe("PATCH /api/v1/notes/:id", () => {
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

  function patchRequest(body: unknown): Request {
    return new Request("http://localhost/api/v1/notes/note-1", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  it("updates the owner's note (200)", async () => {
    const { PATCH } = await import("@/app/api/v1/notes/[id]/route");
    rbacMock.requireSession.mockResolvedValue(USER);
    dbMock.select.mockReturnValue(chain([NOTE_ROW]));
    dbMock.update.mockReturnValue(chain([{ ...NOTE_ROW, title: "Updated" }]));

    const res = await PATCH(patchRequest({ title: "Updated" }), ctx("note-1"));

    expect(res.status).toBe(200);
    expect((await res.json()).title).toBe("Updated");
  });

  it("returns 401 when unauthenticated", async () => {
    const { PATCH } = await import("@/app/api/v1/notes/[id]/route");
    rbacMock.requireSession.mockRejectedValue(unauthorized());

    const res = await PATCH(patchRequest({ title: "Updated" }), ctx("note-1"));

    expect(res.status).toBe(401);
    expect(dbMock.update).not.toHaveBeenCalled();
  });

  it("returns 400 on an empty patch body", async () => {
    const { PATCH } = await import("@/app/api/v1/notes/[id]/route");
    rbacMock.requireSession.mockResolvedValue(USER);

    const res = await PATCH(patchRequest({}), ctx("note-1"));

    expect(res.status).toBe(400);
    expect(dbMock.update).not.toHaveBeenCalled();
  });

  it("returns 403 when patching another user's note", async () => {
    const { PATCH } = await import("@/app/api/v1/notes/[id]/route");
    rbacMock.requireSession.mockResolvedValue(USER);
    dbMock.select.mockReturnValue(
      chain([{ ...NOTE_ROW, authorId: "someone-else" }]),
    );

    const res = await PATCH(patchRequest({ title: "Updated" }), ctx("note-1"));

    expect(res.status).toBe(403);
    expect(dbMock.update).not.toHaveBeenCalled();
  });

  it("returns 404 when the note does not exist", async () => {
    const { PATCH } = await import("@/app/api/v1/notes/[id]/route");
    rbacMock.requireSession.mockResolvedValue(USER);
    dbMock.select.mockReturnValue(chain([]));

    const res = await PATCH(patchRequest({ title: "Updated" }), ctx("missing"));

    expect(res.status).toBe(404);
  });
});

// --- GET /api/v1/notes/:id ----------------------------------------------

describe("GET /api/v1/notes/:id", () => {
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

  it("returns the owner's note (200)", async () => {
    const { GET } = await import("@/app/api/v1/notes/[id]/route");
    rbacMock.getSession.mockResolvedValue(USER);
    dbMock.select.mockReturnValue(chain([NOTE_ROW]));

    const res = await GET(
      new Request("http://localhost/api/v1/notes/note-1"),
      ctx("note-1"),
    );

    expect(res.status).toBe(200);
    expect((await res.json()).id).toBe("note-1");
  });

  it("returns 404 for another user's note", async () => {
    const { GET } = await import("@/app/api/v1/notes/[id]/route");
    rbacMock.getSession.mockResolvedValue(USER);
    dbMock.select.mockReturnValue(
      chain([{ ...NOTE_ROW, authorId: "someone-else" }]),
    );

    const res = await GET(
      new Request("http://localhost/api/v1/notes/note-1"),
      ctx("note-1"),
    );

    expect(res.status).toBe(404);
  });
});

// --- DELETE /api/v1/notes/:id -------------------------------------------

describe("DELETE /api/v1/notes/:id", () => {
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

  function deleteRequest(): Request {
    return new Request("http://localhost/api/v1/notes/note-1", {
      method: "DELETE",
    });
  }

  it("lets an admin delete any note (204)", async () => {
    const { DELETE } = await import("@/app/api/v1/notes/[id]/route");
    rbacMock.requireRole.mockResolvedValue(ADMIN);
    dbMock.select.mockReturnValue(chain([NOTE_ROW]));
    dbMock.delete.mockReturnValue(chain([]));

    const res = await DELETE(deleteRequest(), ctx("note-1"));

    expect(res.status).toBe(204);
  });

  it("returns 403 for a non-admin", async () => {
    const { DELETE } = await import("@/app/api/v1/notes/[id]/route");
    rbacMock.requireRole.mockRejectedValue(forbidden());

    const res = await DELETE(deleteRequest(), ctx("note-1"));

    expect(res.status).toBe(403);
    expect(dbMock.delete).not.toHaveBeenCalled();
  });

  it("returns 404 when deleting a missing note", async () => {
    const { DELETE } = await import("@/app/api/v1/notes/[id]/route");
    rbacMock.requireRole.mockResolvedValue(ADMIN);
    dbMock.select.mockReturnValue(chain([]));

    const res = await DELETE(deleteRequest(), ctx("missing"));

    expect(res.status).toBe(404);
    expect(dbMock.delete).not.toHaveBeenCalled();
  });
});
