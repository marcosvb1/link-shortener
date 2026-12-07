import { isAdmin, type EveryAppUser } from "@every-app/sdk/server";
import { ensureUser, type Viewer } from "@/server/links";

/** The verified user as the queries see them, recorded on first sight. */
export async function viewerFor(user: EveryAppUser): Promise<Viewer> {
  await ensureUser(user);
  return { id: user.id, admin: isAdmin(user) };
}
