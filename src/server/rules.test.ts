import { describe, expect, it } from "vitest";
import { RuleError, checkAlias, checkDestination, checkExpiry, cleanTags, randomCode } from "./rules";
import { isBot, parseUserAgent, preferredLanguage, referrerHost, visitorHash } from "./useragent";

describe("aliases", () => {
  it("accepts 5-50 letters, digits, - and _", () => {
    expect(checkAlias("Spring-Sale_2026")).toBe("Spring-Sale_2026");
    expect(checkAlias("a".repeat(50))).toHaveLength(50);
  });
  it("refuses short, long, odd and reserved aliases", () => {
    for (const bad of ["abcd", "a".repeat(51), "has space", "bad!x", "ünïcode"])
      expect(() => checkAlias(bad)).toThrow(RuleError);
    expect(() => checkAlias("Settings")).toThrow(/reserved/);
  });
  it("makes 7-character codes", () => {
    for (let i = 0; i < 50; i++) expect(randomCode()).toMatch(/^[a-z0-9]{7}$/);
  });
});

describe("destinations", () => {
  it("needs an absolute http(s) URL", () => {
    expect(checkDestination(" https://example.org/a?b=1 ", "app.test")).toBe("https://example.org/a?b=1");
    for (const bad of ["example.org", "ftp://example.org", "javascript:alert(1)", "mailto:a@b.c"])
      expect(() => checkDestination(bad, "app.test")).toThrow(RuleError);
  });
  it("refuses the app's own short links", () => {
    expect(() => checkDestination("https://app.test/s/abcde", "app.test")).toThrow(/already a short link/);
    expect(checkDestination("https://app.test/links", "app.test")).toBe("https://app.test/links");
  });
});

describe("tags and expiry", () => {
  it("cleans tags", () => {
    expect(cleanTags(" a, b ,A,, c")).toEqual(["a", "b", "c"]);
    expect(cleanTags(["x", 3, "y"])).toEqual(["x", "y"]);
  });
  it("needs a future date", () => {
    expect(checkExpiry(null, 0)).toBeNull();
    expect(checkExpiry("2030-01-01T00:00:00Z", 0)).toBe(Date.parse("2030-01-01T00:00:00Z"));
    expect(() => checkExpiry("2020-01-01", Date.now())).toThrow(RuleError);
    expect(() => checkExpiry("soon", 0)).toThrow(RuleError);
  });
});

describe("visitors", () => {
  it("parses user agents", () => {
    expect(parseUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"))
      .toEqual({ device: "mobile", os: "iOS", browser: "Safari" });
    expect(parseUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36 Edg/129.0"))
      .toEqual({ device: "desktop", os: "Windows", browser: "Edge" });
  });
  it("spots bots", () => {
    expect(isBot("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
    expect(isBot("Mozilla/5.0 (Macintosh) Firefox/128.0")).toBe(false);
  });
  it("reads referrer and language", () => {
    expect(referrerHost("https://www.news.example.org/x")).toBe("news.example.org");
    expect(referrerHost(null)).toBe("direct");
    expect(preferredLanguage("de-DE,de;q=0.9")).toBe("de");
  });
  it("hashes visitors", async () => {
    expect(await visitorHash(["1.2.3.4", "ua", "id", "2026-01-01"])).toMatch(/^[0-9a-f]{64}$/);
  });
});
