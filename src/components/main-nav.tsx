"use client";

import { Menu } from "@base-ui/react/menu";
import { ChevronDown, Menu as MenuIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_GROUPS, NAV_LINKS, type NavItem, groupFor, isActive } from "../lib/nav";

const triggerClass =
  "inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-medium hover:bg-muted data-[popup-open]:bg-muted focus-visible:outline-2 focus-visible:outline-ring";

const popupClass =
  "min-w-48 rounded-md border bg-background p-1 text-sm shadow-md outline-none origin-[var(--transform-origin)] transition-[opacity,transform] data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0";

const itemClass =
  "flex cursor-default items-center rounded px-2 py-1.5 outline-none data-[highlighted]:bg-muted aria-[current=page]:font-semibold";

const labelClass = "px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground";

function Item({ item, pathname }: { item: NavItem; pathname: string }) {
  const current = isActive(pathname, item.href);
  return (
    <Menu.LinkItem
      closeOnClick
      className={itemClass}
      aria-current={current ? "page" : undefined}
      render={<Link href={item.href} />}
    >
      {item.label}
    </Menu.LinkItem>
  );
}

function Popup({ children, align = "start" }: { children: React.ReactNode; align?: "start" | "end" }) {
  return (
    <Menu.Portal>
      <Menu.Positioner sideOffset={6} align={align} className="z-50">
        <Menu.Popup className={popupClass}>{children}</Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  );
}

/** The main menu: two everyday links and three grouped dropdowns; one Menu button on phones. */
export function MainNav() {
  const pathname = usePathname();
  const linkClass = (href: string) =>
    `rounded-md px-2 py-1 text-sm font-medium hover:bg-muted ${isActive(pathname, href) ? "bg-muted" : ""}`;

  return (
    <nav aria-label="Main" className="flex items-center gap-1">
      <div className="hidden items-center gap-1 sm:flex">
        {NAV_LINKS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={linkClass(item.href)}
            aria-current={isActive(pathname, item.href) ? "page" : undefined}
          >
            {item.label}
          </Link>
        ))}
        {NAV_GROUPS.map((group) => {
          const inGroup = groupFor(pathname)?.label === group.label;
          return (
            <Menu.Root key={group.label}>
              <Menu.Trigger className={`${triggerClass} ${inGroup ? "bg-muted" : ""}`}>
                {group.label}
                <ChevronDown aria-hidden className="size-3.5" />
              </Menu.Trigger>
              <Popup>
                {group.items.map((item) => (
                  <Item key={item.href} item={item} pathname={pathname} />
                ))}
              </Popup>
            </Menu.Root>
          );
        })}
      </div>

      <div className="sm:hidden">
        <Menu.Root>
          <Menu.Trigger className={triggerClass}>
            <MenuIcon aria-hidden className="size-4" />
            Menu
          </Menu.Trigger>
          <Popup align="end">
            {NAV_LINKS.map((item) => (
              <Item key={item.href} item={item} pathname={pathname} />
            ))}
            {NAV_GROUPS.map((group) => (
              <Menu.Group key={group.label}>
                <Menu.GroupLabel className={labelClass}>{group.label}</Menu.GroupLabel>
                {group.items.map((item) => (
                  <Item key={item.href} item={item} pathname={pathname} />
                ))}
              </Menu.Group>
            ))}
            <Menu.Separator className="my-1 h-px bg-border" />
            <Item item={{ label: "Workspace", href: "/workspace" }} pathname={pathname} />
          </Popup>
        </Menu.Root>
      </div>
    </nav>
  );
}
