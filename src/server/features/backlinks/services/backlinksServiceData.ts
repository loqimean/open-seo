import { getDomain } from "tldts";
import { z } from "zod";
import type { BillingCustomerContext } from "@/server/billing/subscription";
import type { CreditFeature } from "@/shared/billing-credit-features";
import {
  createDataforseoClient,
  normalizeBacklinksTarget,
} from "@/server/lib/dataforseo";
import type {
  BacklinksLookupInput,
  BacklinksRowsPageInput,
  BacklinksSpamFilterOptions,
  ReferringDomainsPageInput,
  TopPagesPageInput,
} from "@/types/schemas/backlinks";

import {
  backlinksOverviewSchema,
  backlinksRowsPageResultSchema,
  referringDomainsPageResultSchema,
  topPagesPageResultSchema,
  type BacklinksOverviewResult,
  type BacklinksRowsPageResult,
  type ReferringDomainsPageResult,
  type TopPagesPageResult,
} from "@/server/features/backlinks/services/backlinksOverviewSchema";
import {
  buildBacklinksRowsApiFilters,
  buildBacklinksRowsOrderBy,
  buildReferringDomainsApiFilters,
  buildReferringDomainsOrderBy,
  buildTopPagesApiFilters,
  buildTopPagesOrderBy,
} from "@/server/features/backlinks/services/backlinksApiFilters";
import {
  buildBacklinksScopeFilter,
  countExpressionConditions,
  prependScopeClauses,
} from "@/server/lib/dataforseo/researchScopeFilters";
import {
  buildBacklinksDateRange,
  buildOverviewResult,
} from "@/server/features/backlinks/services/backlinksOverviewBuilder";
import { buildSubfolderOverview } from "@/server/features/backlinks/services/backlinksSubfolderOverview";
import {
  buildPageResult,
  mapBacklinksRows,
  mapReferringDomainsRows,
  mapTopPagesRows,
} from "@/server/features/backlinks/services/backlinksRowMappers";
import { assertFilterConditionBudget } from "@/server/lib/dataforseo/filters";
import { AppError } from "@/server/lib/errors";
import type { CacheHit } from "@/server/lib/r2-cache";
import type { CachePolicy } from "@/shared/cache-policy";
import type { SearchDescriptor } from "@/server/features/saved-searches/services/SavedSearchService";
import type { WithStale } from "@/types/schemas/saved-searches";

// The page-request schemas carry projectId for the web middleware; the
// service layer is organization-scoped and never reads it.
export type BacklinksRowsPageServiceInput = Omit<
  BacklinksRowsPageInput,
  "projectId"
>;
export type ReferringDomainsPageServiceInput = Omit<
  ReferringDomainsPageInput,
  "projectId"
>;
export type TopPagesPageServiceInput = Omit<TopPagesPageInput, "projectId">;

const BACKLINKS_OVERVIEW_TTL_SECONDS = 6 * 60 * 60;
const BACKLINKS_TAB_TTL_SECONDS = 6 * 60 * 60;

const backlinksOverviewCacheSchema = z.object({
  overview: backlinksOverviewSchema,
});

/** Where one result lives: the cache, its key, and how stale reads behave. */
export type BacklinksCacheSlot = {
  cache: BacklinksCache;
  key: string;
  policy?: CachePolicy;
};

export type BacklinksCache = {
  get(key: string, policy: CachePolicy): Promise<CacheHit | null>;
  set(
    key: string,
    data: unknown,
    ttlSeconds: number,
    search: SearchDescriptor,
  ): Promise<void>;
};

type BacklinksSearchKind = Extract<
  SearchDescriptor["kind"],
  `backlinks:${string}`
>;

/** The saved-search record for one backlinks result. */
function describeSearch(
  kind: BacklinksSearchKind,
  target: ReturnType<typeof normalizeBacklinksTarget>,
  billingCustomer: BillingCustomerContext,
  detail?: string,
): SearchDescriptor {
  return {
    projectId: billingCustomer.projectId,
    type: "backlinks",
    kind,
    query: target.displayTarget,
    scope: target.scope,
    detail,
  };
}

function describePage(input: {
  page: number;
  sortField: string;
  sortOrder: string;
}): string {
  return `Page ${input.page}, by ${input.sortField} ${input.sortOrder}`;
}

