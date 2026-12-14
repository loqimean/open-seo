import { z } from "zod";
import type {
  SavedSearchKind,
  SavedSearchSnapshot,
} from "@/types/schemas/saved-searches";

// Turns a cached result into the facts and table the Saved searches page
// shows. The schemas are deliberately loose and local: they read what the page
// displays, tolerate entries written by older versions of a feature, and keep
// this module free of the services (and their Workers imports) that wrote the
// entries.

const TABLE_ROW_CAP = 100;

const num = z.number().nullable().optional();
const str = z.string().nullable().optional();

const domainOverviewSchema = z.object({
  domain: z.string(),
  organicTraffic: num,
  organicKeywords: num,
});

const domainKeywordsPageSchema = z.object({
  totalCount: num,
  page: z.number().optional(),
  keywords: z.array(
    z.object({
      keyword: z.string(),
      position: num,
      searchVolume: num,
      traffic: num,
      keywordDifficulty: num,
      relativeUrl: str,
    }),
  ),
});

const domainPagesPageSchema = z.object({
  totalCount: num,
  page: z.number().optional(),
  pages: z.array(
    z.object({
      page: z.string(),
      organicTraffic: num,
      keywords: num,
    }),
  ),
});

const backlinksOverviewSchema = z.object({
  overview: z.object({
    displayTarget: z.string().optional(),
    summary: z.object({
      rank: num,
      backlinks: num,
      referringPages: num,
      referringDomains: num,
      backlinksSpamScore: num,
    }),
  }),
});

const backlinksRowsSchema = z.object({
  totalCount: num,
  rows: z.array(
    z.object({
      domainFrom: str,
      urlFrom: str,
      urlTo: str,
      anchor: str,
      isDofollow: z.boolean().optional(),
      rank: num,
    }),
  ),
});

const referringDomainsSchema = z.object({
  totalCount: num,
  rows: z.array(
    z.object({
      domain: str,
      backlinks: num,
      referringPages: num,
      rank: num,
      spamScore: num,
    }),
  ),
});

const topPagesSchema = z.object({
  totalCount: num,
  rows: z.array(
    z.object({
      page: str,
      backlinks: num,
      referringDomains: num,
      rank: num,
    }),
  ),
});

const keywordResearchSchema = z.object({
  source: z.string().optional(),
  rows: z.array(
    z.object({
      keyword: z.string(),
      searchVolume: num,
      cpc: num,
      keywordDifficulty: num,
      intent: str,
    }),
  ),
});

const serpAnalysisSchema = z.object({
  requestedKeyword: z.string().optional(),
  depth: z.number().optional(),
  items: z.array(
    z.object({
      rank: z.number(),
      domain: str,
      title: str,
      url: str,
    }),
  ),
});

// The raw receipt of a SERP read: DataForSEO's own item shape.
const serpReadSchema = z.object({
  items: z.array(
    z.object({
      rank_group: z.coerce.number().optional(),
      domain: str,
      title: str,
      url: str,
    }),
  ),
});

function n(value: number | null | undefined): string {
  return value == null ? "-" : value.toLocaleString("en-US");
}

function t(value: string | null | undefined): string {
  return value ? value : "-";
}

function capped(rows: string[][]): {
  rows: string[][];
  omittedRows: number;
} {
  return {
    rows: rows.slice(0, TABLE_ROW_CAP),
    omittedRows: Math.max(0, rows.length - TABLE_ROW_CAP),
  };
}

function withTable(
  stats: SavedSearchSnapshot["stats"],
  columns: string[],
  rows: string[][],
): SavedSearchSnapshot {
  const { rows: shown, omittedRows } = capped(rows);
  return { stats, table: { columns, rows: shown }, omittedRows };
}

/**
 * Null when `data` doesn't have the shape `kind` writes, so the page can say
 * the saved result can't be shown instead of rendering garbage.
 */
