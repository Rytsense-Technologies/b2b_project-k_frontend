'use client';

import { Suspense, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import {
  ModulePage,
  ModuleHead,
  SearchBox,
  PageClamp,
  Pager,
  Panel,
  FilterField,
  Icon,
  SectionState,
  countLabel,
} from '@/components/shared/module-ui';
import { QuirriSelect } from '@/components/superadmin/quirri-ui';
import { fetchAllPages } from '@/lib/api/fetchAllPages';
import { auditLogsApi, collegesApi, fetchData } from '@/lib/api/superadmin/modules';
import { asList, apiErrorMessage, fetchOptional } from '@/lib/api/superadmin/http';
import { formatCount } from '@/lib/superadmin/format';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useUrlState } from '@/hooks/useUrlState';
import { useDebouncedUrlSearch, pageParam } from '@/lib/superadmin/listState';
import BreakText from '@/components/shared/BreakText';

const PAGE_SIZE = 25;

const MODULES = [
  { value: '', label: 'All modules' },
  { value: 'Institutions', label: 'Institutions' },
  { value: 'Users & roles', label: 'Users & roles' },
  { value: 'Video', label: 'Content / video' },
  { value: 'Academic structure', label: 'Academic structure' },
  { value: 'Academics', label: 'Student promotion' },
  { value: 'Assessments', label: 'Quizzes' },
  { value: 'Authentication', label: 'Authentication' },
  { value: 'Audit', label: 'Audit' },
  { value: 'notifications', label: 'Notifications' },
];

const MODULE_LABEL = Object.fromEntries(MODULES.map((m) => [m.value, m.label]));

const ROLE_LABEL = {
  superadmin: 'Super Admin',
  college_admin: 'College Admin',
  hod: 'HOD',
  faculty: 'Faculty',
  student: 'Student',
  system: 'System',
};

const ABOUT_LABEL = {
  university: 'University',
  college: 'College',
  tenant: 'College',
  department: 'Department',
  program: 'Programme',
  semester: 'Semester',
  subject: 'Subject',
  chapter: 'Chapter',
  user: 'User',
  video: 'Content',
  role: 'Role',
};

const RANGES = [
  { value: 'today', label: 'Today' },
  { value: 'last_7_days', label: 'Last 7 days' },
  { value: 'last_30_days', label: 'Last 30 days' },
  { value: 'last_90_days', label: 'Last 90 days' },
  { value: 'all_time', label: 'All time' },
];

function formatWhen(iso) {
  const d = new Date(iso || '');
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).replace('Sept', 'Sep');
}

