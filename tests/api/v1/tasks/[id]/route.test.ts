import { beforeEach, describe, expect, it, vi } from "vitest";
import { forbidden, unauthorized } from "@/lib/errors";

const {
  mockRequireSession,
  mockRequireRole,
  mockSelectLimit,
  mockSelect,
  mockUpdateReturning,
  mockUpdate,
  mockDeleteWhere,
  mockDelete,
} = vi.hoisted(() => {
  const mockSelectLimit = vi.fn();
  const mockSelectWhere = vi.fn(() => ({ limit: mockSelectLimit }));
  const mockSelectFrom = vi.fn(() => ({ where: mockSelectWhere }));
  const mockSelect = vi.fn(() => ({ from: mockSelectFrom }));
  const mockUpdateReturning = vi.fn();
  const mockUpdateWhere = vi.fn(() => ({ returning: mockUpdateReturning }));
  const mockUpdateSet = vi.fn(() => ({ where: mockUpdateWhere }));
  const mockUpdate = vi.fn(() => ({ set: mockUpdateSet }));
  const mockDeleteWhere = vi.fn();
  const mockDelete = vi.fn(() => ({ where: mockDeleteWhere }));
  const mockRequireSession = vi.fn();
  const mockRequireRole = vi.fn();
  return {
    mockRequireSession,
    mockRequireRole,
    mockSelectLimit,
    mockSelect,
    mockUpdateReturning,
    mockUpdate,
    mockDeleteWhere,
    mockDelete,
  };
});

vi.mock("@/lib/rbac", () => ({
  requireSession: mockRequireSession,
  requireRole: mockRequireRole,
  isOwner: (session: { user: { id: string } }, ownerId: string) =>
    session.user.id === ownerId,
}));

vi.mock("@/lib/db", () => ({
  db: {
    select: mockSelect,
    update: mockUpdate,
    delete: mockDelete,
  },
}));

import { DELETE, GET, PATCH } from "@/app/api/v1/tasks/[id]/route";

const existingTask = {
  id: "task_1",
  authorId: "user_1",
  title: "Buy groceries",
  description: "Milk and eggs",
  completed: false,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
};

const updatedTask = {
  ...existingTask,
  title: "Buy groceries and bread",
  updatedAt: new Date("2026-01-02T00:00:00.000Z"),
};

describe("PATCH /api/v1/tasks/:id", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireSession.mockResolvedValue({ user: { id: "user_1" } });
    mockSelectLimit.mockResolvedValue([existingTask]);
    mockUpdateReturning.mockResolvedValue([updatedTask]);
  });

  it("returns 200 on happy path for owner", async () => {
    const req = new Request("http://localhost/api/v1/tasks/task_1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Buy groceries and bread" }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: "task_1" }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.title).toBe("Buy groceries and bread");
  });

  it("returns 401 when unauthenticated", async () => {
    mockRequireSession.mockRejectedValue(unauthorized());

    const req = new Request("http://localhost/api/v1/tasks/task_1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Should not work" }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: "task_1" }) });
    expect(res.status).toBe(401);
  });

  it("returns 403 for non-owner", async () => {
    mockRequireSession.mockResolvedValue({ user: { id: "user_2" } });

    const req = new Request("http://localhost/api/v1/tasks/task_1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Hijacked" }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: "task_1" }) });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe("Forbidden");
  });

  it("returns 400 on empty update body", async () => {
    const req = new Request("http://localhost/api/v1/tasks/task_1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: "task_1" }) });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("BadRequest");
  });
});

describe("DELETE /api/v1/tasks/:id", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireRole.mockResolvedValue({ user: { id: "admin_1", role: "admin" } });
    mockSelectLimit.mockResolvedValue([existingTask]);
    mockDeleteWhere.mockResolvedValue([]);
  });

  it("returns 204 on happy path for admin", async () => {
    const req = new Request("http://localhost/api/v1/tasks/task_1", {
      method: "DELETE",
    });

    const res = await DELETE(req, { params: Promise.resolve({ id: "task_1" }) });
    expect(res.status).toBe(204);
  });

  it("returns 401 when unauthenticated", async () => {
    mockRequireRole.mockRejectedValue(unauthorized());

    const req = new Request("http://localhost/api/v1/tasks/task_1", {
      method: "DELETE",
    });

    const res = await DELETE(req, { params: Promise.resolve({ id: "task_1" }) });
    expect(res.status).toBe(401);
  });

  it("returns 403 for non-admin user", async () => {
    mockRequireRole.mockRejectedValue(forbidden());

    const req = new Request("http://localhost/api/v1/tasks/task_1", {
      method: "DELETE",
    });

    const res = await DELETE(req, { params: Promise.resolve({ id: "task_1" }) });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe("Forbidden");
  });
});

describe("GET /api/v1/tasks/:id", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelectLimit.mockResolvedValue([existingTask]);
  });

  it("returns 200 with task on happy path", async () => {
    const req = new Request("http://localhost/api/v1/tasks/task_1");

    const res = await GET(req, { params: Promise.resolve({ id: "task_1" }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.id).toBe("task_1");
    expect(body.title).toBe("Buy groceries");
  });

  it("returns 404 when task does not exist", async () => {
    mockSelectLimit.mockResolvedValue([]);

    const req = new Request("http://localhost/api/v1/tasks/unknown");

    const res = await GET(req, { params: Promise.resolve({ id: "unknown" }) });
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toBe("Task not found");
  });
});
