export type NavItem = { label: string; href: string };
export type NavGroup = { label: string; items: NavItem[] };

/** Links used every day, shown on their own. */
export const NAV_LINKS: NavItem[] = [
  { label: "Dashboard", href: "/dashboard" },
  { label: "This week", href: "/week" },
];

/** Everything else, grouped by the job it does. */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Plan",
    items: [
      { label: "Strategy", href: "/strategy" },
      { label: "KPIs", href: "/kpis" },
      { label: "Candidates", href: "/candidates" },
      { label: "Not doing", href: "/not-doing" },
    ],
  },
  {
    label: "Team",
    items: [
      { label: "Meeting", href: "/meeting" },
      { label: "Issues", href: "/issues" },
      { label: "People", href: "/people" },
    ],
  },
  {
    label: "Learn",
    items: [
      { label: "Review", href: "/review" },
      { label: "Decisions", href: "/decisions" },
      { label: "Assumptions", href: "/assumptions" },
      { label: "Risks", href: "/risks" },
    ],
  },
];

/** True when the page at `pathname` belongs to the menu item at `href`. */
export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The group a page belongs to, if any. */
export function groupFor(pathname: string): NavGroup | undefined {
  return NAV_GROUPS.find((group) => group.items.some((item) => isActive(pathname, item.href)));
}
