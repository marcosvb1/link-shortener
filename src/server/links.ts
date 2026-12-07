import { and, asc, count, desc, eq, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { clicks, links, users } from "@/db/schema";
import {
  MESSAGES,
  RuleError,
  checkAlias,
  checkDestination,
  checkExpiry,
  cleanTags,
  randomCode,
} from "@/server/rules";

/** Who is asking: the Gateway's user id and whether they administer the workspace. */
export interface Viewer {
  id: string;
  admin: boolean;
}

export interface LinkView {
  id: string;
  alias: string;
  shortUrl: string;
  destination: string;
  title: string;
  tags: string[];
  enabled: boolean;
  status: "active" | "disabled" | "expired";
  expiresAt: string | null;
  createdAt: string;
  clicks: number;
  uniqueClicks: number;
  ownedByViewer: boolean;
  ownerEmail: string | null;
}

export interface CreateInput {
  url: string;
  alias?: string | null;
  title?: string | null;
  tags?: unknown;
  expiresAt?: string | null;
}

export interface UpdateInput {
  url?: string;
  alias?: string;
  title?: string;
  tags?: unknown;
  expiresAt?: string | null;
  enabled?: boolean;
}

/** Create the user's record on first sight; keep the email current. */
export async function ensureUser(user: { id: string; email: string }) {
  await db
    .insert(users)
    .values({ id: user.id, email: user.email, createdAt: Date.now() })
    .onConflictDoUpdate({ target: users.id, set: { email: user.email } });
}

const clickCount = sql<number>`(select count(*) from ${clicks} where ${clicks.linkId} = ${links.id})`;
const uniqueCount = sql<number>`(select count(distinct ${clicks.visitor}) from ${clicks} where ${clicks.linkId} = ${links.id})`;

const selected = {
  id: links.id,
  userId: links.userId,
  alias: links.alias,
  destination: links.destination,
  title: links.title,
  tags: links.tags,
  enabled: links.enabled,
  expiresAt: links.expiresAt,
  createdAt: links.createdAt,
  clicks: clickCount,
  uniqueClicks: uniqueCount,
  ownerEmail: users.email,
};

type Row = {
  id: string;
  userId: string;
  alias: string;
  destination: string;
  title: string;
  tags: string;
  enabled: boolean;
  expiresAt: number | null;
  createdAt: number;
  clicks: number;
  uniqueClicks: number;
  ownerEmail: string | null;
};

function view(row: Row, viewer: Viewer, origin: string, now = Date.now()): LinkView {
  const expired = row.expiresAt !== null && row.expiresAt <= now;
  return {
    id: row.id,
    alias: row.alias,
    shortUrl: `${origin}/s/${row.alias}`,
    destination: row.destination,
    title: row.title,
    tags: parseTags(row.tags),
    enabled: row.enabled,
    status: !row.enabled ? "disabled" : expired ? "expired" : "active",
    expiresAt: row.expiresAt === null ? null : new Date(row.expiresAt).toISOString(),
    createdAt: new Date(row.createdAt).toISOString(),
    clicks: Number(row.clicks),
    uniqueClicks: Number(row.uniqueClicks),
    ownedByViewer: row.userId === viewer.id,
    ownerEmail: row.ownerEmail,
  };
}

function parseTags(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((t) => typeof t === "string") : [];
  } catch {
    return [];
  }
}

function baseQuery() {
  return db.select(selected).from(links).leftJoin(users, eq(users.id, links.userId));
}

async function aliasFree(alias: string, exceptId?: string): Promise<boolean> {
  const [row] = await db
    .select({ id: links.id })
    .from(links)
    .where(eq(links.aliasKey, alias.toLowerCase()));
  return !row || row.id === exceptId;
}

function isUniqueViolation(error: unknown): boolean {
  const text = String((error as { cause?: unknown })?.cause ?? "") + String(error);
  return /UNIQUE constraint failed/i.test(text);
}

export async function createLink(
  viewer: Viewer,
  input: CreateInput,
  origin: string,
): Promise<LinkView> {
  const host = new URL(origin).host;
  const destination = checkDestination(String(input.url ?? ""), host);
  const now = Date.now();
  const expiresAt = checkExpiry(input.expiresAt, now);
  const tags = cleanTags(input.tags);
  const title = String(input.title ?? "").trim().slice(0, 200);
  const custom = input.alias ? String(input.alias).trim() : "";
  if (custom) {
    checkAlias(custom);
    if (!(await aliasFree(custom))) throw new RuleError(MESSAGES.aliasTaken, 409);
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const alias = custom || randomCode();
    const id = crypto.randomUUID();
    try {
      await db.insert(links).values({
        id,
        userId: viewer.id,
        alias,
        aliasKey: alias.toLowerCase(),
        destination,
        title,
        tags: JSON.stringify(tags),
        enabled: true,
        expiresAt,
        createdAt: now,
        updatedAt: now,
      });
      return (await getLink(viewer, id, origin))!;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      if (custom) throw new RuleError(MESSAGES.aliasTaken, 409);
    }
  }
  throw new Error("Couldn't find a free short code");
}

export type SortKey = "alias" | "destination" | "clicks" | "created" | "expires";

export interface ListOptions {
  q?: string;
  tag?: string;
  sort?: SortKey;
  dir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
  /** "all" shows every member's links, for admins only. */
  scope?: "mine" | "all";
}

