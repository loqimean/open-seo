import { getCachedWithMeta, setCached } from "@/server/lib/r2-cache";
import { AppError } from "@/server/lib/errors";
import { SavedSearchRepository } from "@/server/features/saved-searches/repositories/SavedSearchRepository";
import { describeSavedResult } from "@/server/features/saved-searches/services/savedSearchSnapshot";
import type {
  SavedSearch,
  SavedSearchKind,
  SavedSearchSnapshot,
  SavedSearchType,
} from "@/types/schemas/saved-searches";

// The list is a window, not a ledger: the newest rows. Older ones stay in the
// table and come back as newer ones are deleted.
const LIST_LIMIT = 200;

/** What identifies a cached result for the Saved searches page. */
export type SearchDescriptor = {
  /** Absent for callers with no project (some MCP paths): nothing is listed. */
  projectId: string | undefined;
  type: SavedSearchType;
  kind: SavedSearchKind;
  /** The domain, backlinks target or seed keyword. */
  query: string;
  scope?: string;
  locationCode?: number;
  languageCode?: string;
  /** A tab, page or sort: what tells this result from its siblings. */
  detail?: string;
};

// R2 custom metadata travels as HTTP headers, so free text is percent-encoded.
function toMetadata(search: SearchDescriptor): Record<string, string> {
  const entries: Array<[string, string | number | undefined]> = [
    ["type", search.type],
    ["kind", search.kind],
    ["query", encodeURIComponent(search.query)],
    ["scope", search.scope],
    ["locationCode", search.locationCode],
    ["languageCode", search.languageCode],
    ["detail", search.detail && encodeURIComponent(search.detail)],
  ];
  return Object.fromEntries(
    entries.flatMap(([key, value]) =>
      value == null ? [] : [[key, String(value)]],
    ),
  );
}

/**
 * Writes a result to the R2 cache stamped with the query that produced it,
 * then records it for the project's Saved searches page. The R2 write is the
 * one that matters: when it fails the error propagates to the caller's own
 * handler, and a failed list write is only logged, because the result is
 * already paid for and cached.
 */
async function saveSearchResult(
  cacheKey: string,
  data: unknown,
  ttlSeconds: number,
  search: SearchDescriptor,
): Promise<void> {
  const now = Date.now();
  await setCached(cacheKey, data, ttlSeconds, toMetadata(search));
  if (!search.projectId) return;
  try {
    await SavedSearchRepository.upsert({
      projectId: search.projectId,
      type: search.type,
      kind: search.kind,
      query: search.query,
      scope: search.scope ?? null,
      locationCode: search.locationCode ?? null,
      languageCode: search.languageCode ?? null,
      detail: search.detail ?? null,
      cacheKey,
      fetchedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + ttlSeconds * 1000).toISOString(),
    });
  } catch (error) {
    console.error("saved-searches.record failed:", error);
  }
}

async function listSavedSearches(projectId: string): Promise<SavedSearch[]> {
  return SavedSearchRepository.list(projectId, LIST_LIMIT);
}

export type OpenedSavedSearch = {
  search: SavedSearch;
  /** Past its soft TTL: shown anyway, with a notice. */
  stale: boolean;
  /** Null when the cached object is gone or no longer readable. */
  snapshot: SavedSearchSnapshot | null;
};

/**
 * Reads a saved result straight from R2, expired or not. It never calls
 * DataForSEO: an entry whose object is gone reads back as `snapshot: null`.
 */
async function openSavedSearch(
  projectId: string,
  searchId: string,
): Promise<OpenedSavedSearch> {
  const row = await SavedSearchRepository.get(projectId, searchId);
  if (!row)
    throw new AppError("NOT_FOUND", "That saved search no longer exists.");

  const { cacheKey, ...search } = row;
  const hit = await getCachedWithMeta(cacheKey);
  return {
    search: hit
      ? { ...search, fetchedAt: hit.fetchedAt ?? search.fetchedAt }
      : search,
    stale: hit?.stale ?? false,
    snapshot: hit ? describeSavedResult(search.kind, hit.data) : null,
  };
}

/** Removes the list entry. The cached result in R2 is left where it is. */
async function deleteSavedSearch(
  projectId: string,
  searchId: string,
): Promise<void> {
  const removed = await SavedSearchRepository.remove(projectId, searchId);
  if (!removed)
    throw new AppError("NOT_FOUND", "That saved search no longer exists.");
}

export const SavedSearchService = {
  saveSearchResult,
  listSavedSearches,
  openSavedSearch,
  deleteSavedSearch,
} as const;
