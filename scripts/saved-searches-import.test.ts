import { describe, expect, it } from "vitest";
import {
  buildImportSql,
  kindFromKey,
  toImportRow,
  type LegacyObject,
} from "./saved-searches-import";

function legacy(key: string, data: unknown, over: Partial<LegacyObject> = {}) {
  return {
    key: `dataforseo-cache/${key}`,
    uploadedMs: Date.parse("2026-12-10T10:00:00.000Z"),
    expiresAt: "2026-12-10T22:00:00.000Z",
    metadata: {},
    data,
    ...over,
  } satisfies LegacyObject;
}

describe("kindFromKey", () => {
  it("drops the version segment and ignores caches that aren't searches", () => {
    expect(kindFromKey("dataforseo-cache/backlinks:overview:v2:abc")).toBe(
      "backlinks:overview",
    );
    expect(kindFromKey("dataforseo-cache/domain:keywords-page:abc")).toBe(
      "domain:keywords-page",
    );
    expect(kindFromKey("dataforseo-cache/dashboard:links:v2:abc")).toBeNull();
  });
});

describe("toImportRow", () => {
  it("recovers a domain and its fetch time from the content", () => {
    const row = toImportRow(
      legacy("domain:overview:abc", {
        domain: "example.com",
        fetchedAt: "2026-12-10T09:59:00.000Z",
      }),
    );

    expect(row).toMatchObject({
      type: "domain",
      kind: "domain:overview",
      query: "example.com",
      cacheKey: "domain:overview:abc",
      fetchedAt: "2026-12-10T09:59:00.000Z",
      expiresAt: "2026-12-10T22:00:00.000Z",
    });
  });

  it("infers a backlinks target from the host most links point at", () => {
    const row = toImportRow(
      legacy("backlinks:rows-page:v2:abc", {
        page: 1,
        fetchedAt: "2026-12-10T09:00:00.000Z",
        rows: [
          { urlTo: "https://www.site.test/a" },
          { urlTo: "https://site.test/b" },
          { urlTo: "https://other.test/c" },
        ],
      }),
    );

    expect(row?.query).toBe("site.test");
    expect(row?.detail).toBe("Page 1, 3 backlinks");
  });

  it("labels what it can't identify and keeps a hint to the content", () => {
    const row = toImportRow(
      legacy("kw:research:abc", {
        rows: [{ keyword: "ea app" }, { keyword: "gamma app" }],
      }),
    );

    expect(row).toMatchObject({
      type: "keyword",
      query: "Unknown query",
      detail: "2 keywords, e.g. ea app, gamma app",
      // No fetchedAt in the content: falls back to when R2 stored it.
      fetchedAt: "2026-12-10T10:00:00.000Z",
    });
  });

  it("reads the query an up-to-date app stamped on the object", () => {
    const row = toImportRow(
      legacy(
        "serp:analysis:abc",
        { requestedKeyword: "ignored", items: [] },
        {
          metadata: {
            query: encodeURIComponent("кадастр"),
            locationCode: "2804",
            languageCode: "uk",
          },
        },
      ),
    );

    expect(row).toMatchObject({
      query: "кадастр",
      locationCode: 2804,
      languageCode: "uk",
    });
  });

  it("skips dashboard caches", () => {
    expect(
      toImportRow(legacy("dashboard:links:v2:abc", { rows: [] })),
    ).toBeNull();
  });
});

describe("buildImportSql", () => {
  const row = toImportRow(
    legacy("domain:overview:abc", {
      domain: "o'brien.com",
      fetchedAt: "2026-12-10T09:59:00.000Z",
    }),
  )!;

  it("never overwrites a row that already exists, so re-running is safe", () => {
    const [sql] = buildImportSql(
      "proj_1",
      [row],
      "2026-12-13T00:00:00.000Z",
      () => "id1",
    );

    expect(sql).toContain("ON CONFLICT (project_id, cache_key) DO NOTHING");
    expect(sql).toContain("'proj_1'");
    expect(sql).toContain("'domain:overview:abc'");
  });

  it("escapes quotes in text values", () => {
    const [sql] = buildImportSql(
      "proj_1",
      [row],
      "2026-12-13T00:00:00.000Z",
      () => "id1",
    );

    expect(sql).toContain("'o''brien.com'");
  });
});
