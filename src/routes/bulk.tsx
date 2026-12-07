import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Download } from "lucide-react";
import { AppNav } from "@/client/components/AppNav";
import { AppShell } from "@/client/components/AppShell";
import { CopyButton } from "@/client/components/CopyButton";
import { PageHeader } from "@/client/components/PageHeader";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import {
  Table,
  TableBody,
  TableCard,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/client/components/ui/table";
import { Textarea } from "@/client/components/ui/textarea";
import { bulkShorten } from "@/serverFunctions/links";

export const Route = createFileRoute("/bulk")({
  head: () => ({ meta: [{ title: "Bulk · Link Shortener" }] }),
  component: BulkPage,
});

interface Result {
  input: string;
  shortUrl: string | null;
  error: string | null;
}

function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

function BulkPage() {
  const [text, setText] = useState("");
  const [tag, setTag] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [results, setResults] = useState<Result[] | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const response = await bulkShorten({ data: { text, tag: tag.trim() || undefined } });
      if (!response.ok) setError(response.error);
      else setResults(response.results);
    } catch {
      setError("That didn't work. Try again.");
    } finally {
      setPending(false);
    }
  }

  const created = results?.filter((r) => r.shortUrl) ?? [];
  const csv = results
    ? [
        "long_url,short_url,error",
        ...results.map((r) => [r.input, r.shortUrl ?? "", r.error ?? ""].map(csvCell).join(",")),
      ].join("\n")
    : "";

  return (
    <AppShell nav={<AppNav />} wide>
      <PageHeader title="Shorten in bulk" description="Up to 100 URLs, one per line." />

      <form onSubmit={submit} className="max-w-2xl space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="urls">Long URLs</Label>
          <Textarea
            id="urls"
            data-testid="bulk-urls"
            rows={8}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={"https://example.com/first\nhttps://example.com/second"}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="tag">Tag (optional)</Label>
          <Input id="tag" data-testid="bulk-tag" value={tag} onChange={(e) => setTag(e.target.value)} className="max-w-xs" />
        </div>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription data-testid="form-error">{error}</AlertDescription>
          </Alert>
        ) : null}
        <Button type="submit" data-testid="bulk-submit" pending={pending}>
          Shorten all
        </Button>
      </form>

      {results ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">
              {created.length} of {results.length} shortened
            </h2>
            <div className="flex gap-2">
              <CopyButton
                value={created.map((r) => r.shortUrl).join("\n")}
                successMessage="Short links copied"
                label="Copy short links"
                size="sm"
              />
              <Button
                variant="outline"
                size="sm"
                data-testid="download-csv"
                nativeButton={false}
                render={
                  <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="short-links.csv" />
                }
              >
                <Download />
                CSV
              </Button>
            </div>
          </div>
          <TableCard>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Long URL</TableHead>
                  <TableHead>Short link</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {results.map((r, i) => (
                  <TableRow key={i} data-testid="bulk-row">
                    <TableCell className="max-w-80 truncate">{r.input}</TableCell>
                    <TableCell>
                      {r.shortUrl ? (
                        <span className="font-medium">{r.shortUrl}</span>
                      ) : (
                        <span className="text-destructive">{r.error}</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableCard>
        </section>
      ) : null}
    </AppShell>
  );
}
