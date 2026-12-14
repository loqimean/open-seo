import {
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { projects } from "./app.schema";

// Postgres mirror of the saved_searches table. Column notes: see
// ../saved-searches.schema.ts.
export const savedSearches = pgTable(
  "saved_searches",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    kind: text("kind").notNull(),
    query: text("query").notNull(),
    scope: text("scope"),
    locationCode: integer("location_code"),
    languageCode: text("language_code"),
    detail: text("detail"),
    cacheKey: text("cache_key").notNull(),
    fetchedAt: text("fetched_at").notNull(),
    expiresAt: text("expires_at"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("saved_searches_project_cache_key_idx").on(
      table.projectId,
      table.cacheKey,
    ),
    index("saved_searches_project_fetched_idx").on(
      table.projectId,
      table.fetchedAt,
      table.id,
    ),
  ],
);
