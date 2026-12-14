/**
 * Backfill the Saved searches page from cached results exported out of R2.
 *
 * Reads a folder of `<name>.json` + `<name>.meta` pairs (the R2 objects under
 * `dataforseo-cache/` and their metadata) and writes one idempotent SQL
 * INSERT per result into the `saved_searches` table. It prints SQL and
 * changes nothing itself: you decide where it runs. See
 * docs/SAVED_SEARCHES_IMPORT.md.
 *
 * Usage:
 *   pnpm exec tsx scripts/import-saved-searches.ts \
 *     --backup /path/to/export --project <project id> [--out import.sql]
 */

import { writeFileSync } from "node:fs";
import process from "node:process";
import { parseArgs } from "./cli-utils";
import {
  buildImportSql,
  readBackup,
  toImportRow,
  type ImportRow,
} from "./saved-searches-import";

const args = parseArgs(process.argv.slice(2));

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const backup = args.backup;
const projectId = args.project;
if (!backup || backup === "true" || !projectId || projectId === "true") {
  fail(
    "Usage: tsx scripts/import-saved-searches.ts --backup <dir> --project <project id> [--out <file.sql>]",
  );
}
if (!/^[\w-]+$/.test(projectId)) fail(`Not a project id: ${projectId}`);

const { objects, unreadable } = readBackup(backup);
const rows: ImportRow[] = [];
const skipped: string[] = [];
for (const object of objects) {
  const row = toImportRow(object);
  if (row) rows.push(row);
  else skipped.push(object.key);
}

const statements = buildImportSql(projectId, rows, new Date().toISOString());
const sql = `${statements.join("\n")}\n`;
if (args.out && args.out !== "true") writeFileSync(args.out, sql);
else process.stdout.write(sql);

const unknown = rows.filter((row) => row.query === "Unknown query").length;
console.error(
  `${rows.length} saved searches (${unknown} with an unknown query), ${skipped.length} objects skipped, ${unreadable.length} unreadable.`,
);
for (const key of skipped) console.error(`  skipped ${key}`);
for (const name of unreadable) console.error(`  unreadable ${name}`);
