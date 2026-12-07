// Shared request helpers for the suites. Every call goes through the runtime's Gateway perimeter.
export function api(runtime, path, { role, method = "GET", body, headers = {} } = {}) {
  return runtime.fetch(path, {
    role,
    method,
    headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export async function json(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Expected JSON, got ${response.status}: ${text.slice(0, 300)}`);
  }
}

export async function createLink(runtime, role, body) {
  const response = await api(runtime, "/api/links", { role, method: "POST", body });
  const data = await json(response);
  if (response.status !== 201) throw new Error(`create failed ${response.status}: ${JSON.stringify(data)}`);
  return data.link;
}

/** Polls the API until the link's click counts reach the wanted value (clicks are written after the redirect). */
export async function waitForClicks(runtime, role, alias, wanted) {
  let last;
  for (let i = 0; i < 50; i++) {
    last = await json(await api(runtime, `/api/links/${alias}`, { role }));
    if (last.link?.clicks >= wanted) return last.link;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`clicks for ${alias} stayed at ${JSON.stringify(last)}`);
}

export const FIREFOX_DESKTOP =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0";
export const SAFARI_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
export const CHROME_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36";
export const GOOGLEBOT =
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

export function visit(runtime, alias, { ua, referer, lang, ip, method = "GET" } = {}) {
  const headers = {};
  if (ua) headers["user-agent"] = ua;
  if (referer) headers.referer = referer;
  if (lang) headers["accept-language"] = lang;
  if (ip) headers["cf-connecting-ip"] = ip;
  return runtime.fetch(`/s/${alias}`, { method, headers });
}
