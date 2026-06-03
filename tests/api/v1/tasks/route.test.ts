import { beforeEach, describe, expect, it, vi } from "vitest";
import { unauthorized } from "@/lib/errors";

const {
  mockRequireSession,
  mockInsertReturning,
  mockInsertValues,
  mockInsert,
} = vi.hoisted(() => {
  const mockInsertReturning = vi.fn();
  const mockInsertValues = vi.fn(() => ({ returning: mockInsertReturning }));
  const mockInsert = vi.fn(() => ({ values: mockInsertValues }));
  const mockRequireSession = vi.fn();
  return {
    mockRequireSession,
    mockInsertReturning,
    mockInsertValues,
    mockInsert,
  };
});

vi.mock("@/lib/rbac", () => ({
  requireSession: mockRequireSession,
}));

vi.mock("@/lib/db", () => ({
  db: {
    insert: mockInsert,
  },
}));

import { POST } from "@/app/api/v1/tasks/route";

const fakeTask = {
  id: "task_1",
  authorId: "user_1",
  title: "Buy groceries",
  description: "Milk and eggs",
  completed: false,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
};

describe("POST /api/v1/tasks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireSession.mockResolvedValue({ user: { id: "user_1" } });
    mockInsertReturning.mockResolvedValue([fakeTask]);
  });

  it("returns 201 on happy path", async () => {
    const req = new Request("http://localhost/api/v1/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Buy groceries",
        description: "Milk and eggs",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toEqual({
      ...fakeTask,
      createdAt: fakeTask.createdAt.toISOString(),
      updatedAt: fakeTask.updatedAt.toISOString(),
    });
    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        authorId: "user_1",
        title: "Buy groceries",
        description: "Milk and eggs",
        completed: false,
      }),
    );
  });

  it("returns 401 when unauthenticated", async () => {
    mockRequireSession.mockRejectedValue(unauthorized());

    const req = new Request("http://localhost/api/v1/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Buy groceries" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 400 on invalid body", async () => {
    const req = new Request("http://localhost/api/v1/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("BadRequest");
  });
});
