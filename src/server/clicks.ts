import { and, desc, eq, gte, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { clicks, links } from "@/db/schema";
import { hasTag, type Viewer } from "@/server/links";
import {
  isBot,
  parseUserAgent,
  preferredLanguage,
  referrerHost,
  visitorHash,
} from "@/server/useragent";

/** Whether this request is a visit worth counting: a GET from something other than a bot. */
export function countable(request: Request): boolean {
  return request.method === "GET" && !isBot(request.headers.get("user-agent") ?? "");
}

/** Record one visit. Runs after the redirect was sent. */
export async function recordClick(request: Request, linkId: string, now = Date.now()) {
  const ua = request.headers.get("user-agent") ?? "";
  const agent = parseUserAgent(ua);
  const cf = (request as Request & { cf?: { country?: unknown } }).cf;
  const country = typeof cf?.country === "string" && cf.country ? cf.country : "unknown";
  const ip =
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-real-ip") ??
    "";
  const day = new Date(now).toISOString().slice(0, 10);
  await db.insert(clicks).values({
    linkId,
    at: now,
    referrer: referrerHost(request.headers.get("referer")),
    country,
    language: preferredLanguage(request.headers.get("accept-language")),
    device: agent.device,
    os: agent.os,
    browser: agent.browser,
    visitor: await visitorHash([ip, ua, linkId, day]),
  });
}

export const RANGES = [7, 30, 90] as const;
export type RangeDays = (typeof RANGES)[number];

export interface Count {
  label: string;
  count: number;
}

export interface Analytics {
  days: RangeDays;
  total: number;
  unique: number;
  byDay: Count[];
  byWeekday: Count[];
  byHour: Count[];
  breakdowns: Record<"referrer" | "country" | "language" | "device" | "os" | "browser", Count[]>;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_MS = 86_400_000;

/** Clicks of the links the scope selects in the last `days` days (UTC). */
async function summarize(scope: SQL, days: RangeDays, now = Date.now()): Promise<Analytics> {
  const firstDay = Math.floor(now / DAY_MS) * DAY_MS - (days - 1) * DAY_MS;
  const where = and(scope, gte(clicks.at, firstDay));
  const seconds = sql`${clicks.at} / 1000`;
  const group = (expr: SQL, limit?: number) => {
    const label = sql<string>`${expr}`.as("label");
    const q = db
      .select({ label, count: sql<number>`count(*)`.as("n") })
      .from(clicks)
      .where(where)
      .groupBy(sql`label`)
      .orderBy(desc(sql`n`), sql`label`);
    return limit ? q.limit(limit) : q;
  };
  const [totals, byDay, byWeekday, byHour, referrer, country, language, device, os, browser] =
    await db.batch([
      db
        .select({
          total: sql<number>`count(*)`,
          unique: sql<number>`count(distinct ${clicks.visitor})`,
        })
        .from(clicks)
        .where(where),
      group(sql`strftime('%Y-%m-%d', ${seconds}, 'unixepoch')`),
      group(sql`strftime('%w', ${seconds}, 'unixepoch')`),
      group(sql`strftime('%H', ${seconds}, 'unixepoch')`),
      group(sql`${clicks.referrer}`, 10),
      group(sql`${clicks.country}`, 10),
      group(sql`${clicks.language}`, 10),
      group(sql`${clicks.device}`, 10),
      group(sql`${clicks.os}`, 10),
      group(sql`${clicks.browser}`, 10),
    ]);
  const dayCounts = new Map(byDay.map((r) => [r.label, Number(r.count)]));
  const weekdayCounts = new Map(byWeekday.map((r) => [r.label, Number(r.count)]));
  const hourCounts = new Map(byHour.map((r) => [r.label, Number(r.count)]));
  const asCounts = (rows: { label: string; count: number }[]) =>
    rows.map((r) => ({ label: r.label, count: Number(r.count) }));
  return {
    days,
    total: Number(totals[0]?.total ?? 0),
    unique: Number(totals[0]?.unique ?? 0),
    byDay: Array.from({ length: days }, (_, i) => {
      const label = new Date(firstDay + i * DAY_MS).toISOString().slice(0, 10);
      return { label, count: dayCounts.get(label) ?? 0 };
    }),
    // Monday first.
    byWeekday: [1, 2, 3, 4, 5, 6, 0].map((d) => ({
      label: WEEKDAYS[d]!,
      count: weekdayCounts.get(String(d)) ?? 0,
    })),
    byHour: Array.from({ length: 24 }, (_, h) => {
      const label = String(h).padStart(2, "0");
      return { label, count: hourCounts.get(label) ?? 0 };
    }),
    breakdowns: {
      referrer: asCounts(referrer),
      country: asCounts(country),
      language: asCounts(language),
      device: asCounts(device),
      os: asCounts(os),
      browser: asCounts(browser),
    },
  };
}

/** One link's analytics. The caller has already checked the viewer may see the link. */
export function linkAnalytics(linkId: string, days: RangeDays) {
  return summarize(eq(clicks.linkId, linkId), days);
}

function ownLinks(viewer: Viewer, tag?: string): SQL {
  const filters: SQL[] = [eq(links.userId, viewer.id)];
  if (tag) filters.push(hasTag(tag));
  return sql`${clicks.linkId} in (select ${links.id} from ${links} where ${and(...filters)})`;
}

/** Totals across the viewer's own links, and the busiest of them. */
export async function overview(viewer: Viewer, days: RangeDays, tag?: string) {
  const scope = ownLinks(viewer, tag);
  const summary = await summarize(scope, days);
  const now = Date.now();
  const firstDay = Math.floor(now / DAY_MS) * DAY_MS - (days - 1) * DAY_MS;
  const top = await db
    .select({
      id: links.id,
      alias: links.alias,
      title: links.title,
      destination: links.destination,
      count: sql<number>`count(*)`.as("n"),
    })
    .from(clicks)
    .innerJoin(links, eq(links.id, clicks.linkId))
    .where(and(scope, gte(clicks.at, firstDay)))
    .groupBy(links.id)
    .orderBy(desc(sql`n`), links.aliasKey)
    .limit(10);
  return { ...summary, topLinks: top.map((t) => ({ ...t, count: Number(t.count) })) };
}
