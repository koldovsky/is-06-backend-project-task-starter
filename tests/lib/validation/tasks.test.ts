import { describe, expect, it } from "vitest";
import {
  createTaskSchema,
  listTasksQuerySchema,
  updateTaskSchema,
} from "@/lib/validation/tasks";

describe("createTaskSchema", () => {
  it("accepts a valid task", () => {
    const result = createTaskSchema.safeParse({
      title: "Buy groceries",
      description: "Milk and eggs",
    });
    expect(result.success).toBe(true);
  });

  it("rejects empty title", () => {
    const result = createTaskSchema.safeParse({ title: "" });
    expect(result.success).toBe(false);
  });

  it("defaults `completed` to false", () => {
    const result = createTaskSchema.safeParse({ title: "Walk the dog" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.completed).toBe(false);
  });

  it("rejects descriptions over 5_000 chars", () => {
    const result = createTaskSchema.safeParse({
      title: "a",
      description: "x".repeat(5_001),
    });
    expect(result.success).toBe(false);
  });
});

describe("updateTaskSchema", () => {
  it("accepts a partial update", () => {
    expect(updateTaskSchema.safeParse({ title: "new" }).success).toBe(true);
  });
});

describe("listTasksQuerySchema", () => {
  it("rejects limit over 100", () => {
    const result = listTasksQuerySchema.safeParse({ limit: 9999 });
    expect(result.success).toBe(false);
  });

  it("applies defaults", () => {
    const result = listTasksQuerySchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.limit).toBe(20);
      expect(result.data.offset).toBe(0);
      expect(result.data.completedOnly).toBe(false);
    }
  });
});
