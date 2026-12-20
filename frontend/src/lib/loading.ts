/**
 * Document-level loading marker.
 *
 * The legacy stack is server-rendered: a page never paints before its data
 * arrives — the SSR response is the page. The SPA paints its shell right away
 * and fills the data in afterwards, which means two things:
 *
 *   1. A page that is still waiting for data must not present empty values as
 *      if they were the real numbers (the dashboard used to render a full
 *      "CA$0" pipeline while /api/dashboard/ was still running).
 *   2. The dual-stack visual harness has to know when a page is complete.
 *      The marker is a data attribute on <body>: `data-loading="true"` while
 *      a page is fetching, `data-loading="false"` afterwards. Pages that never
 *      fetch anything simply leave the attribute unset.
 */
let pending = 0;

export function setLoading(loading: boolean): void {
  if (typeof document === 'undefined' || !document.body) return;
  // A counter, not a flag: two pages can load at the same time (the previous
  // page's request is still in flight while the next one starts), and the
  // marker may only be cleared once every request has settled.
  pending += loading ? 1 : -1;
  if (pending < 0) pending = 0;
  document.body.dataset.loading = pending > 0 ? 'true' : 'false';
}

/** True while the current page is still waiting for its data. */
export function isLoading(): boolean {
  if (typeof document === 'undefined' || !document.body) return false;
  return document.body.dataset.loading === 'true';
}

/**
 * Per-page bookkeeping for the document-level loading marker.
 *
 * The list pages poll the API every 3s (AutoRefresh) and the dashboard every
 * 30s while its endpoint needs 40-60s, so several requests of the same page
 * are in flight at the same time. Only the *first* payload may put the
 * document into the "loading" state — a background refresh keeps the data
 * that is already on screen (the legacy stack behaves the same way: its
 * invalidateAll() never blanks the table).
 *
 * A plain counter per request does not work here: the second request would
 * register itself as a second initial load and the marker would stay
 * "loading" until the slowest of them finished. The tracker therefore
 * registers the marker exactly once and releases it as soon as the page has
 * data again (or when the last request has finished).
 */
export interface LoadTracker {
  /** Call before a request starts. */
  begin(): void;
  /**
   * Call after a request finished.
   * @param delivered true when the response was applied to the page.
   */
  end(delivered: boolean): void;
}

export function createLoadTracker(): LoadTracker {
  let inflight = 0;
  let ownsMarker = false;
  let hasData = false;

  return {
    begin() {
      inflight += 1;
      // The marker means "the first payload has not arrived yet". A
      // background refresh keeps the data that is already on screen, so it
      // must not put the document back into the loading state.
      if (!ownsMarker && !hasData) {
        ownsMarker = true;
        setLoading(true);
      }
    },
    end(delivered: boolean) {
      inflight -= 1;
      if (inflight < 0) inflight = 0;
      if (delivered) hasData = true;
      if (ownsMarker && (delivered || inflight === 0)) {
        ownsMarker = false;
        setLoading(false);
      }
    },
  };
}
