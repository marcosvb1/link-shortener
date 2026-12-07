import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { ensureUserMiddleware } from "@every-app/sdk/tanstack-start";
import { z } from "zod";
import { linkAnalytics, overview } from "@/server/clicks";
import * as links from "@/server/links";
import { RuleError } from "@/server/rules";
import { viewerFor } from "@/server/viewer";

/** The app's own origin, from the request: short links are built on it. */
function origin(): string {
  return new URL(getRequest().url).origin;
}

/** A rule a person broke comes back as a message; anything else is a real error. */
async function attempt<T>(work: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    if (error instanceof RuleError) return { ok: false, error: error.message };
    throw error;
  }
}

const createInput = z.object({
  url: z.string().max(5000),
  alias: z.string().max(100).optional(),
  title: z.string().max(500).optional(),
  tags: z.string().max(1000).optional(),
});

export const shortenLink = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => createInput.parse(data))
  .handler(async ({ data, context }) => {
    const viewer = await viewerFor(context.user);
    return attempt(() => links.createLink(viewer, data, origin()));
  });

export const getRecentLinks = createServerFn()
  .middleware([ensureUserMiddleware])
  .handler(async ({ context }) => links.recentLinks(await viewerFor(context.user), origin()));

const bulkInput = z.object({ text: z.string().max(500_000), tag: z.string().max(40).optional() });

export const BULK_LIMIT = 100;

export const bulkShorten = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => bulkInput.parse(data))
  .handler(async ({ data, context }) => {
    const viewer = await viewerFor(context.user);
    const lines = data.text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) return { ok: false as const, error: "Paste at least one address." };
    if (lines.length > BULK_LIMIT)
      return { ok: false as const, error: `Paste at most ${BULK_LIMIT} addresses at a time.` };
    const results = [];
    for (const line of lines) {
      const result = await attempt(() =>
        links.createLink(viewer, { url: line, tags: data.tag ? [data.tag] : [] }, origin()),
      );
      results.push(
        result.ok
          ? { input: line, shortUrl: result.value.shortUrl, error: null }
          : { input: line, shortUrl: null, error: result.error },
      );
    }
    return { ok: true as const, results };
  });

const listInput = z.object({
  q: z.string().max(200).optional(),
  tag: z.string().max(40).optional(),
  sort: z.enum(["alias", "destination", "clicks", "created", "expires"]).optional(),
  dir: z.enum(["asc", "desc"]).optional(),
  page: z.number().int().min(1).max(100_000).optional(),
  scope: z.enum(["mine", "all"]).optional(),
});

export const getLinks = createServerFn()
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => listInput.parse(data))
  .handler(async ({ data, context }) => {
    const viewer = await viewerFor(context.user);
    const [list, tags] = await Promise.all([
      links.listLinks(viewer, data, origin()),
      links.ownTags(viewer),
    ]);
    return { ...list, tags, isAdmin: viewer.admin };
  });

const rangeInput = z.union([z.literal(7), z.literal(30), z.literal(90)]).optional();

export const getLinkPage = createServerFn()
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => z.object({ id: z.string().max(64), days: rangeInput }).parse(data))
  .handler(async ({ data, context }) => {
    const viewer = await viewerFor(context.user);
    const link = await links.getLink(viewer, data.id, origin());
    if (!link) return null;
    return { link, analytics: await linkAnalytics(link.id, data.days ?? 30) };
  });

const updateInput = z.object({
  id: z.string().max(64),
  url: z.string().max(5000).optional(),
  alias: z.string().max(100).optional(),
  title: z.string().max(500).optional(),
  tags: z.string().max(1000).optional(),
  expiresAt: z.string().max(64).nullable().optional(),
  enabled: z.boolean().optional(),
});

export const updateLink = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => updateInput.parse(data))
  .handler(async ({ data: { id, ...change }, context }) => {
    const viewer = await viewerFor(context.user);
    return attempt(async () => {
      const link = await links.updateLink(viewer, id, change, origin());
      if (!link) throw new RuleError("That link isn't yours to change.", 404);
      return link;
    });
  });

export const deleteLink = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => z.object({ id: z.string().max(64) }).parse(data))
  .handler(async ({ data, context }) => {
    const viewer = await viewerFor(context.user);
    return { deleted: await links.deleteLink(viewer, data.id) };
  });

export const getOverview = createServerFn()
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) =>
    z.object({ days: rangeInput, tag: z.string().max(40).optional() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const viewer = await viewerFor(context.user);
    const [summary, tags] = await Promise.all([
      overview(viewer, data.days ?? 30, data.tag),
      links.ownTags(viewer),
    ]);
    return { ...summary, tags };
  });


