import { describe, expect, it, vi } from "vitest";
import { SavedSearchService } from "./SavedSearchService";

const mocks = vi.hoisted(() => ({
  setCached: vi.fn(async () => {}),
  getCachedWithMeta: vi.fn(),
  upsert: vi.fn(async () => {}),
  get: vi.fn(),
}));

vi.mock("@/server/lib/r2-cache", () => ({
  setCached: mocks.setCached,
  getCachedWithMeta: mocks.getCachedWithMeta,
}));

vi.mock(
  "@/server/features/saved-searches/repositories/SavedSearchRepository",
  () => ({
    SavedSearchRepository: { upsert: mocks.upsert, get: mocks.get },
  }),
);

const search = {
  projectId: "proj_1",
  type: "domain",
  kind: "domain:overview",
  query: "пример.com",
  scope: "subdomains",
  locationCode: 2840,
  languageCode: "en",
} as const;

describe("saveSearchResult", () => {
  it("caches the result with its query and lists it for the project", async () => {
    await SavedSearchService.saveSearchResult(
      "domain:overview:k",
      { a: 1 },
      3600,
      search,
    );

    // R2 metadata travels as headers, so the query is percent-encoded.
    expect(mocks.setCached).toHaveBeenCalledWith(
      "domain:overview:k",
      { a: 1 },
      3600,
      expect.objectContaining({
        type: "domain",
        kind: "domain:overview",
        query: encodeURIComponent("пример.com"),
        locationCode: "2840",
      }),
    );
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: "proj_1",
        cacheKey: "domain:overview:k",
        query: "пример.com",
        locationCode: 2840,
      }),
    );
  });

  it("still succeeds when the list write fails, since the result is cached", async () => {
    mocks.upsert.mockRejectedValueOnce(new Error("D1 unavailable"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      SavedSearchService.saveSearchResult("k", {}, 60, search),
    ).resolves.toBeUndefined();
  });

  it("caches without listing when the caller has no project", async () => {
    await SavedSearchService.saveSearchResult("k", {}, 60, {
      ...search,
      projectId: undefined,
    });

    expect(mocks.setCached).toHaveBeenCalled();
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
});

describe("openSavedSearch", () => {
  const row = {
    id: "s1",
    projectId: "proj_1",
    type: "domain",
    kind: "domain:overview",
    query: "example.com",
    scope: null,
    locationCode: null,
    languageCode: null,
    detail: null,
    fetchedAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2026-01-01T12:00:00.000Z",
    cacheKey: "domain:overview:k",
  };

  it("shows an expired result from storage, marked stale", async () => {
    mocks.get.mockResolvedValue(row);
    mocks.getCachedWithMeta.mockResolvedValue({
      data: { domain: "example.com", organicTraffic: 10, organicKeywords: 4 },
      stale: true,
      fetchedAt: "2026-01-01T00:00:01.000Z",
      expiresAt: row.expiresAt,
    });

    const opened = await SavedSearchService.openSavedSearch("proj_1", "s1");

    expect(opened.stale).toBe(true);
    expect(opened.search.fetchedAt).toBe("2026-01-01T00:00:01.000Z");
    expect(opened.snapshot?.stats).toContainEqual({
      label: "Organic traffic",
      value: "10",
    });
    expect(mocks.get).toHaveBeenCalledWith("proj_1", "s1");
  });

  it("reports a missing stored object as an empty snapshot, not an error", async () => {
    mocks.get.mockResolvedValue(row);
    mocks.getCachedWithMeta.mockResolvedValue(null);

    const opened = await SavedSearchService.openSavedSearch("proj_1", "s1");

    expect(opened.snapshot).toBeNull();
  });

  it("refuses a search that is not in the project", async () => {
    mocks.get.mockResolvedValue(null);

    await expect(
      SavedSearchService.openSavedSearch("proj_2", "s1"),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
