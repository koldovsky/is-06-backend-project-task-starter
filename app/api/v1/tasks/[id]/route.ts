import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { task } from "@/lib/db/schema";
import {
  badRequest,
  forbidden,
  isResponse,
  notFound,
  serverError,
} from "@/lib/errors";
import { isOwner, requireRole, requireSession } from "@/lib/rbac";
import { updateTaskSchema } from "@/lib/validation/tasks";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  try {
    const { id } = await params;
    const [found] = await db.select().from(task).where(eq(task.id, id)).limit(1);
    if (!found) return notFound("Task");
    return Response.json(found);
  } catch (error) {
    if (isResponse(error)) return error;
    console.error("[GET /api/v1/tasks/:id] unexpected error", error);
    return serverError();
  }
}

export async function PATCH(req: Request, { params }: Params) {
  try {
    const session = await requireSession(req);
    const { id } = await params;

    const [existing] = await db
      .select()
      .from(task)
      .where(eq(task.id, id))
      .limit(1);

    if (!existing) return notFound("Task");

    if (!isOwner(session, existing.authorId)) {
      return forbidden();
    }

    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      return badRequest("Request body must be valid JSON");
    }

    const parsed = updateTaskSchema.safeParse(raw);
    if (!parsed.success) return badRequest(parsed.error.format());
    if (Object.keys(parsed.data).length === 0) {
      return badRequest("At least one field is required");
    }

    const updateData: {
      title?: string;
      description?: string | null;
      completed?: boolean;
      updatedAt: Date;
    } = { updatedAt: new Date() };

    if (parsed.data.title !== undefined) {
      updateData.title = parsed.data.title;
    }
    if (parsed.data.description !== undefined) {
      updateData.description = parsed.data.description ?? null;
    }
    if (parsed.data.completed !== undefined) {
      updateData.completed = parsed.data.completed;
    }

    const [updated] = await db
      .update(task)
      .set(updateData)
      .where(and(eq(task.id, id), eq(task.authorId, session.user.id)))
      .returning();

    return Response.json(updated);
  } catch (error) {
    if (isResponse(error)) return error;
    console.error("[PATCH /api/v1/tasks/:id] unexpected error", error);
    return serverError();
  }
}

export async function DELETE(req: Request, { params }: Params) {
  try {
    await requireRole(req, "admin");
    const { id } = await params;

    const [existing] = await db
      .select()
      .from(task)
      .where(eq(task.id, id))
      .limit(1);

    if (!existing) return notFound("Task");

    await db.delete(task).where(eq(task.id, id));
    return new Response(null, { status: 204 });
  } catch (error) {
    if (isResponse(error)) return error;
    console.error("[DELETE /api/v1/tasks/:id] unexpected error", error);
    return serverError();
  }
}
