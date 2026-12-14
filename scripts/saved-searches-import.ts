import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  SAVED_SEARCH_KINDS,
  UNKNOWN_SAVED_SEARCH_QUERY,
  type SavedSearchKind,
  type SavedSearchType,
} from "../src/types/schemas/saved-searches";

// Reads cached DataForSEO results (`dataforseo-cache/<namespace>:<hash>`, as
// exported from R2 to `<name>.json` plus a `<name>.meta` file) and turns each
// into a saved_searches row, so results cached before the Saved searches page
// existed show up on it. Pure functions here; the CLI is import-saved-searches.ts.

const CACHE_PREFIX = "dataforseo-cache/";

/** One exported R2 object: its key and soft-TTL stamps, and the JSON it held. */
export type LegacyObject = {
  key: string;
  /** When R2 stored it, in epoch milliseconds. */
  uploadedMs: number | null;
  expiresAt: string | null;
  /** The object's custom metadata, which new versions stamp with the query. */
  metadata: Record<string, string>;
  data: unknown;
};

export type ImportRow = {
  cacheKey: string;
  type: SavedSearchType;
  kind: SavedSearchKind;
  query: string;
  scope: string | null;
  locationCode: number | null;
  languageCode: string | null;
  detail: string | null;
  fetchedAt: string;
  expiresAt: string | null;
};

const TYPE_BY_NAMESPACE: Record<string, SavedSearchType> = {
  domain: "domain",
  backlinks: "backlinks",
  kw: "keyword",
  serp: "serp",
};

/**
 * `dataforseo-cache/backlinks:overview:v2:<hash>` is the `backlinks:overview`
 * kind: the version segment isn't part of it. Null for anything that isn't a
 * saved search (dashboard caches, receipts for other features).
 */
export function kindFromKey(key: string): SavedSearchKind | null {
  const bare = key.startsWith(CACHE_PREFIX)
    ? key.slice(CACHE_PREFIX.length)
    : key;
  const withoutHash = bare.slice(0, bare.lastIndexOf(":"));
  const kind = withoutHash.replace(/:v\d+$/, "");
  return SAVED_SEARCH_KINDS.find((candidate) => candidate === kind) ?? null;
}

type Obj = Record<string, unknown>;

function asObject(value: unknown): Obj | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Obj)
    : null;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function rowsOf(data: Obj, field: string): Obj[] {
  const rows = data[field];
  return Array.isArray(rows)
    ? rows.flatMap((row) => {
        const object = asObject(row);
        return object ? [object] : [];
      })
    : [];
}

