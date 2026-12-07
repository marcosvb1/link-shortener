import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { Breakdowns, RangePicker, TimeCharts } from "@/client/components/AnalyticsPanels";
import { AppNav } from "@/client/components/AppNav";
import { AppShell } from "@/client/components/AppShell";
import { Stat } from "@/client/components/Charts";
import { PageHeader } from "@/client/components/PageHeader";
import { TagFilter } from "@/client/components/TagFilter";
import { Card, CardContent, CardHeader, CardTitle } from "@/client/components/ui/card";
import { getOverview } from "@/serverFunctions/links";

export const Route = createFileRoute("/analytics")({
  validateSearch: z.object({
    days: z.union([z.literal(7), z.literal(30), z.literal(90)]).optional().catch(undefined),
    tag: z.string().optional().catch(undefined),
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => getOverview({ data: deps }),
  head: () => ({ meta: [{ title: "Analytics · Link Shortener" }] }),
  component: AnalyticsPage,
});

function AnalyticsPage() {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/analytics" });

  return (
    <AppShell nav={<AppNav />} wide>
      <PageHeader
        title="Analytics"
        actions={
          <>
            <TagFilter
              tags={data.tags}
              value={search.tag}
              onChange={(tag) => void navigate({ search: (prev) => ({ ...prev, tag }), replace: true })}
            />
            <RangePicker
              value={data.days}
              onChange={(days) =>
                void navigate({ search: (prev) => ({ ...prev, days: days === 30 ? undefined : days }), replace: true })
              }
            />
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4">
        <Stat label="Clicks" value={data.total} testId="overview-total" />
        <Stat label="Unique visitors" value={data.unique} testId="overview-unique" />
      </div>

      <Card size="sm" data-testid="top-links">
        <CardHeader>
          <CardTitle>Top links</CardTitle>
        </CardHeader>
        <CardContent>
          {data.topLinks.length === 0 ? (
            <p className="text-sm text-muted-foreground">No clicks in this period.</p>
          ) : (
            <ol className="divide-y divide-border">
              {data.topLinks.map((link) => (
                <li key={link.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <Link to="/links/$id" params={{ id: link.id }} className="font-medium hover:underline">
                      {link.alias}
                    </Link>
                    <div className="truncate text-sm text-muted-foreground">{link.title || link.destination}</div>
                  </div>
                  <span className="tabular-nums">{link.count}</span>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      <TimeCharts analytics={data} />
      <Breakdowns analytics={data} />
    </AppShell>
  );
}
