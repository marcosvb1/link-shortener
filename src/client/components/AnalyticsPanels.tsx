import type { Analytics } from "@/server/clicks";
import { BarList, ColumnChart } from "@/client/components/Charts";
import { SegmentedToggle } from "@/client/components/SegmentedToggle";

export type RangeDays = 7 | 30 | 90;

const RANGE_ITEMS = [7, 30, 90].map((d) => ({
  value: String(d) as "7" | "30" | "90",
  label: `${d} days`,
  icon: null,
}));

export function RangePicker({ value, onChange }: { value: RangeDays; onChange: (days: RangeDays) => void }) {
  return (
    <SegmentedToggle
      items={RANGE_ITEMS}
      value={String(value) as "7" | "30" | "90"}
      onChange={(next) => onChange(Number(next) as RangeDays)}
      showLabels
    />
  );
}

const dayLabel = (iso: string) => {
  const [, m, d] = iso.split("-");
  return `${Number(m)}/${Number(d)}`;
};

/** Clicks over time and when they happen. */
export function TimeCharts({ analytics }: { analytics: Analytics }) {
  const every = analytics.days === 7 ? 1 : analytics.days === 30 ? 5 : 15;
  return (
    <div className="space-y-4">
      <ColumnChart
        title="Clicks per day (UTC)"
        data={analytics.byDay}
        testId="clicks-by-day"
        labelEvery={every}
        formatLabel={dayLabel}
      />
      <div className="grid gap-4 md:grid-cols-2">
        <ColumnChart title="Busiest weekdays" data={analytics.byWeekday} testId="busiest-weekdays" />
        <ColumnChart title="Busiest hours (UTC)" data={analytics.byHour} testId="busiest-hours" labelEvery={6} />
      </div>
    </div>
  );
}

/** Where clicks come from and what they were made on. */
export function Breakdowns({ analytics }: { analytics: Analytics }) {
  const b = analytics.breakdowns;
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      <BarList title="Referrers" data={b.referrer} testId="breakdown-referrer" />
      <BarList title="Countries" data={b.country} testId="breakdown-country" />
      <BarList title="Languages" data={b.language} testId="breakdown-language" />
      <BarList title="Devices" data={b.device} testId="breakdown-device" />
      <BarList title="Operating systems" data={b.os} testId="breakdown-os" />
      <BarList title="Browsers" data={b.browser} testId="breakdown-browser" />
    </div>
  );
}
