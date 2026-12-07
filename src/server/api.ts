import { getEveryAppUser } from "@every-app/sdk/server";
import { env } from "cloudflare:workers";
import type { Viewer } from "@/server/links";
import { RuleError } from "@/server/rules";
import { viewerFor } from "@/server/viewer";

/** JSON API plumbing: who called, and errors as JSON with a 4xx status. */
export async function withCaller(
  request: Request,
  work: (viewer: Viewer, origin: string) => Promise<Response>,
): Promise<Response> {
  const user = await getEveryAppUser(request, env);
  if (!user) return Response.json({ error: "Sign in through your Gateway." }, { status: 401 });
  // The API is for the caller's own links only, admin or not.
  const viewer = { ...(await viewerFor(user)), admin: false };
  try {
    return await work(viewer, new URL(request.url).origin);
  } catch (error) {
    if (error instanceof RuleError)
      return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new RuleError("The body must be JSON.");
  }
  if (!body || typeof body !== "object") throw new RuleError("The body must be a JSON object or list.");
  return body as Record<string, unknown>;
}

export function str(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}
