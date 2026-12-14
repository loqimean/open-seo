import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { deleteSavedSearch } from "@/serverFunctions/savedSearches";
import {
  researchScopeSchema,
  toScopeSearchParam,
  type ResearchScope,
} from "@/shared/researchScope";
import type { SavedSearch } from "@/types/schemas/saved-searches";

export const savedSearchesQueryKey = (projectId: string) =>
  ["saved-searches", projectId] as const;

export const savedSearchQueryKey = (projectId: string, searchId: string) =>
  ["saved-search", projectId, searchId] as const;

/** A saved result past its refresh time. It is still readable; the page says so. */
export function isOutdated(search: Pick<SavedSearch, "expiresAt">): boolean {
  return search.expiresAt != null && Date.parse(search.expiresAt) < Date.now();
}

/**
 * Where the matching tool opens this search from its saved copy. Only for
 * entries that carry the market and scope the lookup was made with: a legacy
 * entry without them would open a different lookup, one that isn't saved and
 * would cost credits.
 */
export function toolLinkFor(
  search: Pick<SavedSearch, "type" | "query" | "scope" | "locationCode">,
):
  | {
      to: "/p/$projectId/domain";
      label: string;
      search: { domain: string; scope?: ResearchScope; loc: number };
    }
  | {
      to: "/p/$projectId/backlinks";
      label: string;
      search: { target: string; scope?: ResearchScope };
    }
  | null {
  const scope = researchScopeSchema.safeParse(search.scope);
  if (!scope.success) return null;
  if (search.type === "domain" && search.locationCode != null) {
    return {
      to: "/p/$projectId/domain",
      label: "Open in Domain Overview",
      search: {
        domain: search.query,
        scope: toScopeSearchParam(search.query, scope.data),
        loc: search.locationCode,
      },
    };
  }
  if (search.type === "backlinks") {
    return {
      to: "/p/$projectId/backlinks",
      label: "Open in Backlinks",
      search: {
        target: search.query,
        scope: toScopeSearchParam(search.query, scope.data),
      },
    };
  }
  return null;
}

export function useDeleteSavedSearch(
  projectId: string,
  onDeleted?: () => void,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (item: Pick<SavedSearch, "id">) =>
      deleteSavedSearch({ data: { projectId, searchId: item.id } }),
    onSuccess: (_result, item) => {
      toast.success("Saved search deleted");
      void queryClient.invalidateQueries({
        queryKey: savedSearchesQueryKey(projectId),
      });
      queryClient.removeQueries({
        queryKey: savedSearchQueryKey(projectId, item.id),
      });
      onDeleted?.();
    },
  });
}
