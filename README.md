# Link Shortener

Turn long URLs into short links your team can share, with custom aliases, QR codes and click stats. Short links work for anyone; everything else is for members of your workspace.

Inspired by https://tinyurl.com

Built with [oss.new](https://oss.new) for [EveryApp](https://github.com/every-app/every-app).

## Features

- Shorten a URL to `/s/<alias>` with a random code or your own alias, and copy it.
- Search, filter by tag, sort, edit, rename, turn off, set to expire or delete your links; admins can turn off or delete anyone's.
- See clicks, unique visitors, clicks per day, busiest days and hours, referrers, countries, languages, devices, systems and browsers.
- Preview and download a QR code for any short link as PNG or SVG.
- Shorten up to 100 URLs at once, download the results as CSV, or use the JSON API at `/api/links`.

Left out: accounts and sign-in, which your Gateway handles; custom domains; plans and billing; browser extensions and mobile apps.

## Setup

Needs an EveryApp Gateway. Install with `pnpm everyapp install <repository url>`, or from a checkout:

```sh
pnpm install
pnpm dev            # run locally
pnpm test           # unit tests
pnpm run deploy     # deploy to your Cloudflare account
```

There are no secrets or settings to fill in: the database is created on deploy.

Scripts call the API with a Gateway personal access token, for example `curl -H "Authorization: Bearer $TOKEN" https://<app host>/api/links`. `POST /api/links` takes `{ "url", "alias"?, "title"?, "tags"?, "expiresAt"? }`, or `{ "links": [...], "tags"? }` for up to 100 at once; `GET`, `PATCH` and `DELETE /api/links/<alias>` work on one of your own links.

The `checks/` suites run against a packaged release in the oss.new runtime; the Gateway's real sign-in and a real deployment were not part of them.

## Limitations

- Short links live at `/s/<alias>` on the app's own address; custom domains aren't possible.
- Daily and hourly charts use UTC.
- Country comes from Cloudflare's edge data, so local runs show "unknown".
- Click history is kept until the link is deleted.
