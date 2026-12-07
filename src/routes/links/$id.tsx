import { Link, createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { ChevronLeft, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { Breakdowns, RangePicker, TimeCharts } from "@/client/components/AnalyticsPanels";
import { AppNav } from "@/client/components/AppNav";
import { AppShell } from "@/client/components/AppShell";
import { Stat } from "@/client/components/Charts";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { CopyButton } from "@/client/components/CopyButton";
import { EmptyState } from "@/client/components/EmptyState";
import { PageHeader } from "@/client/components/PageHeader";
import { QrCode } from "@/client/components/QrCode";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/client/components/ui/card";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import { Switch } from "@/client/components/ui/switch";
import { fromLocalInput, toLocalInput } from "@/client/lib/format";
import { deleteLink, getLinkPage, updateLink } from "@/serverFunctions/links";

export const Route = createFileRoute("/links/$id")({
  validateSearch: z.object({
    days: z.union([z.literal(7), z.literal(30), z.literal(90)]).optional().catch(undefined),
  }),
  loaderDeps: ({ search }) => ({ days: search.days }),
  loader: ({ params, deps }) => getLinkPage({ data: { id: params.id, days: deps.days } }),
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${loaderData.link.alias} · Link Shortener` : "Link Shortener" }],
  }),
  component: LinkPage,
});

const backLink = (
  <Link
    to="/links"
    className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
  >
    <ChevronLeft className="size-4" aria-hidden />
    Links
  </Link>
);

function LinkPage() {
  const data = Route.useLoaderData();
  if (!data) {
    return (
      <AppShell nav={<AppNav />} wide>
        <PageHeader title="Link not found" backLink={backLink} />
        <div data-testid="link-not-found">
          <EmptyState kind="filtered" title="This link doesn't exist, or isn't yours." />
        </div>
      </AppShell>
    );
  }
  return <LinkDetail key={data.link.id} data={data} />;
}

type PageData = NonNullable<ReturnType<typeof Route.useLoaderData>>;

function LinkDetail({ data }: { data: PageData }) {
  const { link, analytics } = data;
  const router = useRouter();
  const navigate = useNavigate({ from: "/links/$id" });
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [toggling, setToggling] = useState(false);

  async function toggle(enabled: boolean) {
    setToggling(true);
    try {
      const result = await updateLink({ data: { id: link.id, enabled } });
      if (!result.ok) toast.error(result.error);
      await router.invalidate();
    } finally {
      setToggling(false);
    }
  }

  async function remove() {
    setDeleting(true);
    try {
      await deleteLink({ data: { id: link.id } });
      toast.success("Link deleted");
      await navigate({ to: "/links" });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <AppShell nav={<AppNav />} wide>
      <PageHeader
        backLink={backLink}
        title={link.alias}
        description={
          <div className="flex flex-wrap items-center gap-2">
            <a href={link.shortUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">
              {link.shortUrl}
            </a>
            <CopyButton value={link.shortUrl} successMessage="Link copied" />
            {link.status === "expired" ? <Badge variant="outline">Expired</Badge> : null}
          </div>
        }
        actions={
          <>
            <label className="flex items-center gap-2 text-sm">
              <Switch
                data-testid="enabled-switch"
                checked={link.enabled}
                disabled={toggling}
                onCheckedChange={(checked) => void toggle(checked)}
              />
              {link.enabled ? "On" : "Off"}
            </label>
            <Button variant="outline" size="sm" data-testid="delete-link" onClick={() => setConfirming(true)}>
              <Trash2 />
              Delete
            </Button>
          </>
        }
      />

      {!link.ownedByViewer ? (
        <Alert>
          <AlertDescription>
            Made by {link.ownerEmail ?? "another member"}. Goes to {link.destination}
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
        {link.ownedByViewer ? <EditForm link={link} /> : null}
        <Card size="sm">
          <CardHeader>
            <CardTitle>QR code</CardTitle>
          </CardHeader>
          <CardContent>
            <QrCode url={link.shortUrl} name={link.alias} />
          </CardContent>
        </Card>
      </div>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Clicks</h2>
          <RangePicker
            value={analytics.days}
            onChange={(days) => void navigate({ search: { days: days === 30 ? undefined : days }, replace: true })}
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Stat label="Clicks" value={analytics.total} testId="total-clicks" />
          <Stat label="Unique visitors" value={analytics.unique} testId="unique-clicks" />
        </div>
        <TimeCharts analytics={analytics} />
        <Breakdowns analytics={analytics} />
      </section>

      {confirming ? (
        <ConfirmDialog
          title={`Delete ${link.alias}?`}
          confirmLabel="Delete"
          destructive
          pending={deleting}
          onConfirm={() => void remove()}
          onClose={() => setConfirming(false)}
        >
          The short link stops working and its click history is deleted.
        </ConfirmDialog>
      ) : null}
    </AppShell>
  );
}

function EditForm({ link }: { link: PageData["link"] }) {
  const router = useRouter();
  const [url, setUrl] = useState(link.destination);
  const [alias, setAlias] = useState(link.alias);
  const [title, setTitle] = useState(link.title);
  const [tags, setTags] = useState(link.tags.join(", "));
  const [expires, setExpires] = useState(toLocalInput(link.expiresAt));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const result = await updateLink({
        data: {
          id: link.id,
          url,
          alias: alias.trim(),
          title,
          tags,
          expiresAt: expires === toLocalInput(link.expiresAt) ? link.expiresAt : fromLocalInput(expires),
        },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success("Saved");
      await router.invalidate();
    } catch {
      setError("That didn't work. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>Details</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="destination">Destination</Label>
            <Input id="destination" data-testid="edit-destination" value={url} onChange={(e) => setUrl(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-alias">Alias</Label>
            <Input id="edit-alias" data-testid="edit-alias" value={alias} onChange={(e) => setAlias(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="title">Title</Label>
            <Input id="title" data-testid="edit-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tags">Tags</Label>
            <Input
              id="tags"
              data-testid="edit-tags"
              placeholder="Separated by commas"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="expires">Expires</Label>
            <Input
              id="expires"
              data-testid="edit-expiry"
              type="datetime-local"
              value={expires}
              onChange={(e) => setExpires(e.target.value)}
            />
          </div>
          {error ? (
            <Alert variant="destructive" className="sm:col-span-2">
              <AlertDescription data-testid="form-error">{error}</AlertDescription>
            </Alert>
          ) : null}
          <div className="flex items-center gap-3 sm:col-span-2">
            <Button type="submit" data-testid="save-link" pending={pending}>
              Save
            </Button>
            {alias.trim() !== link.alias ? (
              <span className="text-sm text-muted-foreground">The old alias will stop working.</span>
            ) : null}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
