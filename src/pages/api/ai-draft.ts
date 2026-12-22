import { withEmDashRuntime } from "emdash/middleware";
import type { APIRoute } from "astro";
import { timingSafeEqual } from "node:crypto";
import { markdownToPortableText } from "emdash/client";
import { z } from "zod";
import { draftInput } from "@/lib/draft-input.mjs";

const collection = "ai_notes";
const reply = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

// The writer gets only this capability. It never receives an EmDash session or PAT.
function authorized(request: Request) {
  const key = process.env.ARCHIVE_DRAFT_KEY;
  if (!key || key.length < 32) return false;
  const expected = Buffer.from("Bearer " + key);
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

const emptyParagraph = z.object({
  _type: z.literal("block"),
  style: z.literal("normal").optional(),
  children: z.array(
    z.object({ _type: z.literal("span"), text: z.string().trim().length(0) }),
  ),
});
const topic = z.object({
  id: z.string(),
  status: z.literal("draft"),
  liveRevisionId: z.null(),
  publishedAt: z.null(),
  scheduledAt: z.null(),
  data: z.object({
    title: z.string().trim().min(1),
    ai_requested: z.union([z.literal(true), z.literal(1)]),
    content: z.array(emptyParagraph).nullish(),
    model: z.literal("").nullish(),
    sources: z.array(z.unknown()).max(0).nullish(),
    researched_at: z.null().optional(),
  }),
});
const list = z.object({
  items: z.array(z.unknown()),
  nextCursor: z.string().nullish(),
});

export const GET: APIRoute = async ({ request }) => {
  if (!authorized(request)) return reply({ error: "Unauthorized" }, 401);
  return withEmDashRuntime(async (cms) => {
    const topics = [];
    let cursor: string | undefined;
    do {
      const page = await cms.handleContentList(collection, {
        status: "draft",
        limit: 50,
        cursor,
      });
      if (!page.success) return reply({ error: "Cannot load topics" }, 503);
      const parsed = list.safeParse(page.data);
      if (!parsed.success) return reply({ error: "Cannot load topics" }, 503);
      for (const row of parsed.data.items) {
        const candidate = topic.safeParse(row);
        if (!candidate.success) continue;
        const { id } = candidate.data;
        const result = await cms.handleContentGetForWrite(collection, id);
        if (!result.success) return reply({ error: "Cannot load topic" }, 503);
        const current = topic.safeParse(result.data.item);
        if (current.success && current.data.id === id && result.data?._rev)
          topics.push({
            id,
            title: current.data.data.title,
            revision: result.data._rev,
          });
      }
      cursor = parsed.data.nextCursor ?? undefined;
    } while (cursor);
    return reply({ topics });
  });
};

export const POST: APIRoute = async ({ request }) => {
  if (!authorized(request)) return reply({ error: "Unauthorized" }, 401);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return reply({ error: "Expected JSON" }, 415);
  const parsed = draftInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ error: "Invalid draft input" }, 400);
  const { id, revision, markdown, model, sources } = parsed.data;
  return withEmDashRuntime(async (cms) => {
    const result = await cms.handleContentGetForWrite(collection, id);
    if (!result.success) return reply({ error: "Topic unavailable" }, 409);
    const current = topic.safeParse(result.data.item);
    if (
      !current.success ||
      current.data.id !== id ||
      result.data?._rev !== revision
    )
      return reply({ error: "Topic is not available or has changed" }, 409);
    const content = markdownToPortableText(markdown);
    if (!content.length) return reply({ error: "Empty draft" }, 400);
    const saved = await cms.handleContentUpdate(collection, id, {
      _rev: revision,
      data: {
        content,
        model,
        sources,
        researched_at: new Date().toISOString(),
        ai_requested: false,
      },
    });
    if (!saved.success)
      return reply(
        { error: saved.error.code },
        saved.error.code === "CONFLICT" ? 409 : 422,
      );
    return reply({
      id,
      title: current.data.data.title,
      status: "draft",
      reviewPath: "/_emdash/admin/content/ai_notes/" + id,
    });
  });
};
