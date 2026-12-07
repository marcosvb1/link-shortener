import { startRuntime, expect } from "/home/user/oss-new/control/runtime/index.mjs";
import { api, json, createLink, waitForClicks, visit, SAFARI_IPHONE } from "./helpers.mjs";

const runtime = await startRuntime();
try {
  const link = await createLink(runtime, "member", { url: "https://example.org/menu/dinner", alias: "dinner-menu", title: "Dinner menu", tags: ["restaurant"] });
  await visit(runtime, "dinner-menu", { ua: SAFARI_IPHONE, referer: "https://maps.example.com/" });
  await waitForClicks(runtime, "member", "dinner-menu", 1);

  await runtime.restart();

  const after = await json(await api(runtime, "/api/links/dinner-menu", { role: "member" }));
  expect(after.link.id).toBe(link.id);
  expect(after.link.title).toBe("Dinner menu");
  expect(after.link.tags).toEqual(["restaurant"]);
  expect(after.link.clicks).toBe(1);
  const hop = await visit(runtime, "dinner-menu");
  expect(hop.status).toBe(302);
  expect(hop.headers.get("location")).toBe("https://example.org/menu/dinner");

  const ctx = await runtime.context("member");
  const page = await ctx.newPage();
  await page.goto(`/links/${link.id}`);
  await expect(page.getByTestId("edit-title")).toHaveValue("Dinner menu");
  await expect(page.getByTestId("breakdown-referrer")).toContainText("maps.example.com");
  await ctx.close();
} finally {
  await runtime.close();
}
console.log("persistence ok");
