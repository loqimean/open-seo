import { Link } from "@tanstack/react-router";
import { BookmarkSimpleIcon } from "@phosphor-icons/react";

/** Header shortcut to the project's server-side Saved searches page. */
export function SavedSearchesLink({ projectId }: { projectId: string }) {
  return (
    <Link
      to="/p/$projectId/saved-searches"
      params={{ projectId }}
      className="o-btn o-btn-quiet o-sm"
      data-testid="saved-searches-link"
    >
      <BookmarkSimpleIcon aria-hidden />
      Saved searches
    </Link>
  );
}