/** Marks a hit that is past its TTL; a fresh one comes back untouched. */
function withStale<T extends object>(
  data: T,
  hit: CacheHit | null,
  fetchedAt: string,
): WithStale<T> {
  return hit?.stale ? { ...data, stale: { fetchedAt } } : data;
}

export async function profileBacklinksOverview(
  slot: BacklinksCacheSlot,
  input: BacklinksLookupInput,
  billingCustomer: BillingCustomerContext,
  creditFeature?: CreditFeature,
): Promise<WithStale<{ overview: BacklinksOverviewResult }>> {
  const hit = await slot.cache.get(slot.key, slot.policy ?? "fresh");
  const cached = backlinksOverviewCacheSchema.safeParse(hit?.data);
  if (cached.success) {
    return withStale(
      { overview: cached.data.overview },
      hit,
      cached.data.overview.fetchedAt,
    );
  }

  const dataforseo = createDataforseoClient(billingCustomer);

  const now = new Date();
  const normalizedTarget = normalizeBacklinksTarget(input.target, {
    scope: input.scope,
  });
  const search = describeSearch(
    "backlinks:overview",
    normalizedTarget,
    billingCustomer,
  );

  if (normalizedTarget.scope === "subfolder") {
    const overview = await buildSubfolderOverview(
      dataforseo,
      normalizedTarget,
      now,
      creditFeature,
    );
    await cacheValue(
      slot,
      { overview },
      BACKLINKS_OVERVIEW_TTL_SECONDS,
      search,
    );
    return { overview };
  }

  const dateRange = buildBacklinksDateRange(now);

  const [summary, history] = await Promise.all([
    dataforseo.backlinks.summary({
      target: normalizedTarget.apiTarget,
      includeSubdomains: normalizedTarget.includeSubdomains,
      creditFeature,
    }),
    // history/live only accepts a hostname and has no include_subdomains field,
    // so trends are unavailable for a page and subdomain-inclusive otherwise.
    normalizedTarget.scope === "exact_url"
      ? Promise.resolve([])
      : dataforseo.backlinks
          .history({
            target: normalizedTarget.apiTarget,
            ...dateRange,
            creditFeature,
          })
          .catch((error: unknown) => {
            // History fails for some subdomains (health.oregonstate.edu) whose
            // summary loads fine; show the summary without trends.
            if (
              getDomain(normalizedTarget.apiTarget) ===
              normalizedTarget.apiTarget
            )
              throw error;
            console.warn(
              `[backlinks] history unavailable for ${normalizedTarget.apiTarget}:`,
              error,
            );
            return [];
          }),
  ]);

  const overview = buildOverviewResult({
    normalizedTarget,
    now,
    summary,
    history,
  });
  await cacheValue(slot, { overview }, BACKLINKS_OVERVIEW_TTL_SECONDS, search);

  return { overview };
}

export async function profileBacklinksRowsPage(
  slot: BacklinksCacheSlot,
  input: BacklinksRowsPageServiceInput,
  billingCustomer: BillingCustomerContext,
  spamOptions?: BacklinksSpamFilterOptions,
): Promise<WithStale<BacklinksRowsPageResult>> {
  const hit = await slot.cache.get(slot.key, slot.policy ?? "fresh");
  const cached = backlinksRowsPageResultSchema.safeParse(hit?.data);
  if (cached.success) {
    return withStale(cached.data, hit, cached.data.fetchedAt);
  }

  const dataforseo = createDataforseoClient(billingCustomer);
  const offset = (input.page - 1) * input.pageSize;

  const target = normalizeBacklinksTarget(input.target, { scope: input.scope });
  const scopeFilter = buildBacklinksScopeFilter("url_to", target);
  const userFilters = buildBacklinksRowsApiFilters(input.filters);
  // The scope group and the server-appended spam condition share the same
  // 8-condition budget as user filters.
  assertFilterConditionBudget(
    scopeFilter.conditionCount +
      countExpressionConditions(userFilters) +
      ((spamOptions?.hideSpam ?? true) ? 2 : 0),
  );
  const filters = prependScopeClauses(scopeFilter, userFilters);

  const response = await dataforseo.backlinks.rows({
    target: target.apiTarget,
    includeSubdomains: target.includeSubdomains,
    limit: input.pageSize,
    offset,
    orderBy: buildBacklinksRowsOrderBy(input.sortField, input.sortOrder),
    filters: filters.length > 0 ? filters : undefined,
    mode: input.mode,
    ...spamOptions,
  });

  const result = buildPageResult(input, offset, {
    rows: mapBacklinksRows(response.items),
    totalCount: response.totalCount,
  });
  await cacheValue(
    slot,
    result,
    BACKLINKS_TAB_TTL_SECONDS,
    describeSearch(
      "backlinks:rows-page",
      target,
      billingCustomer,
      describePage(input),
    ),
  );

  return result;
}

