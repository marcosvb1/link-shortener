import { createFileRoute } from "@tanstack/react-router";
import { deleteLink, getOwnLinkByAlias, updateLink, type UpdateInput } from "@/server/links";
import { RuleError } from "@/server/rules";
import { readJson, str, withCaller } from "@/server/api";

const NOT_FOUND = "You have no link with that alias.";

export const Route = createFileRoute("/api/links/$alias")({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        withCaller(request, async (viewer, origin) => {
          const link = await getOwnLinkByAlias(viewer, params.alias, origin);
          if (!link) throw new RuleError(NOT_FOUND, 404);
          return Response.json({ link });
        }),
      PATCH: ({ request, params }) =>
        withCaller(request, async (viewer, origin) => {
          const link = await getOwnLinkByAlias(viewer, params.alias, origin);
          if (!link) throw new RuleError(NOT_FOUND, 404);
          const body = await readJson(request);
          const change: UpdateInput = {};
          if ("url" in body) change.url = str(body.url) ?? "";
          if ("alias" in body) change.alias = str(body.alias) ?? "";
          if ("title" in body) change.title = str(body.title) ?? "";
          if ("tags" in body) change.tags = body.tags;
          if ("expiresAt" in body) {
            if (body.expiresAt !== null && typeof body.expiresAt !== "string")
              throw new RuleError("expiresAt must be a date string or null.");
            change.expiresAt = body.expiresAt;
          }
          if ("enabled" in body) {
            if (typeof body.enabled !== "boolean") throw new RuleError("enabled must be true or false.");
            change.enabled = body.enabled;
          }
          const updated = await updateLink(viewer, link.id, change, origin);
          if (!updated) throw new RuleError(NOT_FOUND, 404);
          return Response.json({ link: updated });
        }),
      DELETE: ({ request, params }) =>
        withCaller(request, async (viewer, origin) => {
          const link = await getOwnLinkByAlias(viewer, params.alias, origin);
          if (!link || !(await deleteLink(viewer, link.id))) throw new RuleError(NOT_FOUND, 404);
          return new Response(null, { status: 204 });
        }),
    },
  },
});
