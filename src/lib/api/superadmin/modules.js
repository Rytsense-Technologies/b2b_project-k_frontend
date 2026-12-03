import { api, buildParams, downloadBlob, unwrap } from './http';
import { userApi } from '@/lib/api/user';

export async function fetchData(request) {
  return unwrap(await request());
}

/** Live: GET /api/v1/dashboard — institution/user counts; learning KPIs empty until analytics. */
export const dashboardApi = {
  getOverview: (params = {}) =>
    api.get(`/dashboard?${buildParams(params)}`),
};

/**
 * Live: /api/v1/universities (Super Admin only).
 * @see docs/BACKEND_STATUS_REPORT.md
 */
export const universitiesApi = {
  list: (params = {}) => {
    const query = {
      q: params.q ?? params.search,
      is_active: params.is_active,
      page: params.page ?? 1,
      page_size: params.page_size ?? params.pageSize ?? 25,
    };
    return api.get(`/universities?${buildParams(query)}`);
  },
  get: (id) => api.get(`/universities/${id}`),
  create: (payload) => api.post('/universities', payload),
  update: (id, payload) => api.patch(`/universities/${id}`, payload),
  deactivate: (id) => api.post(`/universities/${id}/deactivate`),
  reactivate: (id) => api.post(`/universities/${id}/reactivate`),
};

/**
 * Live: /api/v1/colleges (Tenant entity). Super Admin only.
 * Create is atomic college + admins[]. Soft-delete via deactivate/reactivate.
 */
export const collegesApi = {
  list: (params = {}) => {
    const query = {
      q: params.q ?? params.search,
      university_id: params.university_id,
      is_active: params.is_active,
      page: params.page ?? 1,
      page_size: params.page_size ?? params.pageSize ?? 25,
    };
    return api.get(`/colleges?${buildParams(query)}`);
  },
  get: (id) => api.get(`/colleges/${id}`),
  create: (payload) => api.post('/colleges', payload),
  update: (id, payload) => api.patch(`/colleges/${id}`, payload),
  deactivate: (id) => api.post(`/colleges/${id}/deactivate`),
  reactivate: (id) => api.post(`/colleges/${id}/reactivate`),
  /** D-26: invite another college admin after create. */
  addAdmin: (collegeId, payload) => api.post(`/colleges/${collegeId}/admins`, payload),
  /** D-26: revoke pending invite or deactivate an active admin. */
  removeAdmin: (collegeId, adminId) => api.delete(`/colleges/${collegeId}/admins/${adminId}`),
};

/**
 * Live: /api/v1/departments (Department module).
 * SA: any college · CA: own college only (server-scoped).
 */
export const departmentsApi = {
  list: ({
    page = 1,
    pageSize = 25,
    q = '',
    search = '',
    college_id = '',
    collegeId = '',
    is_active,
    status = '',
  } = {}) => {
    const query = {
      page,
      page_size: pageSize,
      q: q || search || undefined,
      college_id: college_id || collegeId || undefined,
    };
    if (is_active !== undefined && is_active !== '') {
      query.is_active = is_active;
    } else if (status) {
      const s = String(status).toLowerCase();
      if (s === 'active' || s === 'true') query.is_active = true;
      if (s === 'inactive' || s.includes('deactiv') || s === 'false') query.is_active = false;
    }
    return api.get(`/departments?${buildParams(query)}`);
  },
  get: (id) => api.get(`/departments/${id}`),
  create: (payload) => api.post('/departments', payload),
  update: (id, payload) => api.patch(`/departments/${id}`, payload),
  deactivate: (id, { force = false } = {}) =>
    api.post(`/departments/${id}/deactivate${force ? '?force=true' : ''}`),
  reactivate: (id) => api.post(`/departments/${id}/reactivate`),
};

/** Live: /api/v1/reports — institution preview + CSV; learning report types stay empty. */
export const reportsApi = {
  preview: (params = {}) =>
    api.get(`/reports/preview?${buildParams(params)}`),
  download: (format, params = {}) =>
    downloadBlob(
      () => api.get(`/reports/download?${buildParams({ ...params, format })}`, { responseType: 'blob' }),
      `report.${format}`,
    ),
};

