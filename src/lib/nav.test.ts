import { describe, expect, it } from "vitest";
import { NAV_GROUPS, NAV_LINKS, groupFor, isActive } from "./nav";

describe("nav", () => {
  it("lists every page once", () => {
    const hrefs = [...NAV_LINKS, ...NAV_GROUPS.flatMap((g) => g.items)].map((i) => i.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(hrefs).toContain("/issues");
    expect(hrefs.length).toBe(13);
  });

  it("matches a page and its sub-pages only", () => {
    expect(isActive("/risks", "/risks")).toBe(true);
    expect(isActive("/risks/abc", "/risks")).toBe(true);
    expect(isActive("/risksy", "/risks")).toBe(false);
  });

  it("finds the group for a page", () => {
    expect(groupFor("/decisions/1")?.label).toBe("Learn");
    expect(groupFor("/meeting")?.label).toBe("Team");
    expect(groupFor("/dashboard")).toBeUndefined();
  });
});
