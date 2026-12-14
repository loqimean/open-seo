import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { projects } from "./app.schema";

// ============================================================================
// Saved searches: one row per result the app has written to the R2 cache, so a
// person can find and reopen it without the browser's localStorage. The row
// is a pointer plus the query that made it; the result itself stays in R2 and
// is never copied here, so deleting a row never deletes a cached result.
// ============================================================================

export const savedSearches = sqliteTable(
  "saved_searches",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    // keyword | domain | backlinks | serp (SAVED_SEARCH_TYPES).
    type: text("type").notNull(),
    // The cache namespace without its version suffix (SAVED_SEARCH_KINDS).
    kind: text("kind").notNull(),
    // The domain, backlinks target or seed keyword. "Unknown query" for legacy
    // objects that carry none.
    query: text("query").notNull(),
    scope: text("scope"),
    locationCode: integer("location_code"),
    languageCode: text("language_code"),
    // Tab, page, sort or a content hint: what tells entries of one search apart.
    detail: text("detail"),
    // The R2 key under `dataforseo-cache/`. Unique per project: writing the
    // same result again refreshes this row instead of adding another.
    cacheKey: text("cache_key").notNull(),
    // Timestamps are ISO text on both dialects, stamped by the repository.
    fetchedAt: text("fetched_at").notNull(),
    expiresAt: text("expires_at"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("saved_searches_project_cache_key_idx").on(
      table.projectId,
      table.cacheKey,
    ),
    // The page's one list query: a project's searches, newest first.
    index("saved_searches_project_fetched_idx").on(
      table.projectId,
      table.fetchedAt,
      table.id,
    ),
  ],
);
