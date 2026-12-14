import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowSquareOutIcon,
  FileXIcon,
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
  StaleNotice,
  type GridColumn,
} from "@/client/components/optic";
import {
  getErrorCode,
  getStandardErrorMessage,
} from "@/client/lib/error-messages";
import { RetryButton } from "@/client/features/reports/parts";
import { openSavedSearch } from "@/serverFunctions/savedSearches";
import {
  SAVED_SEARCH_KIND_LABELS,
  type SavedSearchSnapshot,
} from "@/types/schemas/saved-searches";
import {
  savedSearchQueryKey,
  toolLinkFor,
  useDeleteSavedSearch,
} from "./shared";

/** One saved result, read from storage. Nothing on this page calls DataForSEO. */
export function SavedSearchDetailPage({
  projectId,
  searchId,
}: {
  projectId: string;
  searchId: string;
}) {
  const navigate = useNavigate();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const query = useQuery({
    queryKey: savedSearchQueryKey(projectId, searchId),
    queryFn: () => openSavedSearch({ data: { projectId, searchId } }),
    // The stored result never changes under this URL.
    staleTime: Infinity,
    retry: (count, error) => getErrorCode(error) !== "NOT_FOUND" && count < 2,
  });
  const deleteMutation = useDeleteSavedSearch(projectId, () => {
    setConfirmDelete(false);
    void navigate({
      to: "/p/$projectId/saved-searches",
      params: { projectId },
    });
  });

  const crumb = (
    <Link
      className="o-crumb-link"
      to="/p/$projectId/saved-searches"
      params={{ projectId }}
    >
      Saved Searches
    </Link>
  );

  if (query.isPending) {
    return (
      <div className="o-area-saved-searches">
        <PageFrame head={<PageHead parent={crumb} title="Loading" />}>
          <Panel>
            <div className="o-ss-loading" role="status">
              Loading the saved result
            </div>
          </Panel>
        </PageFrame>
      </div>
    );
  }

  if (!query.data) {
    const missing = getErrorCode(query.error) === "NOT_FOUND";
    return (
      <div className="o-area-saved-searches">
        <PageFrame head={<PageHead parent={crumb} title="Saved search" />}>
          <Panel>
            <SectionMessage
              icon={missing ? FileXIcon : WarningIcon}
              tone={missing ? "neutral" : "bad"}
              title={
                missing
                  ? "This saved search is gone"
                  : "Couldn't load this saved search"
              }
              actions={
                missing ? (
                  <Link
                    className="o-btn o-btn-secondary"
                    to="/p/$projectId/saved-searches"
                    params={{ projectId }}
                  >
                    Back to saved searches
                  </Link>
                ) : (
                  <RetryButton
                    pending={query.isFetching}
                    onClick={() => void query.refetch()}
                  />
                )
              }
            >
              {missing
                ? "It was deleted, or it belongs to another project."
                : getStandardErrorMessage(query.error, "Something went wrong.")}
            </SectionMessage>
          </Panel>
        </PageFrame>
      </div>
    );
  }

  const { search, stale, snapshot } = query.data;
  const toolLink = toolLinkFor(search);

  return (
    <div className="o-area-saved-searches">
      <PageFrame
        head={
          <PageHead
            parent={crumb}
            title={search.query}
            meta={
              <>
                {SAVED_SEARCH_KIND_LABELS[search.kind]}
                {search.detail ? ` · ${search.detail}` : ""}
              </>
            }
            actions={
              <>
                {toolLink ? (
                  toolLink.to === "/p/$projectId/domain" ? (
                    <Link
                      className="o-btn o-btn-secondary"
                      to={toolLink.to}
                      params={{ projectId }}
                      search={toolLink.search}
                    >
                      <ArrowSquareOutIcon aria-hidden />
                      {toolLink.label}
                    </Link>
                  ) : (
                    <Link
                      className="o-btn o-btn-secondary"
                      to={toolLink.to}
                      params={{ projectId }}
                      search={toolLink.search}
                    >
                      <ArrowSquareOutIcon aria-hidden />
                      {toolLink.label}
                    </Link>
                  )
                ) : null}
                <button
                  type="button"
                  className="o-btn o-btn-danger"
                  onClick={() => setConfirmDelete(true)}
                >
                  <TrashIcon aria-hidden />
                  Delete
                </button>
              </>
            }
          />
        }
      >
        {stale ? <StaleNotice fetchedAt={search.fetchedAt} /> : null}
        {snapshot ? (
          <SnapshotPanel snapshot={snapshot} fetchedAt={search.fetchedAt} />
        ) : (
          <Panel>
            <SectionMessage
              icon={FileXIcon}
              title="The stored result isn't available"
            >
              The result for this search is no longer in storage, so there's
              nothing to show. Running the search again fetches it fresh.
            </SectionMessage>
          </Panel>
        )}
      </PageFrame>
      {confirmDelete ? (
        <ConfirmAction
          title="Delete this saved search?"
          confirmLabel="Delete"
          pending={deleteMutation.isPending}
          onClose={() => setConfirmDelete(false)}
          onConfirm={() => deleteMutation.mutate(search)}
        >
          “{search.query}” leaves your saved searches. The stored result isn't
          deleted, and running the search again adds it back.
        </ConfirmAction>
      ) : null}
    </div>
  );
}

type SnapshotRow = { id: string; cells: string[] };

function SnapshotPanel({
  snapshot,
  fetchedAt,
}: {
  snapshot: SavedSearchSnapshot;
  fetchedAt: string;
}) {
  const { table } = snapshot;
  const rows = (table?.rows ?? []).map((cells, index) => ({
    id: String(index),
    cells,
  }));
  const columns: GridColumn<SnapshotRow>[] = (table?.columns ?? []).map(
    (header, index) => {
      const isNumeric = rows.every((row) =>
        /^[-\d.,]+$/.test(row.cells[index] ?? "-"),
      );
      return {
        id: String(index),
        header,
        // Text columns take the spare width; figures stay narrow beside them.
        width: isNumeric ? "minmax(72px, 120px)" : "minmax(160px, 2fr)",
        align: isNumeric ? "end" : "start",
        cell: (row) => <span className="o-ss-cell">{row.cells[index]}</span>,
      };
    },
  );

  return (
    <Panel className="o-results" labelledBy="snapshot-title">
      <PanelHead
        id="snapshot-title"
        title="Saved result"
        count={`from ${formatSavedDate(fetchedAt)}`}
      />
      <dl className="o-metrics o-ss-stats">
        {snapshot.stats.map((stat) => (
          <div className="o-metric" key={stat.label}>
            <dt>{stat.label}</dt>
            <dd>
              <span className="o-v">{stat.value}</span>
            </dd>
          </div>
        ))}
      </dl>
      {rows.length > 0 ? (
        <DataGrid
          label="Saved result"
          columns={columns}
          rows={rows}
          getRowId={(row) => row.id}
        />
      ) : null}
      {table && rows.length === 0 ? (
        <SectionMessage title="The saved result has no rows" divider />
      ) : null}
      {snapshot.omittedRows > 0 ? (
        <footer className="o-res-foot">
          <span>
            Showing the first {fmtInt(rows.length)} rows.{" "}
            {fmtInt(snapshot.omittedRows)} more are in the stored result.
          </span>
        </footer>
      ) : null}
    </Panel>
  );
}
