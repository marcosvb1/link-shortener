import { startRuntime, expect } from "/home/user/oss-new/control/runtime/index.mjs";
import { api, json, createLink, waitForClicks, visit, FIREFOX_DESKTOP, SAFARI_IPHONE, CHROME_MAC, GOOGLEBOT } from "./helpers.mjs";

const runtime = await startRuntime();
const host = runtime.hostname;
try {
  // ---------- F001: shortening rules through the API ----------
  const random = await createLink(runtime, "member", { url: "https://example.org/guides/getting-started?ref=newsletter" });
  expect(random.alias).toMatch(/^[a-z0-9]{7}$/);
  const shortUrl = new URL(random.shortUrl);
  expect(shortUrl.hostname).toBe(host);
  expect(shortUrl.pathname).toBe(`/s/${random.alias}`);

  const custom = await createLink(runtime, "member", { url: "https://shop.example.com/spring/catalog", alias: "Spring-Sale_2026" });
  expect(custom.alias).toBe("Spring-Sale_2026");

  const taken = await api(runtime, "/api/links", { role: "owner", method: "POST", body: { url: "https://example.net/", alias: "spring-sale_2026" } });
  expect(taken.status).toBe(409);
  expect((await json(taken)).error).toMatch(/taken/i);

  for (const alias of ["abcd", "has space", "x".repeat(51), "bad!alias"]) {
    const res = await api(runtime, "/api/links", { role: "member", method: "POST", body: { url: "https://example.net/", alias } });
    expect(res.status, alias).toBe(400);
    expect((await json(res)).error).toBeTruthy();
  }
  const reserved = await api(runtime, "/api/links", { role: "member", method: "POST", body: { url: "https://example.net/", alias: "settings" } });
  expect(reserved.status).toBeGreaterThanOrEqual(400);
  expect(reserved.status).toBeLessThan(500);
  expect((await json(reserved)).error).toMatch(/reserved/i);

  for (const url of ["ftp://example.org/file", "not a url", "example.org/no-scheme", `http://${host}/s/${random.alias}`, `https://${host}/s/anything`]) {
    const res = await api(runtime, "/api/links", { role: "member", method: "POST", body: { url } });
    expect(res.status, url).toBe(400);
    expect((await json(res)).error).toBeTruthy();
  }

  // Redirects: 302, 404 and 410
  const hop = await visit(runtime, custom.alias.toLowerCase());
  expect(hop.status).toBe(302);
  expect(hop.headers.get("location")).toBe("https://shop.example.com/spring/catalog");
  const missing = await visit(runtime, "nothing-here-123");
  expect(missing.status).toBe(404);
  expect(await missing.text()).toContain("No link here");

  // ---------- F002: editing, renaming, toggling, expiry, deleting (API) ----------
  const edited = await json(await api(runtime, `/api/links/${custom.alias}`, { role: "member", method: "PATCH",
    body: { url: "https://shop.example.com/summer/catalog", title: "Summer catalogue", tags: ["campaign", "email"] } }));
  expect(edited.link.destination).toBe("https://shop.example.com/summer/catalog");
  expect(edited.link.tags).toEqual(["campaign", "email"]);
  expect((await visit(runtime, custom.alias)).headers.get("location")).toBe("https://shop.example.com/summer/catalog");

  const renamed = await api(runtime, `/api/links/${custom.alias}`, { role: "member", method: "PATCH", body: { alias: "summer-sale" } });
  expect(renamed.status).toBe(200);
  expect((await visit(runtime, custom.alias)).status).toBe(404);
  expect((await visit(runtime, "summer-sale")).status).toBe(302);
  const renameClash = await api(runtime, "/api/links/summer-sale", { role: "member", method: "PATCH", body: { alias: random.alias.toUpperCase() } });
  expect(renameClash.status).toBe(409);

  await api(runtime, "/api/links/summer-sale", { role: "member", method: "PATCH", body: { enabled: false } });
  const off = await visit(runtime, "summer-sale");
  expect(off.status).toBe(410);
  expect(await off.text()).toContain("no longer available");
  await api(runtime, "/api/links/summer-sale", { role: "member", method: "PATCH", body: { enabled: true } });
  expect((await visit(runtime, "summer-sale")).status).toBe(302);

  const pastExpiry = await api(runtime, "/api/links/summer-sale", { role: "member", method: "PATCH", body: { expiresAt: "2020-01-01T00:00:00Z" } });
  expect(pastExpiry.status).toBe(400);
  const future = new Date(Date.now() + 86400000).toISOString();
  const withExpiry = await json(await api(runtime, "/api/links/summer-sale", { role: "member", method: "PATCH", body: { expiresAt: future } }));
  expect(new Date(withExpiry.link.expiresAt).getTime()).toBe(new Date(future).getTime());
  expect((await visit(runtime, "summer-sale")).status).toBe(302);
  await (await runtime.database()).prepare("UPDATE links SET expires_at = ? WHERE alias_key = ?").bind(Date.now() - 1000, "summer-sale").run();
  const expired = await visit(runtime, "summer-sale");
  expect(expired.status).toBe(410);
  expect(await expired.text()).toContain("no longer available");
  const cleared = await json(await api(runtime, "/api/links/summer-sale", { role: "member", method: "PATCH", body: { expiresAt: null } }));
  expect(cleared.link.expiresAt).toBeNull();
  expect((await visit(runtime, "summer-sale")).status).toBe(302);

  // ---------- F003: click recording ----------
  const tracked = await createLink(runtime, "member", { url: "https://example.org/pricing", alias: "pricing-page" });
  expect((await visit(runtime, "pricing-page", { ua: FIREFOX_DESKTOP, referer: "https://news.example.org/story/42", lang: "de-DE,de;q=0.9", ip: "203.0.113.7" })).status).toBe(302);
  await visit(runtime, "pricing-page", { ua: FIREFOX_DESKTOP, referer: "https://news.example.org/other", lang: "de-DE", ip: "203.0.113.7" });
  await visit(runtime, "pricing-page", { ua: SAFARI_IPHONE, lang: "fr-FR", ip: "198.51.100.4" });
  expect((await visit(runtime, "pricing-page", { ua: GOOGLEBOT })).status).toBe(302);
  expect((await visit(runtime, "pricing-page", { ua: CHROME_MAC, method: "HEAD" })).status).toBe(302);
  const counted = await waitForClicks(runtime, "member", "pricing-page", 3);
  await new Promise((r) => setTimeout(r, 300));
  const settled = (await json(await api(runtime, "/api/links/pricing-page", { role: "member" }))).link;
  expect(settled.clicks).toBe(3);
  expect(settled.uniqueClicks).toBe(2);
  const rows = (await (await runtime.database()).prepare("SELECT * FROM clicks WHERE link_id = ?").bind(tracked.id).all()).results;
  expect(rows.length).toBe(3);
  const stored = JSON.stringify(rows);
  expect(stored).not.toContain("203.0.113.7");
  expect(stored).toContain("news.example.org");
  expect(stored).toContain("direct");
  expect(stored).toContain("Firefox");
  expect(stored).toContain("Safari");
  expect(stored).toContain("iOS");
  expect(stored).toContain("mobile");
  expect(stored).toMatch(/"de"|"de-DE"/);
  for (const row of rows) expect(String(row.visitor)).toMatch(/^[0-9a-f]{64}$/);
  expect(counted.clicks).toBeGreaterThanOrEqual(3);

  // Deleting a link removes its click history
  const doomed = await createLink(runtime, "member", { url: "https://example.org/old-offer", alias: "old-offer" });
  await visit(runtime, "old-offer", { ua: CHROME_MAC });
  await waitForClicks(runtime, "member", "old-offer", 1);
  expect((await api(runtime, "/api/links/old-offer", { role: "member", method: "DELETE" })).status).toBe(204);
  expect((await visit(runtime, "old-offer")).status).toBe(404);
  const left = await (await runtime.database()).prepare("SELECT count(*) AS n FROM clicks WHERE link_id = ?").bind(doomed.id).first();
  expect(left.n).toBe(0);

  // ---------- F005: API list, many, errors ----------
  const many = await api(runtime, "/api/links", { role: "member", method: "POST",
    body: { links: [{ url: "https://example.org/a" }, { url: "nope" }, { url: "https://example.org/b", alias: "pricing-page" }], tags: ["batch"] } });
  expect(many.status).toBe(201);
  const manyBody = await json(many);
  expect(manyBody.results).toHaveLength(3);
  expect(manyBody.results[0].link.tags).toEqual(["batch"]);
  expect(manyBody.results[1].error).toBeTruthy();
  expect(manyBody.results[2].error).toMatch(/taken/i);
  const listed = await json(await api(runtime, "/api/links", { role: "member" }));
  const listedAliases = listed.links.map((l) => l.alias);
  expect(listedAliases).toContain("pricing-page");
  expect(listedAliases).toContain(manyBody.results[0].link.alias);
  const unknown = await api(runtime, "/api/links/does-not-exist", { role: "member" });
  expect(unknown.status).toBe(404);
  expect((await json(unknown)).error).toBeTruthy();
  const badJson = await runtime.fetch("/api/links", { role: "member", method: "POST", headers: { "content-type": "application/json" }, body: "{" });
  expect(badJson.status).toBe(400);

  // Clicks for the browser journey's analytics, written as real visits
  const docs = await createLink(runtime, "owner", { url: "https://docs.example.com/handbook/onboarding", alias: "team-handbook", title: "Team handbook", tags: ["internal"] });
  const visits = [
    { ua: FIREFOX_DESKTOP, referer: "https://chat.example.com/c/1", lang: "en-GB", ip: "192.0.2.10" },
    { ua: SAFARI_IPHONE, referer: "https://mail.example.net/", lang: "en-US", ip: "192.0.2.11" },
    { ua: CHROME_MAC, lang: "nl-NL", ip: "192.0.2.12" },
    { ua: CHROME_MAC, referer: "https://chat.example.com/c/2", lang: "en-US", ip: "192.0.2.13" },
    { ua: FIREFOX_DESKTOP, referer: "https://chat.example.com/c/3", lang: "en-GB", ip: "192.0.2.14" },
  ];
  for (const v of visits) await visit(runtime, "team-handbook", v);
  await waitForClicks(runtime, "owner", "team-handbook", 5);
  for (let i = 0; i < 22; i++) await createLink(runtime, "owner", { url: `https://example.org/release-notes/v${i + 1}`, tags: ["release"] });

  // ---------- Browser journey (owner) ----------
  const context = await runtime.context("owner");
  const page = await context.newPage();
  await page.goto("/");
  await runtime.assertBackLink(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // F001 + F004 in the form
  await page.getByTestId("url-input").fill("https://events.example.com/2026/autumn-meetup/agenda");
  await page.getByTestId("alias-input").fill("autumn-meetup");
  await page.getByTestId("shorten-submit").click();
  await expect(page.getByTestId("short-url")).toHaveText(`${new URL(random.shortUrl).origin}/s/autumn-meetup`);
  await expect(page.getByTestId("qr-preview")).toBeVisible();
  const [png] = await Promise.all([page.waitForEvent("download"), page.getByTestId("download-png").first().click()]);
  expect(png.suggestedFilename()).toBe("autumn-meetup.png");
  const [svg] = await Promise.all([page.waitForEvent("download"), page.getByTestId("download-svg").first().click()]);
  expect(svg.suggestedFilename()).toBe("autumn-meetup.svg");
  await expect(page.getByTestId("recent-links")).toContainText("autumn-meetup");

  // A taken alias shows a message
  await page.getByTestId("url-input").fill("https://events.example.com/other");
  await page.getByTestId("alias-input").fill("AUTUMN-MEETUP");
  await page.getByTestId("shorten-submit").click();
  await expect(page.getByTestId("form-error")).toContainText(/taken/i);
  await page.getByTestId("url-input").fill("ftp://example.org/x");
  await page.getByTestId("alias-input").fill("");
  await page.getByTestId("shorten-submit").click();
  await expect(page.getByTestId("form-error")).toContainText(/http/i);

  // F005 bulk
  await page.getByRole("link", { name: "Bulk", exact: true }).click();
  await page.getByTestId("bulk-urls").fill(
    "https://blog.example.com/posts/quarterly-roadmap\nnot-a-link\nhttps://blog.example.com/posts/hiring-update",
  );
  await page.getByTestId("bulk-tag").fill("blog");
  await page.getByTestId("bulk-submit").click();
  await expect(page.getByTestId("bulk-row")).toHaveCount(3);
  await expect(page.getByTestId("bulk-row").nth(0)).toContainText(`/s/`);
  await expect(page.getByTestId("bulk-row").nth(1)).toContainText(/http/i);
  await expect(page.getByTestId("bulk-row").nth(2)).toContainText(`/s/`);
  const [csv] = await Promise.all([page.waitForEvent("download"), page.getByTestId("download-csv").click()]);
  expect(csv.suggestedFilename()).toMatch(/\.csv$/);
  const tooMany = Array.from({ length: 101 }, (_, i) => `https://example.org/${i}`).join("\n");
  await page.getByTestId("bulk-urls").fill(tooMany);
  await page.getByTestId("bulk-submit").click();
  await expect(page.getByTestId("form-error")).toContainText("100");

  // F002 dashboard: search, tag filter, sort, pagination
  await page.getByRole("link", { name: "Links", exact: true }).click();
  await expect(page.getByTestId("link-row").first()).toBeVisible();
  await expect(page.getByTestId("link-row")).toHaveCount(20);
  await page.getByRole("button", { name: "Next page" }).click();
  // 26 links: the handbook, 22 release notes, the meetup and two blog posts
  await expect(page.getByTestId("link-row")).toHaveCount(6);
  await page.getByTestId("links-search").fill("handbook");
  await expect(page.getByTestId("link-row")).toHaveCount(1);
  await expect(page.getByTestId("link-row")).toContainText("team-handbook");
  await page.getByTestId("links-search").fill("");
  await page.getByTestId("tag-filter").click();
  await page.getByRole("option", { name: "blog" }).click();
  await expect(page.getByTestId("link-row")).toHaveCount(2);
  await page.getByTestId("tag-filter").click();
  await page.getByRole("option", { name: "All tags" }).click();
  await page.getByRole("button", { name: "Sort by Clicks" }).click();
  await expect(page.getByTestId("link-row").first()).toContainText("team-handbook");
  // The owner doesn't see members' links unless they ask for everyone's
  await expect(page.getByText("pricing-page")).toHaveCount(0);

  // F002 edit on the link page
  await page.getByTestId("links-search").fill("autumn");
  await expect(page.getByTestId("link-row")).toHaveCount(1);
  await expect(page.getByTestId("link-row")).toContainText("autumn-meetup");
  await page.getByTestId("link-row").first().getByRole("link").first().click();
  await expect(page.getByTestId("edit-destination")).toHaveValue("https://events.example.com/2026/autumn-meetup/agenda");
  await page.getByTestId("edit-title").fill("Autumn meetup agenda");
  await page.getByTestId("edit-tags").fill("events, community");
  await page.getByTestId("save-link").click();
  await expect(page.getByText("Saved")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("edit-title")).toHaveValue("Autumn meetup agenda");
  await expect(page.getByTestId("edit-tags")).toHaveValue("events, community");
  await expect(page.getByTestId("qr-preview")).toBeVisible();
  await page.getByTestId("enabled-switch").click();
  await expect(page.getByTestId("enabled-switch")).not.toBeChecked();
  expect((await visit(runtime, "autumn-meetup")).status).toBe(410);
  await page.getByTestId("enabled-switch").click();
  await expect(page.getByTestId("enabled-switch")).toBeChecked();
  expect((await visit(runtime, "autumn-meetup")).status).toBe(302);

  // F002 delete with confirmation
  await page.goto("/links?q=quarterly-roadmap");
  await expect(page.getByTestId("link-row")).toHaveCount(1);
  await page.getByTestId("link-row").first().getByRole("link").first().click();
  await page.getByTestId("delete-link").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page).toHaveURL(/\/links\/?(\?.*)?$/);
  await page.goto("/links?q=quarterly-roadmap");
  await expect(page.getByTestId("link-row")).toHaveCount(0);

  // F003 overview
  await page.goto("/analytics");
  // Five handbook visits plus the meetup check after it was turned back on
  await expect(page.getByTestId("overview-total")).toHaveText("6");
  await expect(page.getByTestId("top-links")).toContainText("team-handbook");
  await page.getByTestId("tag-filter").click();
  await page.getByRole("option", { name: "release" }).click();
  await expect(page.getByTestId("overview-total")).toHaveText("0");

  // F003 per-link page, ending on the analytics for the screenshot
  await page.goto(`/links/${docs.id}`);
  await expect(page.getByTestId("total-clicks")).toHaveText("5");
  await expect(page.getByTestId("unique-clicks")).toHaveText("5");
  await page.getByRole("button", { name: "90 days" }).click();
  await expect(page).toHaveURL(/days=90/);
  await expect(page.getByRole("button", { name: "90 days" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("clicks-by-day").getByRole("listitem")).toHaveCount(90);
  await expect(page.getByTestId("breakdown-referrer")).toContainText("chat.example.com");
  await expect(page.getByTestId("breakdown-referrer")).toContainText("direct");
  await expect(page.getByTestId("breakdown-browser")).toContainText("Firefox");
  await expect(page.getByTestId("breakdown-os")).toContainText("iOS");
  await expect(page.getByTestId("breakdown-device")).toContainText("mobile");
  await expect(page.getByTestId("breakdown-language")).toContainText("en");
  await expect(page.getByTestId("breakdown-country")).toBeVisible();
  await expect(page.getByTestId("clicks-by-day")).toBeVisible();
  await expect(page.getByTestId("busiest-weekdays")).toBeVisible();
  await expect(page.getByTestId("busiest-hours")).toBeVisible();
  await page.getByRole("button", { name: "7 days" }).click();
  await expect(page.getByTestId("clicks-by-day").getByRole("listitem")).toHaveCount(7);
  await page.getByRole("heading", { name: "Clicks", exact: true }).evaluate((el) => el.scrollIntoView({ block: "start" }));
  await runtime.screenshot(page);
  await context.close();

  // ---------- Phone-sized smoke ----------
  const phone = await runtime.context("member", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const small = await phone.newPage();
  await small.goto("/");
  await small.getByTestId("url-input").fill("https://example.org/menu/lunch");
  await small.getByTestId("shorten-submit").click();
  await expect(small.getByTestId("short-url")).toContainText("/s/");
  await expect(small.getByTestId("qr-preview")).toBeVisible();
  const width = await small.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(390);
  await small.goto("/links");
  await expect(small.getByTestId("link-row").first()).toBeVisible();
  await phone.close();
} finally {
  await runtime.close();
}
console.log("behavior ok");
