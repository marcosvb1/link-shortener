import { Link } from "@tanstack/react-router";

const ITEMS = [
  { to: "/", label: "Shorten" },
  { to: "/links", label: "Links" },
  { to: "/bulk", label: "Bulk" },
  { to: "/analytics", label: "Analytics" },
] as const;

/** The app's pages, in the AppShell bar. */
export function AppNav() {
  return (
    <nav className="flex min-w-0 items-center gap-3 overflow-x-auto text-sm">
      {ITEMS.map((item) => (
        <Link
          key={item.to}
          to={item.to}
          activeOptions={{ exact: item.to === "/", includeSearch: false }}
          className="shrink-0 text-muted-foreground transition-colors hover:text-foreground data-[status=active]:font-medium data-[status=active]:text-foreground"
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