export async function profileReferringDomainsPage(
  slot: BacklinksCacheSlot,
  input: ReferringDomainsPageServiceInput,
  billingCustomer: BillingCustomerContext,
  spamOptions?: BacklinksSpamFilterOptions,
): Promise<WithStale<ReferringDomainsPageResult>> {
  const hit = await slot.cache.get(slot.key, slot.policy ?? "fresh");
  const cached = referringDomainsPageResultSchema.safeParse(hit?.data);
  if (cached.success) {
    return withStale(cached.data, hit, cached.data.fetchedAt);
  }

  const dataforseo = createDataforseoClient(billingCustomer);
  const offset = (input.page - 1) * input.pageSize;
  const filters = buildReferringDomainsApiFilters(input.filters);

  const target = normalizeBacklinksTarget(input.target, { scope: input.scope });
  // referring_domains has no URL field to filter on, so subfolder scope has no
  // accurate source for this breakdown (the count still comes from the
  // overview's filtered totals).
  if (target.scope === "subfolder") {
    throw new AppError(
      "VALIDATION_ERROR",
      "Referring domains can't be broken down for a subfolder — use the Backlinks tab, or switch to Domain or Subdomains scope.",
    );
  }

  const response = await dataforseo.backlinks.referringDomains({
    target: target.apiTarget,
    includeSubdomains: target.includeSubdomains,
    limit: input.pageSize,
    offset,
    orderBy: buildReferringDomainsOrderBy(input.sortField, input.sortOrder),
    filters: filters.length > 0 ? filters : undefined,
    ...spamOptions,
  });

  const result = buildPageResult(input, offset, {
    rows: mapReferringDomainsRows(response.items),
    totalCount: response.totalCount,
  });
  await cacheValue(
    slot,
    result,
    BACKLINKS_TAB_TTL_SECONDS,
    describeSearch(
      "backlinks:referring-domains-page",
      target,
      billingCustomer,
      describePage(input),
    ),
  );

  return result;
}

export async function profileTopPagesPage(
  slot: BacklinksCacheSlot,
  input: TopPagesPageServiceInput,
  billingCustomer: BillingCustomerContext,
): Promise<WithStale<TopPagesPageResult>> {
  const hit = await slot.cache.get(slot.key, slot.policy ?? "fresh");
  const cached = topPagesPageResultSchema.safeParse(hit?.data);
  if (cached.success) {
    return withStale(cached.data, hit, cached.data.fetchedAt);
  }

  const dataforseo = createDataforseoClient(billingCustomer);
  const offset = (input.page - 1) * input.pageSize;

  const target = normalizeBacklinksTarget(input.target, { scope: input.scope });
  const scopeFilter = buildBacklinksScopeFilter("url", target);
  const userFilters = buildTopPagesApiFilters(input.filters);
  assertFilterConditionBudget(
    scopeFilter.conditionCount + countExpressionConditions(userFilters),
  );
  const filters = prependScopeClauses(scopeFilter, userFilters);

  const response = await dataforseo.backlinks.domainPages({
    target: target.apiTarget,
    includeSubdomains: target.includeSubdomains,
    limit: input.pageSize,
    offset,
    orderBy: buildTopPagesOrderBy(input.sortField, input.sortOrder),
    filters: filters.length > 0 ? filters : undefined,
  });

  const result = buildPageResult(input, offset, {
    rows: mapTopPagesRows(response.items),
    totalCount: response.totalCount,
  });
  await cacheValue(
    slot,
    result,
    BACKLINKS_TAB_TTL_SECONDS,
    describeSearch(
      "backlinks:top-pages-page",
      target,
      billingCustomer,
      describePage(input),
    ),
  );

  return result;
}

async function cacheValue(
  slot: BacklinksCacheSlot,
  data: unknown,
  ttlSeconds: number,
  search: SearchDescriptor,
) {
  await slot.cache
    .set(slot.key, data, ttlSeconds, search)
    .catch((error: unknown) => {
      console.error("backlinks.cache-write failed:", error);
    });
}