function hostOf(url: unknown): string | null {
  const text = str(url);
  if (!text) return null;
  try {
    return new URL(text).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** The host most of the values share, when one clearly does. */
function commonHost(urls: unknown[]): string | null {
  const counts = new Map<string, number>();
  for (const url of urls) {
    const host = hostOf(url);
    if (host) counts.set(host, (counts.get(host) ?? 0) + 1);
  }
  const [top] = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return top && top[1] * 2 > urls.length ? top[0] : null;
}

function examples(values: unknown[], count = 3): string {
  return values
    .flatMap((value) => str(value) ?? [])
    .slice(0, count)
    .join(", ");
}

type Identity = Pick<ImportRow, "query" | "scope" | "detail"> & {
  fetchedAt?: string | null;
};

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

function pageDetail(data: Obj, noun: string, rows: Obj[]): string {
  const page = typeof data.page === "number" ? data.page : 1;
  return `Page ${page}, ${plural(rows.length, noun)}`;
}

/**
 * What a result says about the search that made it. A query the object doesn't
 * carry is inferred where the content makes it clear, and is otherwise
 * "Unknown query" with a hint about the content, so the entry is still findable.
 */
function identify(kind: SavedSearchKind, data: Obj): Identity {
  switch (kind) {
    case "domain:overview":
      return {
        query: str(data.domain) ?? UNKNOWN_SAVED_SEARCH_QUERY,
        scope: null,
        detail: null,
        fetchedAt: str(data.fetchedAt),
      };
    case "domain:keywords-page": {
      const rows = rowsOf(data, "keywords");
      return {
        query: str(data.domain) ?? UNKNOWN_SAVED_SEARCH_QUERY,
        scope: null,
        detail: pageDetail(data, "keyword", rows),
        fetchedAt: str(data.fetchedAt),
      };
    }
    case "domain:pages-page": {
      const rows = rowsOf(data, "pages");
      return {
        query: str(data.domain) ?? UNKNOWN_SAVED_SEARCH_QUERY,
        scope: null,
        detail: pageDetail(data, "page", rows),
        fetchedAt: str(data.fetchedAt),
      };
    }
    case "backlinks:overview": {
      const overview = asObject(data.overview) ?? {};
      return {
        query:
          str(overview.displayTarget) ??
          str(overview.target) ??
          UNKNOWN_SAVED_SEARCH_QUERY,
        scope: str(overview.scope),
        detail: null,
        fetchedAt: str(overview.fetchedAt),
      };
    }
    case "backlinks:rows-page": {
      const rows = rowsOf(data, "rows");
      return {
        query:
          commonHost(rows.map((row) => row.urlTo)) ??
          UNKNOWN_SAVED_SEARCH_QUERY,
        scope: null,
        detail: pageDetail(data, "backlink", rows),
        fetchedAt: str(data.fetchedAt),
      };
    }
    case "backlinks:top-pages-page": {
      const rows = rowsOf(data, "rows");
      return {
        query:
          commonHost(rows.map((row) => row.page)) ?? UNKNOWN_SAVED_SEARCH_QUERY,
        scope: null,
        detail: pageDetail(data, "page", rows),
        fetchedAt: str(data.fetchedAt),
      };
    }
    case "backlinks:referring-domains-page": {
      // Referring domains name the linking sites, never the target.
      const rows = rowsOf(data, "rows");
      const hint = examples(rows.map((row) => row.domain));
      return {
        query: UNKNOWN_SAVED_SEARCH_QUERY,
        scope: null,
        detail: `${pageDetail(data, "referring domain", rows)}${hint ? `, e.g. ${hint}` : ""}`,
        fetchedAt: str(data.fetchedAt),
      };
    }
    case "kw:research": {
      const rows = rowsOf(data, "rows");
      const hint = examples(rows.map((row) => row.keyword));
      return {
        query: UNKNOWN_SAVED_SEARCH_QUERY,
        scope: null,
        detail: `${plural(rows.length, "keyword")}${hint ? `, e.g. ${hint}` : ""}`,
      };
    }
    case "serp:analysis": {
      const depth = typeof data.depth === "number" ? `Top ${data.depth}` : null;
      return {
        query: str(data.requestedKeyword) ?? UNKNOWN_SAVED_SEARCH_QUERY,
        scope: null,
        detail: depth,
      };
    }
    case "serp:analysis-reads": {
      // The raw receipt of a SERP read: results, but not the keyword.
      const rows = rowsOf(data, "items");
      const hint = examples(
        rows.map((row) => row.domain),
        2,
      );
      return {
        query: UNKNOWN_SAVED_SEARCH_QUERY,
        scope: null,
        detail: `${plural(rows.length, "result")}${hint ? `, top: ${hint}` : ""}`,
      };
    }
  }
}

function numberOrNull(value: string | undefined): number | null {
  if (value === undefined || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function decode(value: string | undefined): string | null {
  if (value === undefined) return null;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * The saved-search row for one cached object, or null when it isn't one (a
 * dashboard cache, or data of a shape the kind can't have). Metadata stamped
 * by the app, when present, wins over what the content suggests.
 */
export function toImportRow(object: LegacyObject): ImportRow | null {
  const kind = kindFromKey(object.key);
  const data = asObject(object.data);
  if (!kind || !data) return null;

  const identity = identify(kind, data);
  const namespace = kind.split(":")[0];
  const meta = object.metadata;
  const uploaded =
    object.uploadedMs === null
      ? null
      : new Date(object.uploadedMs).toISOString();
  const fetchedAt =
    meta.fetchedAt ?? identity.fetchedAt ?? uploaded ?? object.expiresAt;
  if (!fetchedAt) return null;

  return {
    cacheKey: object.key.startsWith(CACHE_PREFIX)
      ? object.key.slice(CACHE_PREFIX.length)
      : object.key,
    type: TYPE_BY_NAMESPACE[namespace],
    kind,
    query: decode(meta.query) ?? identity.query,
    scope: meta.scope ?? identity.scope,
    locationCode: numberOrNull(meta.locationCode),
    languageCode: meta.languageCode ?? null,
    detail: decode(meta.detail) ?? identity.detail,
    fetchedAt,
    expiresAt: object.expiresAt,
  };
}

function quote(value: string | number | null): string {
  if (value === null) return "NULL";
  if (typeof value === "number") return String(value);
  return `'${value.replaceAll("'", "''")}'`;
}

/**
 * One idempotent INSERT per row, valid on SQLite (D1) and Postgres. A row that
 * already exists for the project and cache key is left alone, so re-running the
 * import, or running it after the app has saved the same result with its full
 * query details, never overwrites anything.
 */
export function buildImportSql(
  projectId: string,
  rows: ImportRow[],
  createdAt: string,
  newId: () => string = () => crypto.randomUUID(),
): string[] {
  return rows.map(
    (row) =>
      `INSERT INTO saved_searches (id, project_id, type, kind, query, scope, location_code, language_code, detail, cache_key, fetched_at, expires_at, created_at) VALUES (${[
        newId(),
        projectId,
        row.type,
        row.kind,
        row.query,
        row.scope,
        row.locationCode,
        row.languageCode,
        row.detail,
        row.cacheKey,
        row.fetchedAt,
        row.expiresAt,
        createdAt,
      ]
        .map(quote)
        .join(", ")}) ON CONFLICT (project_id, cache_key) DO NOTHING;`,
  );
}

/** Reads an export folder of `<name>.json` + `<name>.meta` pairs. */
export function readBackup(dir: string): {
  objects: LegacyObject[];
  unreadable: string[];
} {
  const objects: LegacyObject[] = [];
  const unreadable: string[] = [];
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith(".meta")) continue;
    const name = file.slice(0, -".meta".length);
    try {
      const meta = asObject(JSON.parse(readFileSync(join(dir, file), "utf8")));
      const key = str(meta?.key);
      if (!meta || !key) throw new Error("no key");
      const custom = asObject(meta.custom) ?? {};
      objects.push({
        key,
        uploadedMs: typeof meta.uploaded === "number" ? meta.uploaded : null,
        expiresAt: str(custom.expiresAt),
        metadata: Object.fromEntries(
          Object.entries(custom).flatMap(([name, value]) =>
            typeof value === "string" ? [[name, value]] : [],
          ),
        ),
        data: JSON.parse(readFileSync(join(dir, `${name}.json`), "utf8")),
      });
    } catch {
      unreadable.push(name);
    }
  }
  return { objects, unreadable };
}
