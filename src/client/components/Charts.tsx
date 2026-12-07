import { Card, CardContent, CardHeader, CardTitle } from "@/client/components/ui/card";

interface Count {
  label: string;
  count: number;
}

/** Counts as vertical bars, for a series in order (days, hours). */
export function ColumnChart({
  title,
  data,
  testId,
  labelEvery = 1,
  formatLabel = (label) => label,
}: {
  title: string;
  data: Count[];
  testId: string;
  labelEvery?: number;
  formatLabel?: (label: string) => string;
}) {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <Card data-testid={testId} size="sm">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex h-36 items-end gap-px" role="list">
          {data.map((d) => (
            <div
              key={d.label}
              role="listitem"
              title={`${formatLabel(d.label)}: ${d.count}`}
              aria-label={`${formatLabel(d.label)}: ${d.count}`}
              className="flex h-full min-w-0 flex-1 flex-col justify-end"
            >
              <div
                className="rounded-t-sm bg-primary/80"
                style={{ height: `${(d.count / max) * 100}%`, minHeight: d.count ? 2 : 0 }}
              />
            </div>
          ))}
        </div>
        <div className="mt-1 flex gap-px text-[10px] text-muted-foreground tabular-nums">
          {data.map((d, i) => (
            <div key={d.label} className="min-w-0 flex-1 overflow-visible whitespace-nowrap">
              {i % labelEvery === 0 ? formatLabel(d.label) : ""}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

/** The largest values of a breakdown as horizontal bars. */
export function BarList({
  title,
  data,
  testId,
}: {
  title: string;
  data: Count[];
  testId: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <Card data-testid={testId} size="sm">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <p className="text-sm text-muted-foreground">No clicks</p>
        ) : (
          <ul className="space-y-1.5">
            {data.map((d) => (
              <li key={d.label} className="relative flex items-center justify-between gap-3 px-2 py-1 text-sm">
                <div
                  className="absolute inset-y-0 left-0 rounded-sm bg-primary/10"
                  style={{ width: `${(d.count / max) * 100}%` }}
                  aria-hidden
                />
                <span className="relative min-w-0 truncate">{d.label}</span>
                <span className="relative tabular-nums text-muted-foreground">{d.count}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function Stat({ label, value, testId }: { label: string; value: number; testId: string }) {
  return (
    <Card size="sm">
      <CardContent>
        <div className="text-sm text-muted-foreground">{label}</div>
        <div className="text-3xl font-semibold tabular-nums" data-testid={testId}>
          {value}
        </div>
      </CardContent>
    </Card>
  );
}
