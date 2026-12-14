# Import cached results into Saved searches

OpenSEO lists every keyword, domain, backlinks and SERP result it caches on the project's **Saved searches** page. Results cached before that page existed aren't listed. This one-time script backfills them from an export of the R2 cache.

The script only prints SQL. It doesn't touch your database or your cache. You choose where the SQL runs.

## 1. Export the cache

Copy the objects under `dataforseo-cache/` out of your R2 bucket (or Docker volume) into one folder. Each object becomes two files with the same name:

- `<name>.json`: the cached result.
- `<name>.meta`: a JSON file with the object `key` (for example `dataforseo-cache/domain:overview:<hash>`), `uploaded` (epoch milliseconds) and `custom` (the object's custom metadata, including `expiresAt`).

## 2. Generate the SQL

Find the project id in the URL of any project page (`/p/<project id>/...`).

```sh
pnpm exec tsx scripts/import-saved-searches.ts \
  --backup /path/to/export \
  --project <project id> \
  --out import.sql
```

The summary on stderr tells you how many results were found, how many have an unknown query, and which objects were skipped (dashboard caches aren't saved searches).

## 3. Run it

SQLite (Docker) or D1:

```sh
sqlite3 /path/to/openseo.db < import.sql
pnpm exec wrangler d1 execute DB --remote --file import.sql
```

Postgres:

```sh
psql "$DATABASE_URL" -f import.sql
```

## What it imports

- Domain results carry their domain and fetch time, so they import in full.
- Backlinks results use the target stored in the overview. Row, top pages and referring domains pages name the target only through their URLs: the script uses the host most rows share, and labels the result "Unknown query" when none does.
- Keyword research and SERP results that don't name their seed keyword are labelled "Unknown query", with the result count and a few example keywords so you can still tell them apart.
- The date is the fetch time stored in the result, or the time R2 stored the object.

## Running it again

Safe. Each row is inserted with `ON CONFLICT (project_id, cache_key) DO NOTHING`, so a second run, or a run after the app has saved the same result with its full query details, changes nothing.

Imported results open from the cache without calling DataForSEO. If the object is no longer in R2, the entry says so.
