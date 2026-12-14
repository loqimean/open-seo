import { HourglassMediumIcon } from "@phosphor-icons/react";
import { Btn } from "./Button";

const dateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
});

/** "Dec 10, 2026, 11:41 PM" for an ISO timestamp, or "an earlier date" when it can't be read. */
export function formatSavedDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? "an earlier date"
    : dateFormat.format(date);
}

/**
 * The strip above results served from a saved copy past its refresh time. It
 * says how old the data is and offers the one action that costs credits.
 */
export function StaleNotice({
  fetchedAt,
  onRefresh,
  refreshing = false,
}: {
  fetchedAt: string;
  /** Omit on a read-only view, where there is nothing to refresh. */
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  return (
    <div className="o-stale-note" role="status">
      <HourglassMediumIcon aria-hidden />
      <span>
        Data from <time dateTime={fetchedAt}>{formatSavedDate(fetchedAt)}</time>
        , may be outdated.
        {onRefresh ? " Refreshing fetches new data and uses credits." : ""}
      </span>
      {onRefresh ? (
        <Btn
          size="sm"
          variant="secondary"
          pending={refreshing}
          onClick={onRefresh}
        >
          Refresh
        </Btn>
      ) : null}
    </div>
  );
}
