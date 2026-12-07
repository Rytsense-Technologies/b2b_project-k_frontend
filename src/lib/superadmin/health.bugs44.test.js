import { describe, expect, it } from 'vitest';
import { overallHealth } from './health';
import { JOB_STATUS, renderTimeNote, summarizeEduVideoError } from '@/lib/api/admin/eduVideo';

const svc = (name, status) => ({ name, status });

describe('overall health wording (D-11)', () => {
  it('does not say the platform has a problem when only uptime is low', () => {
    const h = overallHealth({ uptime_30d: 43.25, services: [svc('API', 'Operational')] });
    expect(h.title).toBe('Uptime is low');
    expect(h.reason).toMatch(/Every service is up now/);
  });

  it('low uptime beside a degraded service is not an outage', () => {
    const h = overallHealth({ uptime_30d: 43.25, services: [svc('API', 'Degraded')] });
    expect(h.title).toBe('Some services need attention');
  });

  it('a service that is down now is a problem', () => {
    const h = overallHealth({ uptime_30d: 99.9, services: [svc('Voice tutor', 'Down')] });
    expect(h.title).toBe('Platform has a problem');
  });

  it('zero uptime is a number, not missing data', () => {
    expect(overallHealth({ uptime_30d: 0, services: [svc('API', 'Operational')] }).level).toBe('red');
  });
});

describe('time left of a rendering chapter (D-23)', () => {
  const job = (o) => ({ status: JOB_STATUS.RENDERING, ...o });
  it('shows the minutes the API measured', () => {
    expect(renderTimeNote(job({ eta_seconds: 480, eta_hint: 'x' }))).toBe('About 8 min left');
    expect(renderTimeNote(job({ eta_seconds: 40 }))).toBe('About 1 min left');
  });
  it('shows the sentence when there is no number, and nothing when not rendering', () => {
    expect(renderTimeNote(job({ eta_seconds: null, eta_hint: 'Taking longer than usual, still working' })))
      .toBe('Taking longer than usual, still working');
    expect(renderTimeNote(job({}))).toBe('may take 10–30 min');
    expect(renderTimeNote({ status: JOB_STATUS.PENDING, eta_seconds: 300 })).toBeNull();
  });
});

describe('failure text (D-13)', () => {
  it.each([
    'SARVAM_API_KEY is not set, so the video cannot be narrated.',
    'Sarvam did not answer after 8 attempts: HTTP 429',
    'OpenAI refused the request: policy',
  ])('never names the vendor: %s', (raw) => {
    const { summary, detail } = summarizeEduVideoError(raw);
    expect(`${summary}${detail}`).not.toMatch(/sarvam|openai|api_key/i);
  });
});
