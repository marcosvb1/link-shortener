// What a click records about the visitor, without keeping who they are.

const BOT =
  /bot\b|bot\/|crawl|spider|slurp|facebookexternalhit|embedly|curl\/|wget\/|python-requests|go-http-client|okhttp/i;

export function isBot(userAgent: string): boolean {
  return BOT.test(userAgent);
}

export interface Agent {
  device: "desktop" | "mobile" | "tablet";
  os: string;
  browser: string;
}

export function parseUserAgent(ua: string): Agent {
  const tablet =
    /iPad|Tablet|Kindle|Silk/i.test(ua) ||
    (/Android/i.test(ua) && !/Mobile/i.test(ua));
  const mobile =
    !tablet && /Mobi|iPhone|iPod|Android.*Mobile|Windows Phone/i.test(ua);
  return {
    device: tablet ? "tablet" : mobile ? "mobile" : "desktop",
    os: firstMatch(ua, [
      [/Windows Phone/i, "Windows Phone"],
      [/Windows/i, "Windows"],
      [/iPhone|iPad|iPod|CPU OS/i, "iOS"],
      [/Android/i, "Android"],
      [/CrOS/i, "ChromeOS"],
      [/Mac OS X|Macintosh/i, "macOS"],
      [/Linux/i, "Linux"],
    ]),
    browser: firstMatch(ua, [
      [/Edg(e|A|iOS)?\//i, "Edge"],
      [/OPR\/|Opera/i, "Opera"],
      [/SamsungBrowser/i, "Samsung Internet"],
      [/Firefox\/|FxiOS/i, "Firefox"],
      [/Chrome\/|CriOS/i, "Chrome"],
      [/Safari\//i, "Safari"],
    ]),
  };
}

function firstMatch(ua: string, table: [RegExp, string][]): string {
  return table.find(([pattern]) => pattern.test(ua))?.[1] ?? "Other";
}

/** The referring site's host, or "direct". */
export function referrerHost(referer: string | null): string {
  if (!referer) return "direct";
  try {
    const host = new URL(referer).hostname.toLowerCase();
    return host ? host.replace(/^www\./, "") : "direct";
  } catch {
    return "direct";
  }
}

/** The visitor's first preferred language as its primary subtag ("de" for "de-DE"). */
export function preferredLanguage(acceptLanguage: string | null): string {
  const first = acceptLanguage?.split(",")[0]?.split(";")[0]?.trim();
  if (!first || first === "*") return "unknown";
  return first.split("-")[0]!.toLowerCase().slice(0, 8);
}

export async function visitorHash(parts: string[]): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(parts.join("\n")),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
