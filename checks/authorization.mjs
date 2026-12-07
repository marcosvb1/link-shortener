import { startRuntime, expect } from "/home/user/oss-new/control/runtime/index.mjs";
import { api, json, createLink, waitForClicks, visit, FIREFOX_DESKTOP } from "./helpers.mjs";

const runtime = await startRuntime();
try {
  // Private everywhere except /s/<alias>
  await runtime.assertPrivateAccess(["/", "/links", "/bulk", "/analytics", "/api/links"]);

  const mine = await createLink(runtime, "member", { url: "https://example.org/member/private-plan", alias: "member-plan", title: "Member plan", tags: ["secret-tag"] });
  const theirs = await createLink(runtime, "owner", { url: "https://example.org/owner/board-notes", alias: "board-notes", title: "Board notes" });
  await visit(runtime, "member-plan", { ua: FIREFOX_DESKTOP, referer: "https://partner.example.com/" });
  await waitForClicks(runtime, "member", "member-plan", 1);

  // Anonymous and outsider are refused on private routes and the API
  for (const role of [undefined, "outsider"]) {
    for (const [path, method] of [["/api/links", "GET"], ["/api/links", "POST"], ["/api/links/member-plan", "GET"], ["/api/links/member-plan", "DELETE"], [`/links/${mine.id}`, "GET"], ["/bulk", "GET"]]) {
      const res = await api(runtime, path, { role, method, body: method === "POST" ? { url: "https://example.org/x" } : undefined });
      expect(res.status, `${role ?? "anonymous"} ${method} ${path}`).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
    }
  }
  expect((await visit(runtime, "member-plan")).status).toBe(302);

  // The public redirect exposes only the redirect
  const anonHop = await visit(runtime, "member-plan");
  expect(anonHop.headers.get("location")).toBe("https://example.org/member/private-plan");
  const hopBody = await anonHop.text();
  expect(hopBody).not.toContain("Member plan");
  expect(hopBody).not.toContain("secret-tag");
  expect(hopBody).not.toContain("member@example.test");
  for (const method of ["POST", "PUT", "DELETE"]) {
    const res = await runtime.fetch("/s/member-plan", { method });
    expect(res.status, `anonymous ${method} /s/`).toBeGreaterThanOrEqual(400);
  }
  const anonMissing = await visit(runtime, "nope-nope-nope");
  expect(anonMissing.status).toBe(404);
  expect(await anonMissing.text()).not.toContain("board-notes");
  const anonApiUnderS = await runtime.fetch("/s/member-plan/stats");
  expect(anonApiUnderS.status).toBeGreaterThanOrEqual(400);

  // One member can't read or change another's link through the API
  expect((await api(runtime, "/api/links/board-notes", { role: "member" })).status).toBe(404);
  expect((await api(runtime, "/api/links/board-notes", { role: "member", method: "PATCH", body: { url: "https://evil.example.com/" } })).status).toBe(404);
  expect((await api(runtime, "/api/links/board-notes", { role: "member", method: "PATCH", body: { enabled: false } })).status).toBe(404);
  expect((await api(runtime, "/api/links/board-notes", { role: "member", method: "DELETE" })).status).toBe(404);
  const ownerView = await json(await api(runtime, "/api/links/board-notes", { role: "owner" }));
  expect(ownerView.link.destination).toBe("https://example.org/owner/board-notes");
  expect(ownerView.link.enabled).toBe(true);
  const memberList = await json(await api(runtime, "/api/links", { role: "member" }));
  expect(memberList.links.map((l) => l.alias)).not.toContain("board-notes");
  const ownerList = await json(await api(runtime, "/api/links", { role: "owner" }));
  expect(ownerList.links.map((l) => l.alias)).not.toContain("member-plan");

  // ... nor through the pages
  const memberCtx = await runtime.context("member");
  const mp = await memberCtx.newPage();
  await mp.goto(`/links/${theirs.id}`);
  await expect(mp.getByTestId("link-not-found")).toBeVisible();
  await expect(mp.locator("body")).not.toContainText("board-notes");
  await expect(mp.getByTestId("total-clicks")).toHaveCount(0);
  await mp.goto("/links?scope=all");
  await expect(mp.getByTestId("link-row")).toHaveCount(1);
  await expect(mp.locator("body")).not.toContainText("board-notes");
  await expect(mp.getByTestId("scope-toggle")).toHaveCount(0);
  await mp.goto("/analytics");
  await expect(mp.getByTestId("top-links")).not.toContainText("board-notes");
  // No sign-in page of the app's own
  await expect(mp.locator("input[type=password]")).toHaveCount(0);
  for (const path of ["/login", "/signin", "/signup", "/logout"]) {
    const res = await runtime.fetch(path, { role: "member" });
    expect(res.status, path).toBe(404);
    expect(await res.text()).not.toMatch(/type="password"/);
  }
  await memberCtx.close();

  // Tags are scoped to their owner
  const ownerCtx = await runtime.context("owner");
  const op = await ownerCtx.newPage();
  await op.goto("/links");
  await op.getByTestId("tag-filter").click();
  await expect(op.getByRole("option", { name: "secret-tag" })).toHaveCount(0);
  await op.getByRole("option", { name: "All tags" }).click();

  // Admin (owner) sees everyone's links, their analytics, and can disable or delete them
  await op.getByTestId("scope-toggle").click();
  await expect(op.getByText("member-plan")).toBeVisible();
  await expect(op.getByText("member@example.test").first()).toBeVisible();
  await op.goto(`/links/${mine.id}`);
  // One visit from a browser and two from the anonymous checks above
  await expect(op.getByTestId("total-clicks")).toHaveText("3");
  await expect(op.getByTestId("edit-destination")).toHaveCount(0);
  await op.getByTestId("enabled-switch").click();
  await expect(op.getByTestId("enabled-switch")).not.toBeChecked();
  expect((await visit(runtime, "member-plan")).status).toBe(410);
  await op.getByTestId("delete-link").click();
  await op.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(op).toHaveURL(/\/links/);
  expect((await visit(runtime, "member-plan")).status).toBe(404);
  expect((await api(runtime, "/api/links/member-plan", { role: "member" })).status).toBe(404);
  await ownerCtx.close();
} finally {
  await runtime.close();
}
console.log("authorization ok");
