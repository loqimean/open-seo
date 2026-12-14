import { createServerFn } from "@tanstack/react-start";
import { SavedSearchService } from "@/server/features/saved-searches/services/SavedSearchService";
import { requireProjectContext } from "@/serverFunctions/middleware";
import {
  listSavedSearchesSchema,
  savedSearchRefSchema,
} from "@/types/schemas/saved-searches";

// Saved searches for the app. The `projectId` field in each validator is what
// triggers project authorization (ADR 0001); the service never authorizes.
// Nothing here calls DataForSEO: opening reads the R2 copy, deleting drops the
// list entry.

export const listSavedSearches = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(listSavedSearchesSchema)
  .handler(async ({ context }) => ({
    searches: await SavedSearchService.listSavedSearches(context.projectId),
  }));

export const openSavedSearch = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(savedSearchRefSchema)
  .handler(({ data, context }) =>
    SavedSearchService.openSavedSearch(context.projectId, data.searchId),
  );

export const deleteSavedSearch = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(savedSearchRefSchema)
  .handler(async ({ data, context }) => {
    await SavedSearchService.deleteSavedSearch(
      context.projectId,
      data.searchId,
    );
    return { searchId: data.searchId };
  });
