import { createFileRoute } from "@tanstack/react-router";
import { SavedSearchesPage } from "@/client/features/saved-searches/SavedSearchesPage";
import { pageHead } from "@/client/lib/pageHead";

export const Route = createFileRoute("/_app/p/$projectId/saved-searches/")({
  head: () => pageHead("Saved Searches"),
  component: SavedSearchesRoute,
});

function SavedSearchesRoute() {
  const { projectId } = Route.useParams();
  return <SavedSearchesPage projectId={projectId} />;
}
