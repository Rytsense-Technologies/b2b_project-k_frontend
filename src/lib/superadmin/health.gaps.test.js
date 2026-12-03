// D-11 (merged API): uptime_gaps / uptime_missing_minutes_30d on GET /health.
import { describe, expect, it } from 'vitest';
import { uptimeGapsLine } from './health';

describe('uptimeGapsLine', () => {
  it('counts gaps and missing minutes', () => {
    expect(uptimeGapsLine({
      uptime_gaps: [{ minutes: 30.5 }, { minutes: 10 }, { minutes: 1.2 }],
      uptime_missing_minutes_30d: { database_unreachable: 5, api_answering: 12, no_data: 25 },
    })).toBe('3 gaps, 42 minutes missing');
  });
  it('one gap, one minute', () => {
    expect(uptimeGapsLine({ uptime_gaps: [{ minutes: 1 }], uptime_missing_minutes_30d: { no_data: 1 } })).toBe('1 gap, 1 minute missing');
  });
  it('the list is capped at 50', () => {
    expect(uptimeGapsLine({ uptime_gaps: Array(50).fill({ minutes: 2 }), uptime_missing_minutes_30d: { no_data: 1200 } }))
      .toBe('50+ gaps, 1,200 minutes missing');
  });
  it('nothing missing, or an older API: no line', () => {
    expect(uptimeGapsLine({ uptime_gaps: [], uptime_missing_minutes_30d: { no_data: 0 } })).toBeNull();
    expect(uptimeGapsLine({ uptime_30d: 99.9 })).toBeNull();
  });
});
