import { createFileRoute } from "@tanstack/react-router";
import { allOwnLinks, createLink, type CreateInput } from "@/server/links";
import { RuleError } from "@/server/rules";
import { readJson, str, withCaller } from "@/server/api";

const MAX_PER_REQUEST = 100;

function toInput(item: unknown, sharedTags: unknown): CreateInput {
  if (typeof item === "string") return { url: item, tags: sharedTags };
  if (!item || typeof item !== "object") throw new RuleError("Each link must be an object with a url.");
  const o = item as Record<string, unknown>;
  return {
    url: str(o.url) ?? "",
    alias: str(o.alias) ?? null,
    title: str(o.title) ?? null,
    tags: o.tags ?? sharedTags,
    expiresAt: str(o.expiresAt) ?? null,
  };
}

// The caller's links as JSON. Private like every page: the Gateway lets in
// members signed in by session or by personal access token.
export const Route = createFileRoute("/api/links/")({
  server: {
    handlers: {
      GET: ({ request }) =>
        withCaller(request, async (viewer, origin) =>
          Response.json({ links: await allOwnLinks(viewer, origin) }),
        ),
      POST: ({ request }) =>
        withCaller(request, async (viewer, origin) => {
          const body = await readJson(request);
          const many = Array.isArray(body) ? body : Array.isArray(body.links) ? body.links : null;
          if (!many) {
            const link = await createLink(viewer, toInput(body, undefined), origin);
            return Response.json({ link }, { status: 201 });
          }
          if (many.length === 0 || many.length > MAX_PER_REQUEST)
            throw new RuleError(`Send between 1 and ${MAX_PER_REQUEST} links.`);
          const sharedTags = Array.isArray(body) ? undefined : body.tags;
          const results = [];
          for (const item of many) {
            try {
              results.push({ link: await createLink(viewer, toInput(item, sharedTags), origin), error: null });
            } catch (error) {
              if (!(error instanceof RuleError)) throw error;
              results.push({ link: null, error: error.message });
            }
          }
          return Response.json({ results }, { status: 201 });
        }),
    },
  },
});
