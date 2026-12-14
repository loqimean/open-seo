import { useMemo, useSyncExternalStore } from "react";
import {
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { StaleNotice } from "@/client/components/optic";
import { useCacheRefresh } from "@/client/lib/cache-refresh";

function staleFetchedAt(data: unknown): string | null {
  if (typeof data !== "object" || data === null || !("stale" in data)) {
    return null;
  }
  const { stale } = data;
  if (typeof stale !== "object" || stale === null || !("fetchedAt" in stale)) {
    return null;
  }
  return typeof stale.fetchedAt === "string" ? stale.fetchedAt : null;
}

/** The oldest saved copy among the page's mounted queries, or null when all are live. */
function oldestStale(
  queryClient: QueryClient,
  prefixes: QueryKey[],
): string | null {
  let oldest: string | null = null;
  for (const queryKey of prefixes) {
    for (const query of queryClient.getQueryCache().findAll({ queryKey })) {
      if (query.getObserversCount() === 0) continue;
      const fetchedAt = staleFetchedAt(query.state.data);
      if (fetchedAt && (oldest === null || fetchedAt < oldest)) {
        oldest = fetchedAt;
      }
    }
  }
  return oldest;
}

/**
 * The page-level banner for results served from an expired saved copy. It
 * watches the page's queries (matched by key prefix) rather than one result,
 * so a summary and a table that are both stale share one notice, and its
 * Refresh refetches them all as live, paid requests.
 */
export function CacheStaleNotice({
  projectId,
  queries,
}: {
  projectId: string;
  /** Query key roots to watch, a module-level constant so it stays stable. */
  queries: readonly string[];
}) {
  const queryClient = useQueryClient();
  const stable = useMemo<QueryKey[]>(
    () => queries.map((root) => [root, projectId]),
    [queries, projectId],
  );
  const fetchedAt = useSyncExternalStore(
    (onChange) => queryClient.getQueryCache().subscribe(onChange),
    () => oldestStale(queryClient, stable),
    () => null,
  );
  const { refresh, isRefreshing } = useCacheRefresh(stable);
  if (!fetchedAt) return null;
  return (
    <StaleNotice
      fetchedAt={fetchedAt}
      onRefresh={() => void refresh()}
      refreshing={isRefreshing}
    />
  );
}
