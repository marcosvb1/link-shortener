import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { AppNav } from "@/client/components/AppNav";
import { AppShell } from "@/client/components/AppShell";
import { CopyButton } from "@/client/components/CopyButton";
import { EmptyState } from "@/client/components/EmptyState";
import { PageHeader } from "@/client/components/PageHeader";
import { QrCode } from "@/client/components/QrCode";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Button } from "@/client/components/ui/button";
import { Card, CardContent } from "@/client/components/ui/card";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import { bareUrl } from "@/client/lib/format";
import { getRecentLinks, shortenLink } from "@/serverFunctions/links";

export const Route = createFileRoute("/")({
  loader: () => getRecentLinks(),
  head: () => ({ meta: [{ title: "Shorten · Link Shortener" }] }),
  component: ShortenPage,
});

type Created = Awaited<ReturnType<typeof getRecentLinks>>[number];

function ShortenPage() {
  const recent = Route.useLoaderData();
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [alias, setAlias] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const result = await shortenLink({ data: { url, alias: alias.trim() || undefined } });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setCreated(result.value);
      setUrl("");
      setAlias("");
      await router.invalidate();
    } catch {
      setError("That didn't work. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <AppShell nav={<AppNav />} wide>
      <PageHeader title="Shorten a link" />

      <form onSubmit={submit} className="max-w-2xl space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="url">Long URL</Label>
          <Input
            id="url"
            data-testid="url-input"
            type="text"
            inputMode="url"
            autoComplete="off"
            placeholder="https://"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="alias">Alias (optional)</Label>
          <Input
            id="alias"
            data-testid="alias-input"
            autoComplete="off"
            placeholder="spring-launch"
            value={alias}
            onChange={(e) => setAlias(e.target.value)}
          />
        </div>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription data-testid="form-error">{error}</AlertDescription>
          </Alert>
        ) : null}
        <Button type="submit" data-testid="shorten-submit" pending={pending}>
          Shorten
        </Button>
      </form>

      {created ? (
        <Card className="max-w-2xl">
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={created.shortUrl}
                target="_blank"
                rel="noreferrer"
                data-testid="short-url"
                className="min-w-0 truncate text-lg font-medium text-primary hover:underline"
              >
                {created.shortUrl}
              </a>
              <CopyButton value={created.shortUrl} successMessage="Link copied" />
            </div>
            <p className="truncate text-sm text-muted-foreground">{created.destination}</p>
            <QrCode url={created.shortUrl} name={created.alias} />
          </CardContent>
        </Card>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Recent links</h2>
        {recent.length === 0 ? (
          <EmptyState title="No links yet" description="Links you shorten appear here." />
        ) : (
          <ul data-testid="recent-links" className="divide-y divide-border rounded-lg border border-border">
            {recent.map((link) => (
              <li key={link.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <Link
                    to="/links/$id"
                    params={{ id: link.id }}
                    className="block truncate font-medium hover:underline"
                  >
                    {bareUrl(link.shortUrl)}
                  </Link>
                  <div className="truncate text-sm text-muted-foreground">{link.destination}</div>
                </div>
                <CopyButton value={link.shortUrl} successMessage="Link copied" />
              </li>
            ))}
          </ul>
        )}
      </section>
    </AppShell>
  );
}
