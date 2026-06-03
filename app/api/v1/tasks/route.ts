import { desc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db } from "@/lib/db";
import { task } from "@/lib/db/schema";
import { badRequest, isResponse, serverError } from "@/lib/errors";
import { requireSession } from "@/lib/rbac";
import {
  createTaskSchema,
  listTasksQuerySchema,
} from "@/lib/validation/tasks";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const parsedQuery = listTasksQuerySchema.safeParse(
    Object.fromEntries(url.searchParams),
  );
  if (!parsedQuery.success) {
    return badRequest(parsedQuery.error.format());
  }
  const { limit, offset, completedOnly } = parsedQuery.data;

  const whereClause = completedOnly ? eq(task.completed, true) : undefined;

  const items = await db
    .select()
    .from(task)
    .where(whereClause)
    .orderBy(desc(task.createdAt))
    .limit(limit)
    .offset(offset);

  return Response.json({ items, limit, offset, completedOnly });
}

export async function POST(req: Request) {
  try {
    const session = await requireSession(req);

    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      return badRequest("Request body must be valid JSON");
    }

    const parsed = createTaskSchema.safeParse(raw);
    if (!parsed.success) {
      return badRequest(parsed.error.format());
    }

    const [created] = await db
      .insert(task)
      .values({
        id: nanoid(),
        authorId: session.user.id,
        title: parsed.data.title,
        description: parsed.data.description ?? null,
        completed: parsed.data.completed,
      })
      .returning();

    return Response.json(created, { status: 201 });
  } catch (error) {
    if (isResponse(error)) return error;
    console.error("[POST /api/v1/tasks] unexpected error", error);
    return serverError();
  }
}
