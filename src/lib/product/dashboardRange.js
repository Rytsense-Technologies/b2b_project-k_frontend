/**
 * D-45 (client, Dec 2026): the dashboards open on the last 7 days.
 * Applies to the Super Admin dashboard, the Super Admin college page and the College Admin
 * dashboard. A range the user picks is kept in the URL (?range=) and wins over the default.
 * Analytics, Reports and the Audit trail keep their own 30-day default (they are for digging in,
 * not the at-a-glance view). The HOD / Faculty dashboard has no date range (all time).
 */
export const DASHBOARD_RANGES = [
  { value: 'last_7_days', label: 'Last 7 days' },
  { value: 'last_30_days', label: 'Last 30 days' },
  { value: 'last_90_days', label: 'Last 90 days' },
  { value: 'this_semester', label: 'This semester' },
  { value: 'all_time', label: 'All time' },
];

export const DASHBOARD_DEFAULT_RANGE = 'last_7_days';

/** The range to show: the one in the URL when it is a known range, the 7-day default otherwise. */
export function dashboardRange(value) {
  return DASHBOARD_RANGES.some((r) => r.value === value) ? value : DASHBOARD_DEFAULT_RANGE;
}

export function dashboardRangeLabel(value) {
  return DASHBOARD_RANGES.find((r) => r.value === dashboardRange(value)).label;
}
