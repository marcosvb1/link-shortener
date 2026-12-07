import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/** People the app has seen, keyed by the Gateway's user id. */
export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const links = sqliteTable(
  "links",
  {
    id: text("id").primaryKey(),
    // The Gateway's user id of the owner; every member query filters by it.
    userId: text("user_id").notNull(),
    alias: text("alias").notNull(),
    // The alias in lowercase: aliases are unique regardless of case.
    aliasKey: text("alias_key").notNull(),
    destination: text("destination").notNull(),
    title: text("title").notNull().default(""),
    // JSON array of the owner's own labels.
    tags: text("tags").notNull().default("[]"),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    expiresAt: integer("expires_at"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("links_alias_key_unique").on(t.aliasKey),
    index("links_user_created_idx").on(t.userId, t.createdAt),
  ],
);

export const clicks = sqliteTable(
  "clicks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    linkId: text("link_id").notNull(),
    // Milliseconds since the epoch, UTC.
    at: integer("at").notNull(),
    referrer: text("referrer").notNull(),
    country: text("country").notNull(),
    language: text("language").notNull(),
    device: text("device").notNull(),
    os: text("os").notNull(),
    browser: text("browser").notNull(),
    // SHA-256 of IP, user agent, link and day; the IP itself is never stored.
    visitor: text("visitor").notNull(),
  },
  (t) => [index("clicks_link_at_idx").on(t.linkId, t.at)],
);
