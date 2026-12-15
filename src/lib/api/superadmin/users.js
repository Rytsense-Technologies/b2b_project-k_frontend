import api from '@/lib/axios';
import { buildParams } from './http';
import { promotionBody } from '@/lib/admin/promotion';

/**
 * Live: /api/v1/users (PRJ-127, PRJ-141).
 * @see docs/BACKEND_STATUS_REPORT.md
 */
export const usersApi = {
  getUsers: ({
    page = 1,
    pageSize = 25,
    limit,
    search = '',
    q,
    role = '',
    tenantId = '',
    status = '',
    is_active,
    departmentId = '',
    programId = '',
    semesterId = '',
    yearOfStudy = '',
    includeCounts = false,
  } = {}) => {
    const query = {
      page,
      page_size: pageSize ?? limit ?? 25,
      q: q ?? search,
      role: role || undefined,
      tenant_id: tenantId || undefined,
      // GET /users?department_id= (users.py list_users) - one department only.
      department_id: departmentId || undefined,
      // Student placement filters (list_users program_id / semester_id / year_of_study).
      program_id: programId || undefined,
      semester_id: semesterId || undefined,
      year_of_study: yearOfStudy || undefined,
      // Adds counts_by_role / counts_by_status (scope + institution / department / search).
      include_counts: includeCounts ? 'true' : undefined,
    };
    if (is_active !== undefined && is_active !== '') {
      query.is_active = is_active;
    } else if (status) {
      // Server three-state filter: a pending invite is is_active=false too, so is_active alone
      // cannot tell "pending" from "deactivated".
      const s = String(status).toLowerCase();
      if (s === 'active') query.status = 'active';
      else if (s.includes('pending')) query.status = 'pending_activation';
      else if (s === 'inactive' || s.includes('deactiv')) query.status = 'deactivated';
    }
    return api.get(`/users?${buildParams(query)}`);
  },

  getUser: (userId) => api.get(`/users/${userId}`),

  /** No password — activation email is issued by the backend. */
  createUser: (payload) => {
    const body = {
      email: payload.email,
      first_name: payload.first_name,
      last_name: payload.last_name,
      role: payload.role,
      tenant_id: payload.tenant_id || payload.college_id || undefined,
      // D-01: forward canonical phone from Zod (`+91XXXXXXXXXX`); omit empty / bare +91.
      phone_number: payload.phone_number || payload.phone || undefined,
      department: payload.department || undefined,
      department_id: payload.department_id || undefined,
      program_id: payload.program_id || undefined,
      semester_id: payload.semester_id || undefined,
    };
    if (payload.course_duration_years != null && payload.course_duration_years !== '') {
      body.course_duration_years = Number(payload.course_duration_years);
    }
    if (payload.year_of_study != null && payload.year_of_study !== '') {
      body.year_of_study = Number(payload.year_of_study);
    }
    if (Array.isArray(payload.assigned_years) && payload.assigned_years.length) {
      body.assigned_years = payload.assigned_years;
    }
    if (Array.isArray(payload.assigned_semesters) && payload.assigned_semesters.length) {
      body.assigned_semesters = payload.assigned_semesters;
    }
    if (payload.replace_hod) body.replace_hod = true; // D-07: the admin confirmed replacing the head
    return api.post('/users', body);
  },

  updateUser: (userId, payload) => {
    const body = {};
    if ('first_name' in payload) body.first_name = payload.first_name;
    if ('last_name' in payload) body.last_name = payload.last_name;
    if (payload.email) body.email = payload.email; // D-26: an active account answers pending_email (owner confirms)
    if (payload.replace_hod) body.replace_hod = true;
    if ('phone_number' in payload) body.phone_number = payload.phone_number || null;
    if (payload.department_id !== undefined) body.department_id = payload.department_id || null;
    // Programme / semester may be cleared, so send null explicitly.
    if ('program_id' in payload) body.program_id = payload.program_id || null;
    if ('semester_id' in payload) body.semester_id = payload.semester_id || null;
    if ('course_duration_years' in payload) {
      body.course_duration_years = payload.course_duration_years
        ? Number(payload.course_duration_years)
        : null;
    }
    if (payload.assigned_years !== undefined) {
      body.assigned_years = Array.isArray(payload.assigned_years) ? payload.assigned_years : null;
    }
    if (payload.assigned_semesters !== undefined) {
      body.assigned_semesters = Array.isArray(payload.assigned_semesters)
        ? payload.assigned_semesters
        : null;
    }
    return api.patch(`/users/${userId}`, body);
  },

  updateUserRole: (userId, role, { replaceHod = false, confirmLastAdmin = false } = {}) =>
    api.patch(`/users/${userId}/role`, {
      role,
      ...(replaceHod ? { replace_hod: true } : {}),
      ...(confirmLastAdmin ? { confirm_last_admin: true } : {}),
    }),

  /** D-26: the API refuses a college's last active admin (409) unless the caller confirmed it. */
  deactivate: (userId, { confirmLastAdmin = false } = {}) =>
    api.post(`/users/${userId}/deactivate${confirmLastAdmin ? '?confirm_last_admin=true' : ''}`),
  reactivate: (userId) => api.post(`/users/${userId}/reactivate`),

  /** @deprecated use deactivate/reactivate */
  toggleUserStatus: (userId, status) => {
    const active = String(status).toLowerCase() === 'active';
    return active
      ? api.post(`/users/${userId}/reactivate`)
      : api.post(`/users/${userId}/deactivate`);
  },

  /** Maps to POST /auth/resend-activation { email } */
  /** Cancel an invite that was never accepted (removes the pending account). */
  revokeInvite: (userId, { confirmLastAdmin = false } = {}) =>
    api.post(`/users/${userId}/revoke-invite${confirmLastAdmin ? '?confirm_last_admin=true' : ''}`),

  /** Yearly rollover: +1 year for every active student (capped per student). dryRun previews counts only;
   * repeatConfirmed is needed when the college was already promoted this academic year. */
  bulkPromoteYear: ({ dryRun = true, repeatConfirmed = false, tenantId } = {}) =>
    api.post('/users/bulk-promote-year', promotionBody({ dryRun, repeatConfirmed, tenantId })),

  /**
   * With a user row (id): POST /users/{id}/resend-invite (audited; 429 after 20 resends per admin in 10 min,
   * or 3 per person per hour; show `detail` and hold the button for Retry-After).
   * With a bare e-mail (no id known): POST /auth/resend-activation { email }.
   */
  resendInvite: (emailOrUser) => {
    if (emailOrUser && typeof emailOrUser === 'object' && emailOrUser.id) {
      return api.post(`/users/${encodeURIComponent(emailOrUser.id)}/resend-invite`);
    }
    const email = typeof emailOrUser === 'string'
      ? emailOrUser
      : emailOrUser?.email;
    return api.post('/auth/resend-activation', { email });
  },

  /**
   * Bulk student import (≤100 rows, parsed from CSV in the browser).
   * dryRun=true checks every row and writes nothing.
   */
  bulkImportStudents: (rows, { dryRun = true } = {}) =>
    api.post('/users/bulk-import', { rows, dry_run: dryRun }),

  // WIRE-13: no /users/csv-template route exists; the bulk-import template is built in the browser
  // (StudentBulkImport), so there is no download wrapper here.
};
