import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { AppNav } from "@/client/components/AppNav";
import { AppShell } from "@/client/components/AppShell";
import { CopyButton } from "@/client/components/CopyButton";
import { EmptyState } from "@/client/components/EmptyState";
import { PageHeader } from "@/client/components/PageHeader";
import { TagFilter } from "@/client/components/TagFilter";
import { SortableHeader } from "@/client/components/table/SortableHeader";
import { TablePagination } from "@/client/components/table/TablePagination";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import {
  Table,
  TableBody,
  TableCard,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/client/components/ui/table";
import { formatDate } from "@/client/lib/format";
import { getLinks } from "@/serverFunctions/links";

const SORTS = ["alias", "destination", "clicks", "created", "expires"] as const;
type Sort = (typeof SORTS)[number];

const searchSchema = z.object({
  q: z.string().optional().catch(undefined),
  tag: z.string().optional().catch(undefined),
  sort: z.enum(SORTS).optional().catch(undefined),
  dir: z.enum(["asc", "desc"]).optional().catch(undefined),
  page: z.number().int().min(1).optional().catch(undefined),
  scope: z.enum(["mine", "all"]).optional().catch(undefined),
});

export const Route = createFileRoute("/links/")({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => getLinks({ data: deps }),
  head: () => ({ meta: [{ title: "Links · Link Shortener" }] }),
  component: LinksPage,
});

const PAGE_SIZE = 20;

function LinksPage() {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/links/" });
  const [query, setQuery] = useState(search.q ?? "");
  const sort: Sort = search.sort ?? "created";
  const dir = search.dir ?? "desc";

  // Search as the person types, a beat after they stop.
  useEffect(() => {
    if ((search.q ?? "") === query) return;
    const timer = setTimeout(() => {
      void navigate({ search: (prev) => ({ ...prev, q: query || undefined, page: undefined }), replace: true });
    }, 250);
    return () => clearTimeout(timer);
  }, [query, search.q, navigate]);

  const column = (key: Sort) => ({
    getIsSorted: () => (sort === key ? dir : false) as false | "asc" | "desc",
    getToggleSortingHandler: () => () => {
      const nextDir = sort === key ? (dir === "desc" ? "asc" : "desc") : key === "alias" || key === "destination" ? "asc" : "desc";
      void navigate({ search: (prev) => ({ ...prev, sort: key, dir: nextDir, page: undefined }) });
    },
  });

  const filtered = Boolean(search.q || search.tag);

  return (
    <AppShell nav={<AppNav />} wide>
      <PageHeader
        title="Links"
        actions={
          <>
            {data.isAdmin ? (
              <Button
                variant="outline"
                size="sm"
                data-testid="scope-toggle"
                aria-pressed={data.showingAll}
                onClick={() =>
                  void navigate({
                    search: (prev) => ({ ...prev, scope: data.showingAll ? undefined : "all", page: undefined }),
                  })
                }
              >
                {data.showingAll ? "Only my links" : "Everyone's links"}
              </Button>
            ) : null}
            <Button size="sm" nativeButton={false} render={<Link to="/" />}>
              New link
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Input
          data-testid="links-search"
          type="search"
          placeholder="Search alias, URL or title"
          aria-label="Search links"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="max-w-xs"
        />
        <TagFilter
          tags={data.tags}
          value={search.tag}
          onChange={(tag) => void navigate({ search: (prev) => ({ ...prev, tag, page: undefined }) })}
        />
      </div>

      {data.total === 0 ? (
        filtered ? (
          <EmptyState kind="filtered" title="No matching links" />
        ) : (
          <EmptyState
            title="No links yet"
            action={
              <Button nativeButton={false} render={<Link to="/" />}>
                Shorten a link
              </Button>
            }
          />
        )
      ) : (
        <TableCard>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead aria-sort={ariaFor(sort === "alias", dir)}>
                  <SortableHeader column={column("alias")} label="Alias" />
                </TableHead>
                <TableHead aria-sort={ariaFor(sort === "destination", dir)}>
                  <SortableHeader column={column("destination")} label="Destination" />
                </TableHead>
                <TableHead>Tags</TableHead>
                <TableHead aria-sort={ariaFor(sort === "clicks", dir)} className="text-right">
                  <SortableHeader column={column("clicks")} label="Clicks" align="right" />
                </TableHead>
                <TableHead aria-sort={ariaFor(sort === "created", dir)}>
                  <SortableHeader column={column("created")} label="Created" />
                </TableHead>
                <TableHead aria-sort={ariaFor(sort === "expires", dir)}>
                  <SortableHeader column={column("expires")} label="Expires" />
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.links.map((link) => (
                <TableRow key={link.id} data-testid="link-row">
                  <TableCell className="max-w-56">
                    <div className="flex items-center gap-1.5">
                      <Link
                        to="/links/$id"
                        params={{ id: link.id }}
                        className="truncate font-medium hover:underline"
                      >
                        {link.alias}
                      </Link>
                      <CopyButton value={link.shortUrl} successMessage="Link copied" label="Copy" />
                    </div>
                    {link.status !== "active" ? (
                      <Badge variant="outline" className="mt-1">
                        {link.status === "disabled" ? "Off" : "Expired"}
                      </Badge>
                    ) : null}
                    {data.showingAll && link.ownerEmail ? (
                      <div className="truncate text-xs text-muted-foreground">{link.ownerEmail}</div>
                    ) : null}
                  </TableCell>
                  <TableCell className="max-w-72">
                    {link.title ? <div className="truncate">{link.title}</div> : null}
                    <div className="truncate text-muted-foreground">{link.destination}</div>
                  </TableCell>
                  <TableCell>
                    <div className="flex max-w-48 flex-wrap gap-1">
                      {link.tags.map((tag) => (
                        <Badge key={tag} variant="secondary">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{link.clicks}</TableCell>
                  <TableCell className="whitespace-nowrap">{formatDate(link.createdAt)}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {link.expiresAt ? formatDate(link.expiresAt) : "Never"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <TablePagination
            page={data.page}
            pageSize={PAGE_SIZE}
            totalCount={data.total}
            onPageChange={(page) =>
              void navigate({ search: (prev) => ({ ...prev, page: page > 1 ? page : undefined }) })
            }
          />
        </TableCard>
      )}
    </AppShell>
  );
}

function ariaFor(active: boolean, dir: "asc" | "desc") {
  if (!active) return "none" as const;
  return dir === "asc" ? ("ascending" as const) : ("descending" as const);
}
