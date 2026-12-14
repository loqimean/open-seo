import { describe, expect, it, vi } from "vitest";
import type { BillingCustomerContext } from "@/server/billing/subscription";
import { DomainService } from "./DomainService";

const mocks = vi.hoisted(() => ({
  readCache: vi.fn(),
  rankOverview: vi.fn(),
  saveSearchResult: vi.fn(async () => {}),
}));

vi.mock("cloudflare:workers", () => ({
  waitUntil: (promise: Promise<unknown>) => void promise,
}));

vi.mock("@/server/lib/r2-cache", () => ({
  buildCacheKey: vi.fn(async () => "domain:overview:key"),
  getCached: vi.fn(),
  setCached: vi.fn(),
  readCache: mocks.readCache,
}));

vi.mock("@/server/features/saved-searches/services/SavedSearchService", () => ({
  SavedSearchService: { saveSearchResult: mocks.saveSearchResult },
}));

vi.mock("@/server/lib/dataforseo", () => ({
  createDataforseoClient: () => ({
    domain: { rankOverview: mocks.rankOverview },
  }),
}));

const billingCustomer: BillingCustomerContext = {
  organizationId: "org_1",
  userId: "user_1",
  userEmail: "alice@example.com",
};

const input = {
  projectId: "proj_1",
  domain: "example.com",
  locationCode: 2840,
  languageCode: "en",
};

const cachedOverview = {
  domain: "example.com",
  organicTraffic: 120,
  organicKeywords: 30,
  hasData: true,
  fetchedAt: "2026-01-01T00:00:00.000Z",
};

describe("DomainService.getOverview cache policy", () => {
  it("serves an expired copy, marked stale, without calling DataForSEO", async () => {
    mocks.readCache.mockResolvedValue({
      data: cachedOverview,
      stale: true,
      fetchedAt: cachedOverview.fetchedAt,
      expiresAt: "2026-01-01T12:00:00.000Z",
    });

    const result = await DomainService.getOverview(
      { ...input, cachePolicy: "stale-ok" },
      billingCustomer,
    );

    expect(mocks.readCache).toHaveBeenCalledWith(
      "domain:overview:key",
      "stale-ok",
    );
    expect(result.stale).toEqual({ fetchedAt: cachedOverview.fetchedAt });
    expect(result.organicTraffic).toBe(120);
    expect(mocks.rankOverview).not.toHaveBeenCalled();
  });

  it("returns a fresh hit exactly as before, with no stale marker", async () => {
    mocks.readCache.mockResolvedValue({
      data: cachedOverview,
      stale: false,
      fetchedAt: null,
      expiresAt: null,
    });

    const result = await DomainService.getOverview(input, billingCustomer);

    expect(result).not.toHaveProperty("stale");
    expect(mocks.rankOverview).not.toHaveBeenCalled();
  });

  it("buys a live result on refresh and saves it under the search's identity", async () => {
    mocks.readCache.mockResolvedValue(null);
    mocks.rankOverview.mockResolvedValue([
      { metrics: { organic: { etv: 200, count: 50 } } },
    ]);

    const result = await DomainService.getOverview(
      { ...input, cachePolicy: "refresh" },
      billingCustomer,
    );

    expect(mocks.readCache).toHaveBeenCalledWith(
      "domain:overview:key",
      "refresh",
    );
    expect(result).toMatchObject({ organicTraffic: 200, organicKeywords: 50 });
    expect(result).not.toHaveProperty("stale");
    expect(mocks.saveSearchResult).toHaveBeenCalledWith(
      "domain:overview:key",
      expect.objectContaining({ domain: "example.com" }),
      expect.any(Number),
      expect.objectContaining({
        projectId: "proj_1",
        type: "domain",
        kind: "domain:overview",
        query: "example.com",
        locationCode: 2840,
        languageCode: "en",
      }),
    );
  });
});
