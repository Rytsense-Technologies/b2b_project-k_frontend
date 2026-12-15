import api from '@/lib/axios';
import { buildParams, unwrap } from '@/lib/api/superadmin/http';

/**
 * Live: /api/v1/notifications/rules (docs/agent/redesign/notifications-plan.md § Contract).
 *
 * Personal switches use this client with the caller's default scope
 * (Faculty / Student → personal). There is no `/notifications/preferences` route.
 * GET /notifications/mine is email history. The bell uses GET /notifications/inbox.
 *
 * GET  /rules?scope=platform|tenant|department|personal&scope_id=<uuid?>
 *      → { scope, scope_id, scope_label, can_edit, groups: [{ id, name, description?, events: [
 *          { id, name, trigger, recipients, channels, mandatory, enabled, effective, editable, locked_reason } ] }] }
 *      No scope = the caller's default (SA platform · CA own college · HOD own department · Faculty / Student personal).
 * PUT  /rules/{event_id}       body { scope, scope_id?, enabled } → updated event row (403 / 409 locked / 422 mandatory).
 * POST /rules/{event_id}/test  (SA, CA, HOD, no body) → the delivery row of a sample message sent to the requester.
 *      429 after 5 tests per user in 10 minutes: show `detail`, hold the button for Retry-After (no auto-retry).
 */
export const notificationRulesApi = {
  list: async ({ scope, scopeId } = {}) => {
    const params = {};
    if (scope) params.scope = scope;
    if (scopeId) params.scope_id = scopeId;
    return unwrap(await api.get('/notifications/rules', { params }));
  },
  update: async (eventId, { scope, scopeId, enabled }) => {
    const body = { scope, enabled: Boolean(enabled) };
    if (scopeId) body.scope_id = scopeId;
    return unwrap(await api.put(`/notifications/rules/${encodeURIComponent(eventId)}`, body));
  },
  /**
   * WIRE-11: the test route takes no scope - it always sends the sample to the signed-in person,
   * using their own level's settings (app/api/v1/notifications.py send_test_notification).
   */
  sendTest: async (eventId) =>
    unwrap(await api.post(`/notifications/rules/${encodeURIComponent(eventId)}/test`)),
};

/**
 * Email history: messages Quirri emailed the signed-in person (GET /notifications/mine).
 * Rows: { id, event, event_label, channel, subject, status, created_at }. No read_at.
 * Not the bell — that is inboxNotificationsApi.
 */
export const myNotificationsApi = {
  list: async ({ page = 1, pageSize = 25, days = 30 } = {}) =>
    unwrap(await api.get(`/notifications/mine?${buildParams({ page, page_size: pageSize, days })}`)),
};

/**
 * In-app bell inbox (GET/POST /notifications/inbox*).
 * Rows: { id, event, event_label, title, body, resource_type, resource_id, link,
 *         is_read, read_at, created_at }. unread_count is always the full unread total.
 */
export const inboxNotificationsApi = {
  list: async ({ page = 1, pageSize = 25, unreadOnly = false } = {}) =>
    unwrap(await api.get(`/notifications/inbox?${buildParams({
      page,
      page_size: pageSize,
      unread_only: unreadOnly || undefined,
    })}`)),
  unreadCount: async () => unwrap(await api.get('/notifications/inbox/unread-count')),
  markRead: async (id) => unwrap(await api.post(`/notifications/inbox/${encodeURIComponent(id)}/read`)),
  markAllRead: async ({ before } = {}) =>
    unwrap(await api.post('/notifications/inbox/read-all', before ? { before } : {})),
};
