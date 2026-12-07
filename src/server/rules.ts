// The rules a short link follows, shared by the pages and the JSON API.

export const ALIAS_PATTERN = /^[A-Za-z0-9_-]{5,50}$/;

/** Words that would read as part of the app rather than someone's link. */
const RESERVED = new Set([
  "admin",
  "about",
  "account",
  "analytics",
  "assets",
  "dashboard",
  "health",
  "links",
  "login",
  "logout",
  "settings",
  "signin",
  "signup",
  "static",
  "support",
]);

export class RuleError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 = 400,
  ) {
    super(message);
  }
}

export const MESSAGES = {
  aliasFormat: "Aliases are 5–50 letters, digits, - or _.",
  aliasReserved: "That alias is reserved.",
  aliasTaken: "That alias is taken.",
  url: "Enter a full http:// or https:// address.",
  selfLink: "That address is already a short link here.",
  expiryPast: "Pick an expiry date in the future.",
  expiryInvalid: "That expiry date isn't a date.",
};

/** The alias as given, or a RuleError. */
export function checkAlias(alias: string): string {
  const trimmed = alias.trim();
  if (!ALIAS_PATTERN.test(trimmed)) throw new RuleError(MESSAGES.aliasFormat);
  if (RESERVED.has(trimmed.toLowerCase()))
    throw new RuleError(MESSAGES.aliasReserved, 409);
  return trimmed;
}

/** A normalised absolute http(s) URL that doesn't point at this app's own short links. */
export function checkDestination(raw: string, appHost: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new RuleError(MESSAGES.url);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:")
    throw new RuleError(MESSAGES.url);
  if (!url.hostname || url.href.length > 4096) throw new RuleError(MESSAGES.url);
  if (
    url.host.toLowerCase() === appHost.toLowerCase() &&
    (url.pathname === "/s" || url.pathname.startsWith("/s/"))
  )
    throw new RuleError(MESSAGES.selfLink);
  return url.href;
}

/** Tags as a clean, de-duplicated list. Accepts a list or a comma-separated string. */
export function cleanTags(input: unknown): string[] {
  const parts = Array.isArray(input)
    ? input
    : typeof input === "string"
      ? input.split(",")
      : [];
  const seen = new Map<string, string>();
  for (const part of parts) {
    if (typeof part !== "string") continue;
    const tag = part.trim().slice(0, 40);
    if (tag && !seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag);
  }
  return [...seen.values()].slice(0, 20);
}

/** Milliseconds, null for "never", or a RuleError. */
export function checkExpiry(
  input: string | null | undefined,
  now: number,
): number | null {
  if (input === null || input === undefined || input === "") return null;
  const at = Date.parse(input);
  if (Number.isNaN(at)) throw new RuleError(MESSAGES.expiryInvalid);
  if (at <= now) throw new RuleError(MESSAGES.expiryPast);
  return at;
}

const CODE_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/** Seven random lowercase letters and digits. */
export function randomCode(): string {
  let code = "";
  while (code.length < 7) {
    // 252 is the largest multiple of 36 below 256: no bias.
    for (const b of crypto.getRandomValues(new Uint8Array(8))) {
      if (b < 252 && code.length < 7) code += CODE_ALPHABET[b % 36];
    }
  }
  return code;
}
