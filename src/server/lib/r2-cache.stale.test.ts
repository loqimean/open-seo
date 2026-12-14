import { afterEach, describe, expect, it, vi } from "vitest";
import { readCache, setCached } from "./r2-cache";

const store = vi.hoisted(
  () =>
    new Map<
      string,
      { body: string; customMetadata: Record<string, string>; uploaded: Date }
    >(),
);

vi.mock("cloudflare:workers", () => ({
  env: {
    R2: {
      get: async (key: string) => {
        const entry = store.get(key);
        return entry && { ...entry, text: async () => entry.body };
      },
      put: async (
        key: string,
        body: string,
        options: { customMetadata: Record<string, string> },
      ) => {
        store.set(key, {
          body,
          customMetadata: options.customMetadata,
          uploaded: new Date(),
        });
      },
    },
  },
}));

function seed(key: string, expiresAt: string) {
  store.set(`dataforseo-cache/${key}`, {
    body: JSON.stringify({ rows: [1] }),
    customMetadata: { expiresAt, fetchedAt: "2026-01-01T00:00:00.000Z" },
    uploaded: new Date("2026-01-01T00:00:00.000Z"),
  });
}

const EXPIRED = "2026-01-01T12:00:00.000Z";
const LIVE = new Date(Date.now() + 3_600_000).toISOString();

afterEach(() => {
  store.clear();
  vi.unstubAllEnvs();
});

describe("readCache", () => {
  it("returns an expired entry as stale only when asked for stale data", async () => {
    seed("k", EXPIRED);

    expect(await readCache("k", "stale-ok")).toMatchObject({
      data: { rows: [1] },
      stale: true,
      fetchedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(await readCache("k", "fresh")).toBeNull();
    expect(await readCache("k")).toBeNull();
  });

  it("reads an unexpired entry as fresh, and skips it on refresh", async () => {
    seed("k", LIVE);

    expect(await readCache("k", "stale-ok")).toMatchObject({ stale: false });
    expect(await readCache("k", "refresh")).toBeNull();
  });

  it("reads expired entries as misses again when CACHE_KEEP_EXPIRED is false", async () => {
    vi.stubEnv("CACHE_KEEP_EXPIRED", "false");
    seed("k", EXPIRED);

    expect(await readCache("k", "stale-ok")).toBeNull();
  });
});

describe("setCached", () => {
  it("stamps when the entry was written next to when it expires", async () => {
    await setCached("k", { rows: [] }, 60, { type: "domain" });

    const { customMetadata } = store.get("dataforseo-cache/k")!;
    expect(customMetadata.type).toBe("domain");
    expect(Date.parse(customMetadata.fetchedAt)).toBeLessThanOrEqual(
      Date.now(),
    );
    expect(
      Date.parse(customMetadata.expiresAt) -
        Date.parse(customMetadata.fetchedAt),
    ).toBeGreaterThanOrEqual(59_000);
  });
});
