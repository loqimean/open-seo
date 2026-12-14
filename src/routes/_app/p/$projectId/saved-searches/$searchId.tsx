import { createFileRoute } from "@tanstack/react-router";
import { SavedSearchDetailPage } from "@/client/features/saved-searches/SavedSearchDetailPage";
import { pageHead } from "@/client/lib/pageHead";

export const Route = createFileRoute(
  "/_app/p/$projectId/saved-searches/$searchId",
)({
  head: () => pageHead("Saved Searches"),
  component: SavedSearchDetailRoute,
});

function SavedSearchDetailRoute() {
  const { projectId, searchId } = Route.useParams();
  return <SavedSearchDetailPage projectId={projectId} searchId={searchId} />;
}