function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function listLinks(viewer: Viewer, options: ListOptions, origin: string) {
  const all = options.scope === "all" && viewer.admin;
  const filters: SQL[] = [];
  if (!all) filters.push(eq(links.userId, viewer.id));
  const q = options.q?.trim();
  if (q) {
    const pattern = `%${escapeLike(q)}%`;
    filters.push(
      or(
        sql`${links.alias} like ${pattern} escape '\\'`,
        sql`${links.destination} like ${pattern} escape '\\'`,
        sql`${links.title} like ${pattern} escape '\\'`,
      )!,
    );
  }
  if (options.tag) {
    filters.push(
hasTag(options.tag));
  }
  const where = filters.length ? and(...filters) : undefined;
  const direction = options.dir === "asc" ? asc : desc;
  const column = {
    alias: links.aliasKey,
    destination: links.destination,
    clicks: clickCount,
    created: links.createdAt,
    expires: links.expiresAt,
  }[options.sort ?? "created"];
  const pageSize = Math.min(Math.max(options.pageSize ?? 20, 1), 100);
  const page = Math.max(options.page ?? 1, 1);
  const [rows, [total]] = await Promise.all([
    baseQuery()
      .where(where)
      .orderBy(direction(column), desc(links.createdAt), asc(links.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ n: count() }).from(links).where(where),
  ]);
  return {
    links: rows.map((row) => view(row, viewer, origin)),
    total: total?.n ?? 0,
    page,
    pageSize,
    showingAll: all,
  };
}

/** Every link of the user, newest first (the JSON API's list). */
export async function allOwnLinks(viewer: Viewer, origin: string) {
  const rows = await baseQuery()
    .where(eq(links.userId, viewer.id))
    .orderBy(desc(links.createdAt), asc(links.id));
  return rows.map((row) => view(row, viewer, origin));
}

export async function recentLinks(viewer: Viewer, origin: string, limit = 5) {
  const rows = await baseQuery()
    .where(eq(links.userId, viewer.id))
    .orderBy(desc(links.createdAt), asc(links.id))
    .limit(limit);
  return rows.map((row) => view(row, viewer, origin));
}

/** The user's own tags, for the filters. */
export async function ownTags(viewer: Viewer): Promise<string[]> {
  const rows = await db.all<{ tag: string }>(
    sql`select distinct json_each.value as tag from ${links}, json_each(${links.tags}) where ${links.userId} = ${viewer.id} order by lower(json_each.value)`,
  );
  return rows.map((r) => r.tag);
}

/** A link its owner, or an admin, may see; null otherwise. */
export async function getLink(viewer: Viewer, id: string, origin: string) {
  const [row] = await baseQuery().where(
    viewer.admin ? eq(links.id, id) : and(eq(links.id, id), eq(links.userId, viewer.id)),
  );
  return row ? view(row, viewer, origin) : null;
}

/** One of the user's own links by alias (any case); null otherwise. */
export async function getOwnLinkByAlias(viewer: Viewer, alias: string, origin: string) {
  const [row] = await baseQuery().where(
    and(eq(links.aliasKey, alias.toLowerCase()), eq(links.userId, viewer.id)),
  );
  return row ? view(row, viewer, origin) : null;
}

/**
 * Change a link. The owner may change anything; an admin may only turn
 * someone else's link on or off. Null when the viewer may not touch it.
 */
export async function updateLink(
  viewer: Viewer,
  id: string,
  change: UpdateInput,
  origin: string,
): Promise<LinkView | null> {
  const current = await getLink(viewer, id, origin);
  if (!current) return null;
  const editsContent =
    change.url !== undefined ||
    change.alias !== undefined ||
    change.title !== undefined ||
    change.tags !== undefined ||
    change.expiresAt !== undefined;
  if (!current.ownedByViewer && editsContent) return null;
  const now = Date.now();
  const set: Partial<typeof links.$inferInsert> = { updatedAt: now };
  if (change.url !== undefined)
    set.destination = checkDestination(String(change.url), new URL(origin).host);
  if (change.title !== undefined) set.title = String(change.title).trim().slice(0, 200);
  if (change.tags !== undefined) set.tags = JSON.stringify(cleanTags(change.tags));
  if (change.expiresAt !== undefined) set.expiresAt = checkExpiry(change.expiresAt, now);
  if (change.enabled !== undefined) set.enabled = Boolean(change.enabled);
  if (change.alias !== undefined && change.alias !== current.alias) {
    const alias = checkAlias(String(change.alias));
    if (!(await aliasFree(alias, id))) throw new RuleError(MESSAGES.aliasTaken, 409);
    set.alias = alias;
    set.aliasKey = alias.toLowerCase();
  }
  try {
    await db.update(links).set(set).where(eq(links.id, id));
  } catch (error) {
    if (isUniqueViolation(error)) throw new RuleError(MESSAGES.aliasTaken, 409);
    throw error;
  }
  return getLink(viewer, id, origin);
}

/** Delete a link and its click history. The owner or an admin; false otherwise. */
export async function deleteLink(viewer: Viewer, id: string): Promise<boolean> {
  const [row] = await db
    .select({ id: links.id })
    .from(links)
    .where(viewer.admin ? eq(links.id, id) : and(eq(links.id, id), eq(links.userId, viewer.id)));
  if (!row) return false;
  await db.batch([
    db.delete(clicks).where(eq(clicks.linkId, id)),
    db.delete(links).where(eq(links.id, id)),
  ]);
  return true;
}

/** What /s/<alias> needs; anyone may reach it, so it returns nothing else. */
export async function resolveAlias(alias: string) {
  const [row] = await db
    .select({
      id: links.id,
      destination: links.destination,
      enabled: links.enabled,
      expiresAt: links.expiresAt,
    })
    .from(links)
    .where(eq(links.aliasKey, alias.toLowerCase()));
  return row ?? null;
}

/** The filter for links carrying a tag (any case). */
export function hasTag(tag: string): SQL {
  return sql`exists (select 1 from json_each(${links.tags}) where lower(json_each.value) = lower(${tag}))`;
}