/** Live: /api/v1/health — DB/API status; no invented uptime/p95. */
export const healthApi = {
  getStatus: () => api.get('/health'),
  getErrors: (params = {}) =>
    api.get(`/health/errors?${buildParams(params)}`),
};

/** Live: /api/v1/notifications — SOW event catalogue; deliveries empty until ESP. */
export const notificationsApi = {
  listEvents: () => api.get('/notifications/events'),
  listDeliveries: (params = {}) =>
    api.get(`/notifications/deliveries?${buildParams(params)}`),
  retryFailed: () => api.post('/notifications/deliveries/retry-failed'),
};

/**
 * Settings = auth profile surface (EPIC-03).
 * GET/PATCH /auth/me · POST /auth/change-password
 */
export const settingsApi = {
  get: () => userApi.getMe(),
  update: (payload) => {
    const body = {
      first_name: payload.first_name,
      last_name: payload.last_name,
      phone_number: payload.phone_number ?? payload.phone ?? payload.mobile,
    };
    if (payload.avatar_url !== undefined) body.avatar_url = payload.avatar_url;
    return api.patch('/auth/me', body);
  },
  changePassword: (payload) =>
    api.post('/auth/change-password', {
      current_password: payload.current_password,
      new_password: payload.new_password,
      confirm_password: payload.confirm_password,
    }),
  /** D-26: GET /auth/me/email -> { email, pending_email, expires_at } (pending_email null when nothing waits). */
  pendingEmail: () => api.get('/auth/me/email'),
  /** D-26: POST /auth/me/email/confirm. Ends every session of the account, this one included. */
  confirmEmail: ({ email, code, current_password: currentPassword }) =>
    api.post('/auth/me/email/confirm', { email, code, current_password: currentPassword }),
  /**
   * POST /auth/logout — revokes this device's refresh token and clears the
   * auth cookies. Callers still clear local state (see useAuth().logout).
   */
  logout: () => api.post('/auth/logout'),
  /**
   * Super Admin only. Last 10 "Signed in" audit rows for `email`, newest first:
   * [{ at: ISO string, ip: string | null, detail: string }].
   * GET /audit-logs takes search (ILIKE on action/actor/module/resource),
   * module and range (today | last_7_days | last_30_days, max 30 days).
   */
  recentSignIns: async (email) => {
    const target = String(email || '').trim().toLowerCase();
    if (!target) return [];
    const res = await api.get(
      `/audit-logs?${buildParams({ search: target, module: 'Authentication', range: 'last_30_days' })}`,
    );
    const body = unwrap(res);
    const items = Array.isArray(body) ? body : body?.items ?? [];
    return items
      .filter((row) => row?.action === 'Signed in'
        && String(row?.actor ?? row?.user ?? '').toLowerCase() === target)
      .map((row) => ({
        at: row.created_at ?? row.datetime ?? null,
        ip: row.ip && row.ip !== '—' ? row.ip : null,
        detail: 'Signed in',
      }))
      .sort((a, b) => String(b.at ?? '').localeCompare(String(a.at ?? '')))
      .slice(0, 10);
  },
};

/**
 * Live: /api/v1/audit-logs — Super Admin only (D-28).
 * Rows are written on university/college/user/content mutations + login.
 */
export const auditLogsApi = {
  list: (params = {}) =>
    api.get(`/audit-logs?${buildParams({
      search: params.search ?? params.q,
      module: params.module,
      college_id: params.college_id,
      range: params.range,
      page: params.page ?? 1,
      page_size: params.page_size ?? params.pageSize ?? 25,
    })}`),
  export: (params = {}) =>
    downloadBlob(
      () => api.get(`/audit-logs/export?${buildParams({
        search: params.search ?? params.q,
        module: params.module,
        college_id: params.college_id,
        range: params.range,
      })}`, { responseType: 'blob' }),
      'audit_log.csv',
    ),
};

/** Live: /api/v1/roles */
export const rolesApi = {
  list: (params = {}) => api.get(`/roles?${buildParams(params)}`),
  get: (code) => api.get(`/roles/${code}`),
  create: (payload) => api.post('/roles', payload),
  update: (code, payload) => api.patch(`/roles/${code}`, payload),
  remove: (code) => api.delete(`/roles/${code}`),
};