function AuditView() {
  const [url, setUrl] = useUrlState({ q: '', module: '', college: '', range: 'last_30_days', page: '1' });
  const range = RANGES.some((r) => r.value === url.range) ? url.range : 'last_30_days';
  const page = pageParam(url.page);
  const [search, setSearch] = useDebouncedUrlSearch(url.q, (q) => setUrl({ q, page: '1' }));
  const [exporting, setExporting] = useState(false);

  const { data, loading, error, reload } = useAsyncResource(
    () => fetchOptional(() => auditLogsApi.list({
      search: url.q || undefined,
      module: url.module || undefined,
      college_id: url.college || undefined,
      range,
      page,
      page_size: PAGE_SIZE,
    })),
    [url.q, url.module, url.college, range, page],
  );
  const { data: collegeData } = useAsyncResource(
    () => fetchAllPages((p) => fetchData(() => collegesApi.list(p))),
    [],
    { lookup: 'colleges' },
  );
  const collegeOptions = [
    { value: '', label: 'All colleges' },
    ...asList(collegeData, []).map((c) => ({ value: String(c.id), label: c.code ? `${c.name} (${c.code})` : c.name })),
  ];

  const rows = useMemo(() => asList(data, []), [data]);
  const total = data?.total ?? rows.length;
  const filtersOn = Boolean(url.q || url.module || url.college || range !== 'last_30_days');
  const unavailable = !loading && data == null && !error;

  const handleExport = async () => {
    setExporting(true);
    try {
      const result = await auditLogsApi.export({
        search: url.q || undefined,
        module: url.module || undefined,
        college_id: url.college || undefined,
        range,
      });
      if (result?.truncated) {
        // The export holds at most X-Export-Row-Limit rows; say so instead of a plain "downloaded".
        toast(
          `Only the first ${formatCount(result.rowLimit || 5000)} rows were exported. Narrow the date range or filters to export the rest.`,
          { duration: 8000 },
        );
      } else {
        toast.success('Audit log downloaded.');
      }
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not export the audit log.'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <ModulePage className="sa-page">
      <ModuleHead
        actions={(
          <button
            type="button"
            className="sd-btn sd-btn--amber"
            onClick={handleExport}
            disabled={exporting || unavailable || Boolean(error)}
          >
            <Icon name="download" size={16} />
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
        )}
      />

      {unavailable ? (
        <SectionState title="Audit log not available">
          The audit API is not reachable right now.
        </SectionState>
      ) : null}

      {error ? (
        <SectionState
          tone="err"
          title="Could not load the audit trail"
          action={(
            <button type="button" className="sd-btn sd-btn--ghost sd-btn--sm" onClick={() => reload().catch(() => {})}>
              <Icon name="refresh" size={16} /> Try again
            </button>
          )}
        >
          {apiErrorMessage(error, 'Please try again.')}
        </SectionState>
      ) : null}

      <Panel
        title="Activity"
        sub={data ? `${countLabel(total)} ${total === 1 ? 'event' : 'events'}${filtersOn ? (total === 1 ? ' matches these filters' : ' match these filters') : ''}, newest first` : null}
        bodyClassName={null}
        toolbar={(
          <>
            <FilterField label="Search" grow="search">
              <SearchBox
                placeholder="Person, action or name"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </FilterField>
            <FilterField label="Module">
              <QuirriSelect
                ariaLabel="Module"
                value={url.module}
                onChange={(e) => setUrl({ module: e.target.value, page: '1' })}
                options={MODULES}
              />
            </FilterField>
            <FilterField label="College">
              <QuirriSelect
                ariaLabel="College"
                value={url.college}
                onChange={(e) => setUrl({ college: e.target.value, page: '1' })}
                options={collegeOptions}
              />
            </FilterField>
            <FilterField label="Period">
              <QuirriSelect
                ariaLabel="Period"
                value={range}
                onChange={(e) => setUrl({ range: e.target.value, page: '1' })}
                options={RANGES}
              />
            </FilterField>
            {filtersOn ? (
              <FilterField grow="clear">
                <button
                  type="button"
                  className="sd-btn sd-btn--ghost"
                  onClick={() => setUrl({ q: '', module: '', college: '', range: 'last_30_days', page: '1' })}
                >
                  Clear
                </button>
              </FilterField>
            ) : null}
          </>
        )}
      >
        {loading && !data ? (
          <SectionState title="Loading audit events…" />
        ) : null}
        {!loading && data && !rows.length ? (
          <SectionState title={filtersOn ? 'No events match these filters' : 'No audit events yet'}>
            Creates, edits and deactivations for universities, colleges, users and content will appear here.
          </SectionState>
        ) : null}
        <PageClamp page={page} pageSize={PAGE_SIZE} total={total} onPage={(p) => setUrl({ page: String(p) })} />
        {rows.length ? (
          <>
            <div className="sp-table-wrap">
              <table className="sp-table un-table sa-table-tight sa-stack sa-audit">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Who</th>
                    <th>What</th>
                    <th>About</th>
                    <th>College</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id || `${row.datetime}-${row.action}-${row.resource_id}`}>
                      <td data-label="When" className="sa-nowrap sa-muted">
                        <span className="sa-inst">
                          <span>{formatWhen(row.created_at || row.datetime)}</span>
                          {row.ip && row.ip !== '—' ? <small>IP {row.ip}</small> : null}
                        </span>
                      </td>
                      <td data-label="Who">
                        <span className="sa-inst">
                          <span><BreakText>{row.actor || row.user || '—'}</BreakText></span>
                          {row.role && row.role !== '—' ? <small>{ROLE_LABEL[row.role] || row.role}</small> : null}
                        </span>
                      </td>
                      <td data-label="What">
                        <span className="sa-inst">
                          <b><BreakText>{row.action || '—'}</BreakText></b>
                          <small>{MODULE_LABEL[row.module] || row.module || '—'}</small>
                        </span>
                      </td>
                      <td data-label="About">
                        {row.resource_type || row.resource_name ? (
                          <span className="sa-inst">
                            <span><BreakText>{row.resource_name || ABOUT_LABEL[row.resource_type] || row.resource_type}</BreakText></span>
                            {row.resource_name ? <small>{ABOUT_LABEL[row.resource_type] || row.resource_type}</small> : null}
                          </span>
                        ) : '—'}
                      </td>
                      <td data-label="College">{row.college_name || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              page={page}
              pageSize={PAGE_SIZE}
              total={total}
              shown={rows.length}
              onPage={(p) => setUrl({ page: String(p) })}
              noun="events"
            />
          </>
        ) : null}
      </Panel>
    </ModulePage>
  );
}

export default function AuditPage() {
  return (
    <Suspense fallback={<ModulePage className="sa-page"><SectionState title="Loading…" /></ModulePage>}>
      <AuditView />
    </Suspense>
  );
}
