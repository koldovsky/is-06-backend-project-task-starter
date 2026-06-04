import { and, desc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db } from "@/lib/db";
import { note } from "@/lib/db/schema";
import { badRequest, isResponse, serverError } from "@/lib/errors";
import { getSession, requireSession } from "@/lib/rbac";
import { createNoteSchema, listNotesQuerySchema } from "@/lib/validation/note";

// GET /api/v1/notes — list the current user's notes (paginated).
// Auth is optional: anonymous callers get an empty list (notes are private).
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const parsed = listNotesQuerySchema.safeParse(
      Object.fromEntries(url.searchParams),
    );
    if (!parsed.success) {
      return badRequest({ errors: parsed.error.flatten().fieldErrors });
    }
    const { limit, offset, pinnedOnly } = parsed.data;

    const session = await getSession(req);
    if (!session) {
      return Response.json({ items: [], limit, offset });
    }

    const conditions = [eq(note.authorId, session.user.id)];
    if (pinnedOnly) {
      conditions.push(eq(note.pinned, true));
    }

    const items = await db
      .select()
      .from(note)
      .where(and(...conditions))
      .orderBy(desc(note.createdAt))
      .limit(limit)
      .offset(offset);

    return Response.json({ items, limit, offset });
  } catch (e) {
    if (isResponse(e)) return e;
    console.error("[v1/notes] GET failed", e);
    return serverError();
  }
}

// POST /api/v1/notes — create a note owned by the session user.
export async function POST(req: Request) {
  try {
    const session = await requireSession(req);

    const json = await req.json().catch(() => null);
    const parsed = createNoteSchema.safeParse(json);
    if (!parsed.success) {
      return badRequest({ errors: parsed.error.flatten().fieldErrors });
    }

    const [created] = await db
      .insert(note)
      .values({
        id: nanoid(),
        authorId: session.user.id, // owner FROM session, never from body
        title: parsed.data.title,
        body: parsed.data.body,
        pinned: parsed.data.pinned ?? false,
      })
      .returning();

    return Response.json(created, { status: 201 });
  } catch (e) {
    if (isResponse(e)) return e;
    console.error("[v1/notes] POST failed", e);
    return serverError();
  }
}
