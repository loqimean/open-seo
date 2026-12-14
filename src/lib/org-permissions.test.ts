import { describe, expect, it } from "vitest";
import { hasOrgPermission } from "@/lib/org-permissions";

describe("hasOrgPermission", () => {
  it.each(["owner", "admin", "member"])(
    "lets %s connect Search Console and Analytics",
    (role) => {
      expect(hasOrgPermission(role, { googleConnection: ["manage"] })).toBe(
        true,
      );
    },
  );

  it("keeps embeds and other integrations away from members", () => {
    expect(hasOrgPermission("member", { integration: ["manage"] })).toBe(false);
    expect(hasOrgPermission("admin", { integration: ["manage"] })).toBe(true);
  });

  it("does not widen anything else for members", () => {
    expect(hasOrgPermission("member", { billing: ["manage"] })).toBe(false);
    expect(hasOrgPermission("member", { project: ["create"] })).toBe(false);
    expect(hasOrgPermission("member", { project: ["delete"] })).toBe(false);
    expect(hasOrgPermission("member", { project: ["accessAll"] })).toBe(false);
  });

  it("fails closed for unknown roles", () => {
    expect(hasOrgPermission("viewer", { googleConnection: ["manage"] })).toBe(
      false,
    );
  });
});
