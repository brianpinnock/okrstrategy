import { describe, expect, it } from "vitest";
import { canAssign, canManage } from "./roles";

describe("roles", () => {
  it("lets owners and admins manage people", () => {
    expect(canManage("owner")).toBe(true);
    expect(canManage("admin")).toBe(true);
    expect(canManage("member")).toBe(false);
  });

  it("keeps owner changes to owners", () => {
    expect(canAssign("owner", "member", "owner")).toBe(true);
    expect(canAssign("admin", "member", "owner")).toBe(false);
    expect(canAssign("admin", "owner", "member")).toBe(false);
    expect(canAssign("admin", "member", "admin")).toBe(true);
    expect(canAssign("member", "member", "admin")).toBe(false);
  });
});
