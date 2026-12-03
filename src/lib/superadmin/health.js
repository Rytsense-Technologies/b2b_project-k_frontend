/**
 * Platform health signals, shared by the Health page banner and the dashboard's
 * "Attention needed" list. Everything is derived from GET /api/v1/health - green
 * only when every service is up and the error rate is normal.
 */
import { formatCount } from './format';
import { isInterviewOff } from '@/lib/product/interviewOff';
import { isWhatsApp } from '@/lib/product/whatsappOff';

/** Uptime below this needs a look; below UPTIME_BAD it is an outage. */
export const UPTIME_OK = 99.5;
export const UPTIME_BAD = 95;
/** More server errors than this in 24 hours is not a normal day. */
export const ERRORS_24H_NORMAL = 50;

/** green | amber | red | muted ("not set up yet" is not an outage). */
export function serviceTone(status) {
  const value = String(status || '').toLowerCase();
  if (value.includes('operational') || value.includes('ok') || value.includes('healthy')) return 'green';
  if (value.includes('degraded') || value.includes('warn')) return 'amber';
  if (/log.?only|not.?instrument|not.?configured|disabled|n\/a|pending/.test(value)) return 'muted';
  return 'red';
}

export function toNumber(value) {
  if (value == null || value === '') return null;
  const n = Number(String(value).replace(/[%,\s]/g, ''));
  return Number.isFinite(n) ? n : null;
}

/** Plain integers of 4+ digits inside API text -> Indian grouping ("12507" -> "12,507"). */
export function groupNumbers(text) {
  if (typeof text !== 'string') return text;
  return text.replace(/(^|[^\d.,])(\d{4,})(?![\d.,]*\d)/g, (_, pre, n) => `${pre}${formatCount(n)}`);
}

function list(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.items)) return value.items;
  return [];
}

/**
 * D-11 (merged API): holes in the per-minute uptime record over 30 days. `uptime_gaps` lists at most the 50
 * newest; `uptime_missing_minutes_30d` is minutes per kind. Information only - never part of the percentage.
 * "3 gaps, 42 minutes missing" (null when there are none, or the API does not report them).
 */
export function uptimeGapsLine(statusData) {
  const gaps = Array.isArray(statusData?.uptime_gaps) ? statusData.uptime_gaps : null;
  const byKind = statusData?.uptime_missing_minutes_30d;
  if (!gaps && !byKind) return null;
  const minutes = byKind && typeof byKind === 'object'
    ? Object.values(byKind).reduce((sum, v) => sum + (Number(v) || 0), 0)
    : (gaps || []).reduce((sum, g) => sum + (Number(g?.minutes) || 0), 0);
  const count = gaps ? gaps.length : 0;
  if (!count && !minutes) return null;
  const parts = [];
  if (count) parts.push(`${count >= 50 ? '50+' : formatCount(count)} ${count === 1 ? 'gap' : 'gaps'}`);
  const m = Math.round(minutes);
  parts.push(`${formatCount(m)} ${m === 1 ? 'minute' : 'minutes'} missing`);
  return parts.join(', ');
}

/** Uptime %, server errors in 24h and failed video jobs in 24h; tolerant of older / newer API shapes. */
export function readHealthSignals(statusData) {
  const metrics = list(statusData?.metrics);
  const find = (re) => metrics.find((m) => re.test(String(m.title || m.k || '')));
  const uptimeMetric = find(/uptime/i);
  const failedMetric = find(/failed/i);
  const uptime = toNumber(statusData?.uptime_30d ?? statusData?.uptime ?? uptimeMetric?.value);
  let errors24h = toNumber(statusData?.errors_24h ?? statusData?.error_count_24h ?? statusData?.errors?.last_24h);
  if (errors24h == null) {
    const m = String(failedMetric?.trend || '').match(/([\d,]+)\s+server errors?/i);
    if (m) errors24h = toNumber(m[1]);
  }
  const failedJobs = toNumber(statusData?.failed_jobs_24h ?? failedMetric?.value);
  return { uptime, errors24h, failedJobs };
}

/**
 * { level: green|amber|red, title, reason, items } - `items` are the individual
 * problems (for attention lists), each with a plain title and a link.
 */
export function overallHealth(statusData) {
  const services = list(statusData?.services).filter(
    (svc) => !isInterviewOff(`${svc.name || ''} ${svc.service || ''}`)
      && !isWhatsApp(svc.name)
      && !isWhatsApp(svc.service),
  );
  const signals = readHealthSignals(statusData);
  const items = [];
  let level = 'green';
  const raise = (to) => {
    if (to === 'red' || (to === 'amber' && level === 'green')) level = to;
  };
  services.forEach((svc) => {
    const tone = serviceTone(svc.status);
    const name = svc.name || svc.service;
    if (tone === 'red' || tone === 'amber') {
      raise(tone);
      items.push({
        id: `svc-${name}`,
        title: `${name} is ${tone === 'red' ? 'down' : 'degraded'}`,
        body: groupNumbers(svc.note) || null,
        tone: tone === 'red' ? 'error' : 'warning',
        href: '/superadmin/health',
      });
    }
  });
  if (signals.uptime != null && signals.uptime < UPTIME_OK) {
    raise(signals.uptime < UPTIME_BAD ? 'red' : 'amber');
    items.push({
      id: 'uptime',
      title: `Uptime is ${signals.uptime}% over 30 days`,
      tone: signals.uptime < UPTIME_BAD ? 'error' : 'warning',
      href: '/superadmin/health',
    });
  }
  if (signals.errors24h != null && signals.errors24h > ERRORS_24H_NORMAL) {
    raise('amber');
    items.push({
      id: 'errors',
      title: `${formatCount(signals.errors24h)} server errors in the last 24 hours`,
      tone: 'warning',
      href: '/superadmin/health',
    });
  }
  if (signals.failedJobs) {
    raise('amber');
    items.push({
      id: 'failed-jobs',
      title: `${formatCount(signals.failedJobs)} video ${signals.failedJobs === 1 ? 'job' : 'jobs'} failed in 24 hours`,
      tone: 'warning',
      href: '/superadmin/content',
    });
  }
  const reason = items.length
    ? items.map((i) => i.title).join(' · ')
    : null;
  // When the only signal is low uptime (services still Operational), say so — do not
  // imply the platform is down while every service tile reads Operational (D-11).
  const onlyUptime = items.length === 1 && items[0]?.id === 'uptime';
  // "Has a problem" is said only while a service is down now: a low 30-day figure beside a degraded service is not that.
  const serviceDown = services.some((svc) => serviceTone(svc.status) === 'red');
  let title = 'All services operational';
  if (level === 'red') {
    title = onlyUptime ? 'Uptime is low' : serviceDown ? 'Platform has a problem' : 'Some services need attention';
  } else if (level === 'amber') {
    title = onlyUptime ? 'Uptime needs attention' : 'Some services need attention';
  }
  return {
    level,
    title,
    reason: onlyUptime ? `${reason}. Every service is up now; minutes without a check count as down.` : reason,
    items,
    signals,
  };
}
