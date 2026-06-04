import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { note } from "@/lib/db/schema";
import {
  badRequest,
  forbidden,
  isResponse,
  notFound,
  serverError,
} from "@/lib/errors";
import { getSession, isOwner, requireRole, requireSession } from "@/lib/rbac";
import { updateNoteSchema } from "@/lib/validation/note";

type RouteContext = { params: Promise<{ id: string }> };

// GET /api/v1/notes/:id — read one of the caller's own notes.
export async function GET(req: Request, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;

    const session = await getSession(req);
    if (!session) return notFound("Note");

    const [row] = await db
      .select()
      .from(note)
      .where(eq(note.id, id))
      .limit(1);

    // Notes are private: hide existence of other users' notes behind a 404.
    if (!row || row.authorId !== session.user.id) return notFound("Note");

    return Response.json(row);
  } catch (e) {
    if (isResponse(e)) return e;
    console.error("[v1/notes/:id] GET failed", e);
    return serverError();
  }
}

// PATCH /api/v1/notes/:id — update a note. Session + owner required.
export async function PATCH(req: Request, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;

    const session = await requireSession(req);

    const json = await req.json().catch(() => null);
    const parsed = updateNoteSchema.safeParse(json);
    if (!parsed.success) {
      return badRequest({ errors: parsed.error.flatten().fieldErrors });
    }

    const [existing] = await db
      .select()
      .from(note)
      .where(eq(note.id, id))
      .limit(1);

    if (!existing) return notFound("Note");
    if (!isOwner(session, existing.authorId)) return forbidden();

    const [updated] = await db
      .update(note)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(note.id, id))
      .returning();

    return Response.json(updated);
  } catch (e) {
    if (isResponse(e)) return e;
    console.error("[v1/notes/:id] PATCH failed", e);
    return serverError();
  }
}

// DELETE /api/v1/notes/:id — hard delete. Admin only.
export async function DELETE(req: Request, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;

    await requireRole(req, "admin");

    const [existing] = await db
      .select()
      .from(note)
      .where(eq(note.id, id))
      .limit(1);

    if (!existing) return notFound("Note");

    await db.delete(note).where(eq(note.id, id));

    return new Response(null, { status: 204 });
  } catch (e) {
    if (isResponse(e)) return e;
    console.error("[v1/notes/:id] DELETE failed", e);
    return serverError();
  }
}
