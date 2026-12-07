import { createFileRoute } from "@tanstack/react-router";
import { waitUntil } from "cloudflare:workers";
import { countable, recordClick } from "@/server/clicks";
import { resolveAlias } from "@/server/links";

// Public (everyapp.config.ts): anyone with the short link follows it. It
// reveals only where the link goes, never who made it or anything else.
export const Route = createFileRoute("/s/$alias")({
  server: {
    handlers: {
      GET: ({ request, params }) => follow(request, params.alias),
      HEAD: ({ request, params }) => follow(request, params.alias),
    },
  },
});

async function follow(request: Request, alias: string): Promise<Response> {
  const link = alias.length <= 50 ? await resolveAlias(alias) : null;
  if (!link) return page(404, "No link here", "This short link doesn't exist.");
  if (!link.enabled || (link.expiresAt !== null && link.expiresAt <= Date.now()))
    return page(410, "Link unavailable", "This link is no longer available.");
  // The click is written after the redirect is on its way.
  if (countable(request)) waitUntil(recordClick(request, link.id));
  return new Response(null, {
    status: 302,
    headers: { location: link.destination, "cache-control": "private, no-store" },
  });
}

function page(status: number, title: string, message: string): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><meta name="color-scheme" content="light dark"><title>${title}</title></head><body style="font-family: system-ui, sans-serif; display: grid; place-items: center; min-height: 90vh; margin: 0;"><main style="text-align: center; padding: 1rem;"><h1 style="font-size: 1.5rem; margin: 0 0 .5rem;">${title}</h1><p style="margin: 0; opacity: .7;">${message}</p></main></body></html>`;
  return new Response(html, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}
