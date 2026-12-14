import { expect, it } from "vitest";
import { describeSavedResult } from "./savedSearchSnapshot";

it("describes a backlinks page whose rows have missing fields", () => {
  const snapshot = describeSavedResult("backlinks:rows-page", {
    totalCount: 1200,
    rows: [{ domainFrom: null, urlFrom: null, urlTo: null, anchor: null }],
  });

  expect(snapshot?.stats).toEqual([
    { label: "Backlinks found", value: "1,200" },
  ]);
  expect(snapshot?.table?.rows).toEqual([["-", "-", "-", "-", "-", "-"]]);
});

it("caps a long table and says how many rows it left out", () => {
  const rows = Array.from({ length: 130 }, (_, i) => ({
    keyword: `kw ${i}`,
    searchVolume: i,
  }));

  const snapshot = describeSavedResult("kw:research", { rows });

  expect(snapshot?.table?.rows).toHaveLength(100);
  expect(snapshot?.omittedRows).toBe(30);
});

it("returns null for data the kind can't have", () => {
  expect(describeSavedResult("domain:overview", { rows: [] })).toBeNull();
});
