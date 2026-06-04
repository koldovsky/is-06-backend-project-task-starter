import { z } from "zod";

/** Max number of rows a single list request may return. */
export const MAX_LIST_LIMIT = 100;
export const DEFAULT_LIST_LIMIT = 20;

/** Body for `POST /api/v1/notes`. Owner is taken from the session, never here. */
export const createNoteSchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(50_000),
  pinned: z.boolean().optional(),
});

/** Body for `PATCH /api/v1/notes/:id` — partial, but at least one field. */
export const updateNoteSchema = createNoteSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

/** Query string for `GET /api/v1/notes`. */
export const listNotesQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_LIST_LIMIT)
    .default(DEFAULT_LIST_LIMIT),
  offset: z.coerce.number().int().min(0).default(0),
  pinnedOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
});

export type CreateNoteInput = z.infer<typeof createNoteSchema>;
export type UpdateNoteInput = z.infer<typeof updateNoteSchema>;
export type ListNotesQuery = z.infer<typeof listNotesQuerySchema>;
