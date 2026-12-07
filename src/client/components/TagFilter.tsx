import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/client/components/ui/select";

const ALL = "__all";

/** Picks one of the person's tags, or all of them. */
export function TagFilter({
  tags,
  value,
  onChange,
}: {
  tags: string[];
  value: string | undefined;
  onChange: (tag: string | undefined) => void;
}) {
  const items = [
    { value: ALL, label: "All tags" },
    ...tags.map((tag) => ({ value: tag, label: tag })),
  ];
  return (
    <Select
      items={items}
      value={value ?? ALL}
      onValueChange={(next) => onChange(!next || next === ALL ? undefined : next)}
    >
      <SelectTrigger data-testid="tag-filter" aria-label="Tag" className="w-40">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
