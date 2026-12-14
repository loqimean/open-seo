import { z } from "zod";

// Shared vocabulary for saved searches: the server writes them whenever a
// result lands in the R2 cache, the Saved searches page reads them, and the
// import script maps legacy cache objects onto the same shape.

export const SAVED_SEARCH_TYPES = [
  "keyword",
  "domain",
  "backlinks",
  "serp",
] as const;
export type SavedSearchType = (typeof SAVED_SEARCH_TYPES)[number];

/**
 * The cache namespace a saved result lives in, minus any version suffix
 * (`backlinks:overview:v2` is `backlinks:overview`). It decides how the page
 * describes the result and which schema reads it back.
 */
export const SAVED_SEARCH_KINDS = [
  "domain:overview",
  "domain:keywords-page",
  "domain:pages-page",
  "backlinks:overview",
  "backlinks:rows-page",
  "backlinks:referring-domains-page",
  "backlinks:top-pages-page",
  "kw:research",
  "serp:analysis",
  "serp:analysis-reads",
] as const;
export type SavedSearchKind = (typeof SAVED_SEARCH_KINDS)[number];

export const SAVED_SEARCH_TYPE_LABELS: Record<SavedSearchType, string> = {
  keyword: "Keywords",
  domain: "Domain",
  backlinks: "Backlinks",
  serp: "SERP",
};

export const SAVED_SEARCH_KIND_LABELS: Record<SavedSearchKind, string> = {
  "domain:overview": "Domain overview",
  "domain:keywords-page": "Domain keywords",
  "domain:pages-page": "Domain pages",
  "backlinks:overview": "Backlinks overview",
  "backlinks:rows-page": "Backlinks",
  "backlinks:referring-domains-page": "Referring domains",
  "backlinks:top-pages-page": "Top pages",
  "kw:research": "Keyword research",
  "serp:analysis": "SERP analysis",
  "serp:analysis-reads": "SERP read",
};

/** The query shown when a legacy cache object carries no identifiable one. */
export const UNKNOWN_SAVED_SEARCH_QUERY = "Unknown query";

/** Set on a result served from an expired cache entry. */
export type StaleInfo = { fetchedAt: string };
export type WithStale<T> = T & { stale?: StaleInfo };

export const savedSearchRefSchema = z.object({
  projectId: z.string().min(1),
  searchId: z.string().min(1),
});

export const listSavedSearchesSchema = z.object({
  projectId: z.string().min(1),
});

export type SavedSearch = {
  id: string;
  projectId: string;
  type: SavedSearchType;
  kind: SavedSearchKind;
  query: string;
  scope: string | null;
  locationCode: number | null;
  languageCode: string | null;
  /** What distinguishes this entry from others of the same search: a tab, page, sort. */
  detail: string | null;
  fetchedAt: string;
  expiresAt: string | null;
};

/** What a saved result looks like on the page: facts, then an optional table. */
export type SavedSearchSnapshot = {
  stats: Array<{ label: string; value: string }>;
  table: { columns: string[]; rows: string[][] } | null;
  /** Rows beyond the table's cap, so the page can say it shows a part. */
  omittedRows: number;
};
