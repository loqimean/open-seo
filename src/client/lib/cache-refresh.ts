import { partialMatchKey, type QueryKey } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { toast } from "sonner";

// A search page shows the saved copy of a result, expired or not, and only buys
// a new one when the person clicks Refresh. This is how that click reaches the
// query functions: the button registers a key prefix, refetches the active
// queries under it, and each query function asks `isRefreshing(queryKey)` to
// learn whether its own fetch is the paid one. Everything else (opening the
// page, paging, sorting, window focus) reads the saved copy.

const refreshing: QueryKey[] = [];

/** True while a Refresh the person asked for covers this query. */
export function isRefreshing(queryKey: QueryKey): boolean {
  return refreshing.some((prefix) => partialMatchKey(queryKey, prefix));
}

/**
 * Refresh handler for a page's banner: refetches the active queries under
 * each prefix as a live fetch. `refresh()` resolves when they have all settled.
 */
export function useCacheRefresh(prefixes: QueryKey[]) {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);

  const refresh = useCallback(async () => {
    setPending(true);
    refreshing.push(...prefixes);
    try {
      await Promise.all(
        prefixes.map((queryKey) =>
          queryClient.refetchQueries(
            { queryKey, type: "active" },
            { throwOnError: true },
          ),
        ),
      );
    } catch {
      toast.error("Couldn't refresh. The saved data is still shown.");
    } finally {
      for (const prefix of prefixes) {
        refreshing.splice(refreshing.indexOf(prefix), 1);
      }
      setPending(false);
    }
  }, [prefixes, queryClient]);

  return { refresh, isRefreshing: pending };
}
