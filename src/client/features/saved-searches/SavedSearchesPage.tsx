import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ClockCounterClockwiseIcon,
  MagnifyingGlassIcon,
  TrashIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import {
  ConfirmAction,
  DataGrid,
  fmtInt,
  formatSavedDate,
  PageFrame,
  PageHead,
  Panel,
  PanelHead,
  SectionMessage,
  Seg,
  type GridColumn,
} from "@/client/components/optic";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { formatRelativeTime } from "@/client/lib/relative-time";
import { RetryButton } from "@/client/features/reports/parts";
import { listSavedSearches } from "@/serverFunctions/savedSearches";
import {
  SAVED_SEARCH_KIND_LABELS,
  SAVED_SEARCH_TYPE_LABELS,
  SAVED_SEARCH_TYPES,
  type SavedSearch,
  type SavedSearchType,
} from "@/types/schemas/saved-searches";
import {
  isOutdated,
  savedSearchesQueryKey,
  useDeleteSavedSearch,
} from "./shared";

type TypeFilter = SavedSearchType | "all";

const FILTER_OPTIONS: { value: TypeFilter; label: string }[] = [
  { value: "all", label: "All" },
  ...SAVED_SEARCH_TYPES.map((type) => ({
    value: type,
    label: SAVED_SEARCH_TYPE_LABELS[type],
  })),
];

export function SavedSearchesPage({ projectId }: { projectId: string }) {
  const [pendingDelete, setPendingDelete] = useState<SavedSearch | null>(null);
  const searchesQuery = useQuery({
    queryKey: savedSearchesQueryKey(projectId),
    queryFn: () => listSavedSearches({ data: { projectId } }),
    // Every lookup adds a row; the app-wide five minutes would hide new ones.
    staleTime: 0,
  });
  const deleteMutation = useDeleteSavedSearch(projectId, () =>
    setPendingDelete(null),
  );
  const searches = searchesQuery.data?.searches;

  let body;
  if (searchesQuery.isPending) {
    body = (
      <Panel className="o-results">
        <PanelHead title="All searches" />
        <div className="o-ss-loading" role="status">
          Loading saved searches
        </div>
      </Panel>
    );
  } else if (!searches) {
    body = (
      <Panel>
        <SectionMessage
          icon={WarningIcon}
          tone="bad"
          title="Couldn't load your saved searches"
          actions={
            <RetryButton
              pending={searchesQuery.isFetching}
              onClick={() => void searchesQuery.refetch()}
            />
          }
        >
          {getStandardErrorMessage(
            searchesQuery.error,
            "Something went wrong.",
          )}
        </SectionMessage>
      </Panel>
    );
  } else if (searches.length === 0) {
    body = (
      <Panel>
        <SectionMessage
          size="page"
          icon={ClockCounterClockwiseIcon}
          title="No saved searches yet"
          actions={
            <Link
              className="o-btn o-btn-primary"
              to="/p/$projectId/keywords"
              params={{ projectId }}
            >
              Start a keyword search
            </Link>
          }
        >
          Keyword research, domain overviews and backlink lookups are kept here
          as you run them, so you can reopen a result later without spending
          credits.
        </SectionMessage>
      </Panel>
    );
  } else {
    body = (
      <SearchesPanel
        projectId={projectId}
        searches={searches}
        onDelete={setPendingDelete}
      />
    );
  }

  return (
    <div className="o-area-saved-searches">
      <PageFrame
        head={
          <PageHead
            title="Saved Searches"
            description="Every result this project has fetched, kept so you can reopen it without spending credits."
          />
        }
      >
        {body}
      </PageFrame>
      {pendingDelete ? (
        <ConfirmAction
          title="Delete this saved search?"
          confirmLabel="Delete"
          pending={deleteMutation.isPending}
          onClose={() => setPendingDelete(null)}
          onConfirm={() => deleteMutation.mutate(pendingDelete)}
        >
          “{pendingDelete.query}” leaves this list. The stored result isn't
          deleted, and running the search again adds it back.
        </ConfirmAction>
      ) : null}
    </div>
  );
}

function SearchesPanel({
  projectId,
  searches,
  onDelete,
}: {
  projectId: string;
  searches: SavedSearch[];
  onDelete: (search: SavedSearch) => void;
}) {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<TypeFilter>("all");
  const rows = useMemo(
    () =>
      filter === "all"
        ? searches
        : searches.filter((search) => search.type === filter),
    [searches, filter],
  );

  const columns: GridColumn<SavedSearch>[] = [
    {
      id: "query",
      header: "Search",
      width: "minmax(160px, 1fr)",
      cell: (search) => (
        <span className="o-ss-query">
          <Link
            to="/p/$projectId/saved-searches/$searchId"
            params={{ projectId, searchId: search.id }}
            title={search.query}
            // The row opens it too; this keeps cmd-click working.
            onClick={(event) => event.stopPropagation()}
            tabIndex={-1}
          >
            {search.query}
          </Link>
          {search.detail ? (
            <span className="o-ss-detail">{search.detail}</span>
          ) : null}
        </span>
      ),
    },
    {
      id: "kind",
      header: "Type",
      width: "minmax(140px, 200px)",
      hideBelow: 560,
      cell: (search) => (
        <span className="o-ss-kind">
          {SAVED_SEARCH_KIND_LABELS[search.kind]}
        </span>
      ),
    },
    {
      id: "fetched",
      header: "Saved",
      width: "minmax(120px, 176px)",
      cell: (search) => (
        <time
          className="o-ss-when"
          dateTime={search.fetchedAt}
          title={formatSavedDate(search.fetchedAt)}
        >
          {formatRelativeTime(search.fetchedAt)}
        </time>
      ),
    },
    {
      id: "status",
      header: "Status",
      width: "96px",
      cell: (search) =>
        isOutdated(search) ? (
          <span
            className="o-ss-badge"
            title="Past its refresh time. It still opens from storage."
          >
            Outdated
          </span>
        ) : null,
    },
  ];

  return (
    <Panel className="o-results" labelledBy="saved-searches-title">
      <PanelHead
        id="saved-searches-title"
        title="All searches"
        count={
          filter === "all"
            ? fmtInt(searches.length)
            : `${fmtInt(rows.length)} of ${fmtInt(searches.length)}`
        }
      >
        <Seg
          label="Filter by type"
          size="sm"
          options={FILTER_OPTIONS}
          value={filter}
          onChange={setFilter}
        />
      </PanelHead>
      {rows.length === 0 ? (
        <SectionMessage
          icon={MagnifyingGlassIcon}
          title={
            filter === "all"
              ? "No saved searches"
              : `No ${SAVED_SEARCH_TYPE_LABELS[filter].toLowerCase()} searches saved`
          }
          divider
        />
      ) : (
        <DataGrid
          label="Saved searches"
          columns={columns}
          rows={rows}
          getRowId={(search) => search.id}
          onRowOpen={(search) =>
            void navigate({
              to: "/p/$projectId/saved-searches/$searchId",
              params: { projectId, searchId: search.id },
            })
          }
          rowActions={(search) => (
            <button
              type="button"
              className="o-btn o-btn-quiet o-sm o-icon-btn"
              aria-label={`Delete ${search.query}`}
              title="Delete"
              onClick={() => onDelete(search)}
            >
              <TrashIcon aria-hidden />
            </button>
          )}
        />
      )}
    </Panel>
  );
}