export function describeSavedResult(
  kind: SavedSearchKind,
  data: unknown,
): SavedSearchSnapshot | null {
  switch (kind) {
    case "domain:overview": {
      const r = domainOverviewSchema.safeParse(data);
      if (!r.success) return null;
      return {
        stats: [
          { label: "Domain", value: r.data.domain },
          { label: "Organic traffic", value: n(r.data.organicTraffic) },
          { label: "Organic keywords", value: n(r.data.organicKeywords) },
        ],
        table: null,
        omittedRows: 0,
      };
    }
    case "domain:keywords-page": {
      const r = domainKeywordsPageSchema.safeParse(data);
      if (!r.success) return null;
      return withTable(
        [
          { label: "Keywords found", value: n(r.data.totalCount) },
          { label: "Page", value: n(r.data.page ?? 1) },
        ],
        ["Keyword", "Position", "Volume", "Traffic", "KD", "URL"],
        r.data.keywords.map((k) => [
          k.keyword,
          n(k.position),
          n(k.searchVolume),
          n(k.traffic),
          n(k.keywordDifficulty),
          t(k.relativeUrl),
        ]),
      );
    }
    case "domain:pages-page": {
      const r = domainPagesPageSchema.safeParse(data);
      if (!r.success) return null;
      return withTable(
        [
          { label: "Pages found", value: n(r.data.totalCount) },
          { label: "Page", value: n(r.data.page ?? 1) },
        ],
        ["Page", "Traffic", "Keywords"],
        r.data.pages.map((p) => [p.page, n(p.organicTraffic), n(p.keywords)]),
      );
    }
    case "backlinks:overview": {
      const r = backlinksOverviewSchema.safeParse(data);
      if (!r.success) return null;
      const { summary, displayTarget } = r.data.overview;
      return {
        stats: [
          ...(displayTarget ? [{ label: "Target", value: displayTarget }] : []),
          { label: "Backlinks", value: n(summary.backlinks) },
          { label: "Referring domains", value: n(summary.referringDomains) },
          { label: "Referring pages", value: n(summary.referringPages) },
          { label: "Rank", value: n(summary.rank) },
          { label: "Spam score", value: n(summary.backlinksSpamScore) },
        ],
        table: null,
        omittedRows: 0,
      };
    }
    case "backlinks:rows-page": {
      const r = backlinksRowsSchema.safeParse(data);
      if (!r.success) return null;
      return withTable(
        [{ label: "Backlinks found", value: n(r.data.totalCount) }],
        [
          "Source domain",
          "Source URL",
          "Target URL",
          "Anchor",
          "Follow",
          "Rank",
        ],
        r.data.rows.map((row) => [
          t(row.domainFrom),
          t(row.urlFrom),
          t(row.urlTo),
          t(row.anchor),
          row.isDofollow == null ? "-" : row.isDofollow ? "Yes" : "No",
          n(row.rank),
        ]),
      );
    }
    case "backlinks:referring-domains-page": {
      const r = referringDomainsSchema.safeParse(data);
      if (!r.success) return null;
      return withTable(
        [{ label: "Referring domains found", value: n(r.data.totalCount) }],
        ["Domain", "Backlinks", "Referring pages", "Rank", "Spam score"],
        r.data.rows.map((row) => [
          t(row.domain),
          n(row.backlinks),
          n(row.referringPages),
          n(row.rank),
          n(row.spamScore),
        ]),
      );
    }
    case "backlinks:top-pages-page": {
      const r = topPagesSchema.safeParse(data);
      if (!r.success) return null;
      return withTable(
        [{ label: "Pages found", value: n(r.data.totalCount) }],
        ["Page", "Backlinks", "Referring domains", "Rank"],
        r.data.rows.map((row) => [
          t(row.page),
          n(row.backlinks),
          n(row.referringDomains),
          n(row.rank),
        ]),
      );
    }
    case "kw:research": {
      const r = keywordResearchSchema.safeParse(data);
      if (!r.success) return null;
      return withTable(
        [
          { label: "Keywords", value: n(r.data.rows.length) },
          ...(r.data.source ? [{ label: "Source", value: r.data.source }] : []),
        ],
        ["Keyword", "Volume", "CPC", "KD", "Intent"],
        r.data.rows.map((row) => [
          row.keyword,
          n(row.searchVolume),
          row.cpc == null ? "-" : row.cpc.toFixed(2),
          n(row.keywordDifficulty),
          t(row.intent),
        ]),
      );
    }
    case "serp:analysis": {
      const r = serpAnalysisSchema.safeParse(data);
      if (!r.success) return null;
      return withTable(
        [
          ...(r.data.requestedKeyword
            ? [{ label: "Keyword", value: r.data.requestedKeyword }]
            : []),
          { label: "Results", value: n(r.data.items.length) },
        ],
        ["#", "Domain", "Title", "URL"],
        r.data.items.map((item) => [
          String(item.rank),
          t(item.domain),
          t(item.title),
          t(item.url),
        ]),
      );
    }
    case "serp:analysis-reads": {
      const r = serpReadSchema.safeParse(data);
      if (!r.success) return null;
      return withTable(
        [{ label: "Results", value: n(r.data.items.length) }],
        ["#", "Domain", "Title", "URL"],
        r.data.items.map((item) => [
          item.rank_group == null ? "-" : String(item.rank_group),
          t(item.domain),
          t(item.title),
          t(item.url),
        ]),
      );
    }
  }
}
