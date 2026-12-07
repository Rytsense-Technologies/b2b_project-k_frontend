import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { DASHBOARD_DEFAULT_RANGE, DASHBOARD_RANGES, dashboardRange, dashboardRangeLabel } from './dashboardRange';

const read = (p) => fs.readFileSync(path.resolve('src', p), 'utf8');

describe('D-45 dashboard date range', () => {
  it('opens on the last 7 days', () => {
    expect(DASHBOARD_DEFAULT_RANGE).toBe('last_7_days');
    expect(dashboardRange('')).toBe('last_7_days');
    expect(dashboardRange(undefined)).toBe('last_7_days');
    expect(dashboardRange('last_3_years')).toBe('last_7_days');
    expect(dashboardRangeLabel('')).toBe('Last 7 days');
  });
  it('keeps a range the user picked', () => {
    for (const r of DASHBOARD_RANGES) expect(dashboardRange(r.value)).toBe(r.value);
    expect(dashboardRangeLabel('last_30_days')).toBe('Last 30 days');
  });
  it.each([
    'app/superadmin/dashboard/page.jsx',
    'app/superadmin/colleges/[id]/page.jsx',
    'app/admin/(portal)/dashboard/page.jsx',
  ])('%s uses the shared default and sends the chosen range', (f) => {
    const src = read(f);
    expect(src).not.toMatch(/'last_30_days'/);
    expect(src).toMatch(/useUrlState\(\{ range: DASHBOARD_DEFAULT_RANGE/);
    expect(src).toMatch(/dashboardRange\(url\.range\)/);
  });
  it('College Admin dashboard has the range picker and asks the API for that range', () => {
    const src = read('app/admin/(portal)/dashboard/page.jsx');
    expect(src).toMatch(/ariaLabel="Date range"/);
    expect(src).toMatch(/analyticsApi\.college\(\{ range \}\)/);
    expect(read('lib/admin/pageMeta.js')).toMatch(/'Last 7 days across your college\.'/);
  });
});
