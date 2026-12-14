import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { savedSearches } from "@/db/schema";
import type {
  SavedSearch,
  SavedSearchKind,
  SavedSearchType,
} from "@/types/schemas/saved-searches";

// Backing store for saved searches. Every query filters on `project_id` as well
// as `id`: callers authorize the projectId they were given, not the child row.

const columns = {
  id: savedSearches.id,
  projectId: savedSearches.projectId,
  type: savedSearches.type,
  kind: savedSearches.kind,
  query: savedSearches.query,
  scope: savedSearches.scope,
  locationCode: savedSearches.locationCode,
  languageCode: savedSearches.languageCode,
  detail: savedSearches.detail,
  fetchedAt: savedSearches.fetchedAt,
  expiresAt: savedSearches.expiresAt,
};

// `type` and `kind` are written only from the SAVED_SEARCH_* constants, so the
// text columns narrow back to them.
function toSavedSearch(row: {
  id: string;
  projectId: string;
  type: string;
  kind: string;
  query: string;
  scope: string | null;
  locationCode: number | null;
  languageCode: string | null;
  detail: string | null;
  fetchedAt: string;
  expiresAt: string | null;
}): SavedSearch {
  return {
    ...row,
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- written only from SAVED_SEARCH_TYPES
    type: row.type as SavedSearchType,
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- written only from SAVED_SEARCH_KINDS
    kind: row.kind as SavedSearchKind,
  };
}

export type SavedSearchWrite = {
  projectId: string;
  type: SavedSearchType;
  kind: SavedSearchKind;
  query: string;
  scope: string | null;
  locationCode: number | null;
  languageCode: string | null;
  detail: string | null;
  cacheKey: string;
  fetchedAt: string;
  expiresAt: string | null;
};

// One row per (project, cache key): writing the same result again moves its
// dates forward instead of adding a row.
async function upsert(params: SavedSearchWrite): Promise<void> {
  const { projectId, cacheKey, ...described } = params;
  await db
    .insert(savedSearches)
    .values({
      id: crypto.randomUUID(),
      projectId,
      cacheKey,
      ...described,
      createdAt: new Date().toISOString(),
    })
    .onConflictDoUpdate({
      target: [savedSearches.projectId, savedSearches.cacheKey],
      set: described,
    });
}

async function list(projectId: string, limit: number): Promise<SavedSearch[]> {
  const rows = await db
    .select(columns)
    .from(savedSearches)
    .where(eq(savedSearches.projectId, projectId))
    // Matches saved_searches_project_fetched_idx; `id` makes the order total.
    .orderBy(desc(savedSearches.fetchedAt), desc(savedSearches.id))
    .limit(limit);
  return rows.map(toSavedSearch);
}

/** The R2 key too: only the snapshot read needs it, so the list never returns it. */
async function get(
  projectId: string,
  searchId: string,
): Promise<(SavedSearch & { cacheKey: string }) | null> {
  const [row] = await db
    .select({ ...columns, cacheKey: savedSearches.cacheKey })
    .from(savedSearches)
    .where(
      and(
        eq(savedSearches.id, searchId),
        eq(savedSearches.projectId, projectId),
      ),
    )
    .limit(1);
  return row ? { ...toSavedSearch(row), cacheKey: row.cacheKey } : null;
}

/** Removes the row only. The cached result in R2 is never touched. */
async function remove(projectId: string, searchId: string): Promise<boolean> {
  const deleted = await db
    .delete(savedSearches)
    .where(
      and(
        eq(savedSearches.id, searchId),
        eq(savedSearches.projectId, projectId),
      ),
    )
    .returning({ id: savedSearches.id });
  return deleted.length > 0;
}

export const SavedSearchRepository = { upsert, list, get, remove } as const;
