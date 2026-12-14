/**
 * What a cache read may return.
 * - `fresh`: unexpired entries only. What every caller got before stale reads
 *   existed, and still the default, so MCP tools and agents never see stale data.
 * - `stale-ok`: an expired entry is returned too, marked stale, so the page can
 *   say so and offer a refresh instead of paying DataForSEO again on its own.
 * - `refresh`: skip the cache. The person clicked Refresh and accepted the spend.
 */
export type CachePolicy = "fresh" | "stale-ok" | "refresh";

/** The policy for a read a person drives from the UI. */
export function uiCachePolicy(refresh: boolean | undefined): CachePolicy {
  return refresh ? "refresh" : "stale-ok";
}
