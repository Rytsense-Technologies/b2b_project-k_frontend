'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useForm, Controller, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import toast from 'react-hot-toast';
import QuirriModal from '@/components/superadmin/QuirriModal';
import StudentPlacementFields from '@/components/shared/StudentPlacementFields';
import StudentPlacementModal from '@/components/shared/StudentPlacementModal';
import TeachingLoadFields from '@/components/shared/TeachingLoadFields';
import HodReplaceConfirm from '@/components/shared/HodReplaceConfirm';
import { QuirriRHFField, QuirriSelect, QuirriCombobox } from '@/components/superadmin/quirri-ui';
import {
  ModulePage,
  ModuleHead,
  TabNav,
  TabPanel,
  SegTabs,
  Panel,
  InfoList,
  DetailDrawer,
  DrawerSection,
  FormSection,
  ConfirmNote,
  Pager,
  Icon,
  SectionState,
  SearchBox,
  initials,
  countLabel,
} from '@/components/shared/module-ui';
import { ModernDonutCard } from '@/components/shared/data-viz';
import RowMenu from '@/components/superadmin/RowMenu';
import { useUrlState, useTabParam } from '@/hooks/useUrlState';
import { useDebouncedUrlSearch, pageParam } from '@/lib/superadmin/listState';
import { usersApi } from '@/lib/api/superadmin/users';
import { collegesApi, departmentsApi, fetchData } from '@/lib/api/superadmin/modules';
import { unwrap, asList, apiErrorMessage, applyApiFieldErrors } from '@/lib/api/superadmin/http';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useInviteResendHold, inviteKey, waitText } from '@/hooks/useRetryAfter';
import { fetchAllPages } from '@/lib/api/fetchAllPages';
import { ROLES } from '@/lib/permissions';
import { platformUserCreateSchema, platformUserProfileSchema } from '@/lib/validation';
import { editResolver, onlyTouched } from '@/lib/validation/editResolver';
import { useQuirriTip } from '@/components/superadmin/QuirriTooltip';
import { useAuth } from '@/hooks/useAuth';
import { formatDateTime, formatIndianPhone, collegeOptionLabel } from '@/lib/superadmin/format';
import BreakText from '@/components/shared/BreakText';
import { profileSavedMessage, requestedEmailOf } from '@/lib/auth/emailChange';

const ROLE_OPTIONS = [
  { value: '', label: 'All roles' },
  { value: ROLES.SUPERADMIN, label: 'Super Admin' },
  { value: ROLES.COLLEGE_ADMIN, label: 'College Admin' },
  { value: ROLES.HOD, label: 'HOD' },
  { value: ROLES.FACULTY, label: 'Faculty' },
  { value: ROLES.STUDENT, label: 'Student' },
];

const CREATE_ROLES = ROLE_OPTIONS.filter((o) => o.value);

const STATUS_FILTERS = [
  { value: '', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'pending', label: 'Pending' },
  { value: 'inactive', label: 'Deactivated' },
];

const PAGE_SIZE = 10;

const EMPTY_USER = {
  first_name: '',
  last_name: '',
  email: '',
  // India-only: pre-fill the country code so users type their 10-digit number directly.
  phone_number: '+91',
  role: ROLES.COLLEGE_ADMIN,
  college_id: '',
  department: '',
  department_id: '',
  program_id: '',
  semester_id: '',
  course_duration_years: '',
  year_of_study: '',
  programme_id: '',
  assigned_years: '',
  assigned_semesters: '',
  load_programmes: [],
  replace_hod: false,
};

const STATUS_TONE = { green: 'good', amber: 'low', off: 'off', red: 'err' };

// The API's `status` is authoritative: a fresh invite is is_active=false + status
// "pending_activation" and must read as pending, not deactivated.
function statusVariant(user) {
  if (isPending(user)) return 'amber';
  if (isDeactivated(user)) return 'off';
  const value = String(user?.status || '').toLowerCase();
  if (value === 'active') return 'green';
  if (value.includes('pending')) return 'amber';
  if (user?.is_active !== false && user?.is_verified !== false) return 'green';
  return 'red';
}

function userStatusLabel(user) {
  if (isPending(user)) return 'Pending activation';
  if (isDeactivated(user)) return 'Deactivated';
  const raw = String(user?.status || 'Active').replace(/_/g, ' ');
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/** Role is a category, so it may use the categorical set (redesign spec, superadmin.md §6). */
// Same series colours as before (cat-4, 1, 5, 2, 6), as tones / hex so the SVG donut can paint them.
const ROLE_COLOR = {
  [ROLES.SUPERADMIN]: { tone: 'purple' },
  [ROLES.COLLEGE_ADMIN]: { tone: 'info' },
  [ROLES.HOD]: { tone: 'cyan' },
  [ROLES.FACULTY]: { color: '#54B058' },
  [ROLES.STUDENT]: { tone: 'teal' },
};
const ROLE_CLASS = {
  [ROLES.SUPERADMIN]: 'c4',
  [ROLES.COLLEGE_ADMIN]: 'c1',
  [ROLES.HOD]: 'c5',
  [ROLES.FACULTY]: 'c2',
  [ROLES.STUDENT]: 'c6',
};

function RolePill({ role }) {
  return <span className={`sa-role sa-role--${ROLE_CLASS[role] || 'none'}`}>{roleLabel(role)}</span>;
}

function roleLabel(role) {
  const found = ROLE_OPTIONS.find((r) => r.value === role);
  return found?.label || role || '—';
}

function isPending(user) {
  const v = String(user?.status || '').toLowerCase();
  if (v) return v.includes('pending');
  return user?.is_verified === false && user?.is_active !== false;
}

function isDeactivated(user) {
  const v = String(user?.status || '').toLowerCase();
  if (v) return v.includes('deactiv') || v === 'inactive' || v === 'disabled';
  return user?.is_active === false;
}

function displayName(user) {
  return user?.name || [user?.first_name, user?.last_name].filter(Boolean).join(' ') || '—';
}

function institutionOf(user) {
  return user?.institution || user?.college || user?.tenant_name || null;
}

function lastActive(user) {
  return formatDateTime(user?.last_login_at, 'Never');
}

const SELF_REASON = 'This is your own account. Another Super Admin must change its role or deactivate it.';

function UserStatus({ user }) {
  return (
    <span className={`sp-pill sp-pill--${STATUS_TONE[statusVariant(user)]}`}>
      <i className="un-dot" aria-hidden="true" />
      {userStatusLabel(user)}
    </span>
  );
}

/* ------------------------------------------------------------ create form */
function CreateUserModal({ open, colleges, defaultCollegeId, onClose, onSaved }) {
  const {
    control,
    handleSubmit,
    setValue,
    setError,
    clearErrors,
    formState: { errors, submitCount },
  } = useForm({
    resolver: zodResolver(platformUserCreateSchema),
    defaultValues: {
      ...EMPTY_USER,
      college_id: defaultCollegeId || '',
    },
    mode: 'onBlur',
  });
  const [acting, setActing] = useState(false);
  const selectedRole = useWatch({ control, name: 'role' });
  const isStudent = selectedRole === ROLES.STUDENT;
  const isTeaching = selectedRole === ROLES.FACULTY || selectedRole === ROLES.HOD;
  const isHod = selectedRole === ROLES.HOD;
  const needsDept = isStudent || isTeaching;
  const collegeId = useWatch({ control, name: 'college_id' });
  const selectedDepartmentId = useWatch({ control, name: 'department_id' });
  const placementProgram = useWatch({ control, name: 'program_id' });
  const placementSemester = useWatch({ control, name: 'semester_id' });
  const changePlacement = useCallback(({ program_id: p, semester_id: s }) => {
    setValue('program_id', p || '');
    setValue('semester_id', s || '');
  }, [setValue]);

  // Departments of the chosen institution; the pick resets when the institution changes.
  const { data: deptData, loading: deptLoading } = useAsyncResource(
    () => (needsDept && collegeId
      ? fetchAllPages((p) => fetchData(() => departmentsApi.list({ college_id: collegeId, ...p })))
      : Promise.resolve(null)),
    [needsDept, collegeId],
    { lookup: 'departments' },
  );
  const departments = useMemo(
    () => asList(deptData, []).filter((d) => d.is_active !== false),
    [deptData],
  );
  useEffect(() => { setValue('department_id', ''); }, [collegeId, setValue]);
  // D-07: the chosen department may already have a head.
  const pickedDept = isHod ? departments.find((d) => d.id === selectedDepartmentId) : null;
  const replaceHod = useWatch({ control, name: 'replace_hod' });
  useEffect(() => { setValue('replace_hod', false); }, [selectedDepartmentId, selectedRole, setValue]);
  // Switching role hides fields whose errors would otherwise keep the summary line up.
  useEffect(() => { clearErrors(); }, [selectedRole, clearErrors]);

  const onCreate = handleSubmit(async (values) => {
    if (pickedDept?.hod_name && !values.replace_hod) {
      setError('department_id', { type: 'head', message: `${pickedDept.hod_name} already heads this department. Tick the box to replace them, or choose another department.` });
      return;
    }
    setActing(true);
    try {
      await usersApi.createUser({
        ...values,
        department_id: needsDept ? (values.department_id || undefined) : undefined,
        department: needsDept
          ? (departments.find((d) => d.id === values.department_id)?.name || undefined)
          : undefined,
        // Zod phoneField yields "+91XXXXXXXXXX" or ""; never send a bare "+91".
        phone_number: values.phone_number || undefined,
        year_of_study: isStudent ? (values.year_of_study ?? undefined) : undefined,
        program_id: isStudent ? (values.program_id || undefined) : undefined,
        semester_id: isStudent ? (values.semester_id || undefined) : undefined,
        // Students only: the API drops course_duration_years / year_of_study for faculty and HODs.
        course_duration_years: isStudent ? (values.course_duration_years || undefined) : undefined,
        assigned_years: isTeaching ? (values.assigned_years || undefined) : undefined,
        assigned_semesters: isTeaching ? (values.assigned_semesters || undefined) : undefined,
      });
      toast.success(
        values.role === ROLES.HOD
          ? 'HOD created — department assigned and activation link sent'
          : 'User created — activation link sent',
      );
      onSaved();
      onClose();
    } catch (err) {
      // D-14: "already registered" belongs on the e-mail field.
      if (!applyApiFieldErrors(err, setError, { values })) toast.error(apiErrorMessage(err, 'Failed to create user'));
    } finally {
      setActing(false);
    }
  });

  return (
    <QuirriModal
      open={open}
      onClose={onClose}
      title="Create user"
      crumb="The user sets their own password from an activation link"
      wide
      footer={(
        <>
          <button type="button" className="sd-btn sd-btn--ghost" onClick={onClose}>Cancel</button>
          <div className="right">
            <button type="button" className="sd-btn sd-btn--amber" onClick={onCreate} disabled={acting}>
              <Icon name="send" size={16} />
              {acting ? 'Creating…' : 'Create and send invite'}
            </button>
          </div>
        </>
      )}
    >
      <form onSubmit={onCreate} noValidate className="un-form sa-form">
        <FormSection n={1} title="Person" sub="Name and contact details. The activation link goes to this email.">
          <div className="grid2">
            <QuirriRHFField
              control={control}
              name="first_name"
              fieldType="personName"
              label="First name"
            />
            <QuirriRHFField
              control={control}
              name="last_name"
              fieldType="personName"
              label="Last name"
            />
            <QuirriRHFField
              control={control}
              name="email"
              fieldType="email"
              label="Email address"
              placeholder="name@college.edu"
            />
            <QuirriRHFField
              control={control}
              name="phone_number"
              fieldType="phone"
              label="Phone number"
              placeholder="+91…"
            />
          </div>
        </FormSection>

        <FormSection n={2} title="Role and institution" sub="What the user can do, and where.">
          <div className="grid2">
            <Controller
              control={control}
              name="role"
              render={({ field, fieldState }) => (
                <QuirriSelect
                  id="create-role"
                  label="Role"
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  name={field.name}
                  error={fieldState.error?.message}
                  options={CREATE_ROLES.map((opt) => ({ value: opt.value, label: opt.label }))}
                />
              )}
            />
            <Controller
              control={control}
              name="college_id"
              render={({ field, fieldState }) => (
                <QuirriSelect
                  id="create-college"
                  label="Institution"
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  name={field.name}
                  placeholder="Select institution"
                  error={fieldState.error?.message}
                  hint="Required for College Admin, HOD, Faculty, and Student. Optional for Super Admin."
                  options={colleges.filter((c) => c.is_active !== false).map((c, _i, all) => ({ value: c.id, label: collegeOptionLabel(c, all) }))}
                />
              )}
            />
          </div>
          {needsDept ? (
            <Controller
              control={control}
              name="department_id"
              render={({ field, fieldState }) => (
                <QuirriSelect
                  id="create-department"
                  label="Department"
                  full
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  name={field.name}
                  disabled={!collegeId || deptLoading || !departments.length}
                  placeholder={
                    !collegeId ? 'Select an institution first'
                      : deptLoading ? 'Loading departments…'
                        : departments.length ? 'Select department' : 'No departments yet'
                  }
                  hint={
                    collegeId && !deptLoading && !departments.length
                      ? 'Add departments to this institution on the Departments page.'
                      : isHod
                        ? 'Required for an HOD — they head this department.'
                        : isStudent
                          ? 'Required for a student.'
                          : 'Optional. Scopes the person to one department.'
                  }
                  error={fieldState.error?.message}
                  options={departments.map((d) => ({ value: d.id, label: d.code ? `${d.name} (${d.code})` : d.name }))}
                />
              )}
            />
          ) : null}
          <HodReplaceConfirm
            headName={pickedDept?.hod_name}
            departmentName={pickedDept?.name}
            checked={replaceHod}
            onChange={(v) => { setValue('replace_hod', v); if (v) clearErrors('department_id'); }}
          />
        </FormSection>

        {isStudent ? (
          <FormSection n={3} title="Programme and semester" sub="Optional. Puts the student in the right subjects and chapters.">
            <StudentPlacementFields
              idPrefix="create"
              departmentId={selectedDepartmentId}
              programId={placementProgram}
              semesterId={placementSemester}
              onChange={changePlacement}
            />
          </FormSection>
        ) : null}

        {isStudent && !placementSemester ? (
          <FormSection n={4} title="Study details" sub="Optional. Helps place the student in the right year.">
            <div className="grid2">
              <QuirriRHFField
                control={control}
                name="course_duration_years"
                fieldType="positiveInt"
                label="Programme duration (years)"
                placeholder="e.g. 4"
                hint="Optional — e.g. 3 for Arts, 4 for BTech."
              />
              <QuirriRHFField
                control={control}
                name="year_of_study"
                fieldType="positiveInt"
                label="Current year of study"
                placeholder="e.g. 2"
                hint="Cannot exceed programme duration when both are set."
              />
            </div>
          </FormSection>
        ) : null}

        {isTeaching ? (
          <FormSection n={3} title="Teaching load" sub="Optional. Years and semesters this person teaches — capped by the selected programme.">
            <TeachingLoadFields
              control={control}
              setValue={setValue}
              departmentId={selectedDepartmentId}
              idPrefix="create-teach"
            />
          </FormSection>
        ) : null}

        {submitCount > 0 && Object.keys(errors).length > 0 ? (
          <div className="hint field-error" role="alert">
            Check the highlighted fields and try again.
          </div>
        ) : null}
        <ConfirmNote icon="key" title="No password field — by design">
          The account is created inactive and an activation link is sent. The administrator never knows the user&apos;s password.
        </ConfirmNote>
      </form>
    </QuirriModal>
  );
}

/* ------------------------------------------------------ edit profile (D-26) */
function EditProfileModal({ user, isSelf, onClose, onSaved }) {
  // D-26 (merged API): an active account's new address only takes effect once its owner confirms the code
  // mailed to it (Settings); a never-activated one changes at once. A deactivated account is refused (409).
  const emailLocked = isDeactivated(user);
  const isTeaching = user.role === ROLES.FACULTY || user.role === ROLES.HOD;
  const isHod = user.role === ROLES.HOD;
  const needsDept = isTeaching || user.role === ROLES.STUDENT;
  const collegeId = user.tenant_id || user.college_id || '';
  const [loaded] = useState(() => ({
      first_name: user.first_name || '',
      last_name: user.last_name || '',
      last_name_optional: !user.last_name,
      email: user.email || '',
      load_programmes: [],
      replace_hod: false,
      phone_number: formatIndianPhone(user.phone_number || user.phone) || '+91',
      department_id: user.department_id ? String(user.department_id) : '',
      programme_id: '',
      course_duration_years: user.course_duration_years ? String(user.course_duration_years) : '',
      assigned_years: Array.isArray(user.assigned_years) ? user.assigned_years.join(', ') : '',
      assigned_semesters: Array.isArray(user.assigned_semesters) ? user.assigned_semesters.join(', ') : '',
      role: user.role,
  }));
  const {
    control,
    handleSubmit,
    getValues,
    setValue,
    setError,
    clearErrors,
    formState: { errors, submitCount },
  } = useForm({
    resolver: editResolver(platformUserProfileSchema, () => loaded),
    defaultValues: loaded,
    mode: 'onBlur',
  });
  const [acting, setActing] = useState(false);
  const selectedDepartmentId = useWatch({ control, name: 'department_id' });

  const { data: deptData, loading: deptLoading } = useAsyncResource(
    () => (needsDept && collegeId
      ? fetchAllPages((p) => fetchData(() => departmentsApi.list({ college_id: collegeId, ...p })))
      : Promise.resolve(null)),
    [needsDept, collegeId],
    { lookup: 'departments' },
  );
  const departments = useMemo(
    // Their own department stays in the list when it was archived since, so the form can be saved.
    () => asList(deptData, []).filter((d) => d.is_active !== false || String(d.id) === String(user.department_id)),
    [deptData, user.department_id],
  );
  // D-07: moving an HOD into a department that already has a head.
  const pickedDept = isHod && selectedDepartmentId !== String(user.department_id || '')
    ? departments.find((d) => d.id === selectedDepartmentId) : null;
  const headName = pickedDept && String(pickedDept.hod_user_id) !== String(user.id) ? pickedDept.hod_name : null;
  const replaceHod = useWatch({ control, name: 'replace_hod' });
  useEffect(() => { setValue('replace_hod', false); }, [selectedDepartmentId, setValue]);

  const onSave = handleSubmit(async (values) => {
    if (headName && !values.replace_hod) {
      setError('department_id', { type: 'head', message: `${headName} already heads this department. Tick the box to replace them, or choose another department.` });
      return;
    }
    setActing(true);
    try {
      const sentEmail = !emailLocked && values.email !== String(user.email || '').toLowerCase() ? values.email : undefined;
      const res = unwrap(await usersApi.updateUser(user.id, onlyTouched({
        first_name: values.first_name,
        ...(values.last_name ? { last_name: values.last_name } : {}),
        email: sentEmail,
        replace_hod: values.replace_hod,
        phone_number: values.phone_number || null,
        department_id: needsDept ? (values.department_id || null) : undefined,
        // Programme duration is UI-only for teaching load caps (D-06); not stored on staff.
        assigned_years: isTeaching ? (values.assigned_years || null) : undefined,
        assigned_semesters: isTeaching ? (values.assigned_semesters || null) : undefined,
      }, getValues(), loaded, ['first_name', 'last_name', 'phone_number', 'department_id', 'assigned_years', 'assigned_semesters'])));
      const requested = requestedEmailOf(res);
      toast.success(profileSavedMessage(res, { sentEmail: requested ? undefined : sentEmail, name: displayName(user) }));
      onSaved({ requestedEmail: requested });
      onClose();
    } catch (err) {
      if (!applyApiFieldErrors(err, setError, { values })) toast.error(apiErrorMessage(err, 'Failed to update profile'));
    } finally {
      setActing(false);
    }
  });

  return (
    <QuirriModal
      open
      onClose={onClose}
      title="Edit profile"
      crumb={[displayName(user), user.email].filter(Boolean).join(' · ')}
      wide
      footer={(
        <>
          <button type="button" className="sd-btn sd-btn--ghost" onClick={onClose}>Cancel</button>
          <div className="right">
            <button type="button" className="sd-btn sd-btn--amber" onClick={onSave} disabled={acting}>
              <Icon name="tick" size={16} /> {acting ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </>
      )}
    >
      <form onSubmit={onSave} noValidate className="un-form sa-form">
        <FormSection n={1} title="Person" sub="Name and contact details.">
          <div className="grid2">
            <QuirriRHFField control={control} name="first_name" fieldType="personName" label="First name" />
            <QuirriRHFField control={control} name="last_name" fieldType="personName" label="Last name" />
          </div>
          <div className="grid2">
            <QuirriRHFField
              control={control}
              name="email"
              fieldType="email"
              label="Email address"
              disabled={emailLocked}
              hint={emailLocked
                ? 'Reactivate this account before changing its email.'
                : isPending(user)
                  ? 'Changing it sends a new invite and cancels the old one.'
                  : isSelf
                    ? 'We send a code to the new address. Confirm it in Settings; until then you sign in with the current one.'
                    : 'We send a code to the new address. It changes only when they confirm it in their Settings.'}
            />
            <QuirriRHFField
              control={control}
              name="phone_number"
              fieldType="phone"
              label="Phone number"
              placeholder="+91…"
            />
          </div>
        </FormSection>
        {needsDept ? (
          <FormSection n={2} title="Department" sub={isHod ? 'An HOD must belong to the department they head.' : user.role === ROLES.STUDENT ? 'Required for a student.' : 'Optional placement.'}>
            <Controller
              control={control}
              name="department_id"
              render={({ field, fieldState }) => (
                <QuirriCombobox
                  id="edit-department"
                  label="Department"
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  name={field.name}
                  disabled={deptLoading || !departments.length}
                  placeholder={deptLoading ? 'Loading departments…' : 'Select department'}
                  error={fieldState.error?.message}
                  options={departments.map((d) => ({ value: d.id, label: d.code ? `${d.name} (${d.code})` : d.name }))}
                  emptyMessage="No active departments"
                />
              )}
            />
            <HodReplaceConfirm
              headName={headName}
              departmentName={pickedDept?.name}
              checked={replaceHod}
              onChange={(v) => { setValue('replace_hod', v); if (v) clearErrors('department_id'); }}
            />
          </FormSection>
        ) : null}
        {isTeaching ? (
          <FormSection n={3} title="Teaching load" sub="Years and semesters this person teaches.">
            <TeachingLoadFields
              control={control}
              setValue={setValue}
              departmentId={selectedDepartmentId}
              idPrefix="edit-teach"
            />
          </FormSection>
        ) : null}
        {submitCount > 0 && Object.keys(errors).length > 0 ? (
          <div className="hint field-error" role="alert">Check the highlighted fields and try again.</div>
        ) : null}
      </form>
    </QuirriModal>
  );
}

/* ------------------------------------------------------ status confirm */
const isLastAdminRefusal = (err) => err?.response?.status === 409
  && /last college administrator/i.test(String(err?.response?.data?.detail || ''));
const LAST_ADMIN_TEXT = 'Nobody else can manage this college until another administrator activates their account. A pending invite does not count. Continue only to block this person at once.';

function StatusConfirm({ user, busy, lastAdmin, onCancel, onConfirm }) {
  if (!user) return null;
  const deactivating = !isDeactivated(user);
  const name = displayName(user);
  return (
    <QuirriModal
      open
      onClose={onCancel}
      title={deactivating ? 'Deactivate user?' : 'Reactivate user?'}
      crumb={[name, user.email].filter(Boolean).join(' · ')}
      footer={(
        <>
          <button type="button" className="sd-btn sd-btn--ghost" onClick={onCancel} disabled={busy}>Cancel</button>
          <div className="right">
            <button
              type="button"
              className={`sd-btn ${deactivating ? 'un-btn-danger' : 'sd-btn--teal'}`}
              onClick={onConfirm}
              disabled={busy}
            >
              {busy ? 'Updating…' : lastAdmin ? 'Deactivate anyway' : deactivating ? 'Deactivate' : 'Reactivate'}
            </button>
          </div>
        </>
      )}
    >
      <ConfirmNote
        danger={deactivating}
        title={deactivating ? 'Nothing is deleted.' : 'The user can sign in again.'}
      >
        {deactivating
          ? `${name} can no longer sign in. Their records are kept and you can reactivate the account at any time.`
          : `${name} regains access with their existing role and institution.`}
      </ConfirmNote>
      {lastAdmin ? (
        <div role="alert" className="sa-gap-top">
          <ConfirmNote danger icon="alert" title="This is the college’s last administrator.">
            {LAST_ADMIN_TEXT}
          </ConfirmNote>
        </div>
      ) : null}
    </QuirriModal>
  );
}

/* -------------------------------------------------------------- drawer */
function UserDrawer({ user, isSelf, requestedEmail, acting, resendWait = 0, onClose, onResend, onRevoke, onToggle, onChangeRole, onPlacement, onEditProfile }) {
  // GET /users/{id} reports `pending_email` (an e-mail change waiting for the owner's code); list rows do not.
  const detailId = user && !isPending(user) && !isDeactivated(user) ? user.id : null;
  const { data: detail } = useAsyncResource(
    async () => (detailId ? unwrap(await usersApi.getUser(detailId)) : null),
    [detailId],
  );
  if (!user) return null;
  const name = displayName(user);
  const pending = isPending(user);
  const deactivated = isDeactivated(user);
  // The server's answer wins once loaded (null after the owner confirmed); until then, a change asked in this visit.
  const loadedDetail = detail && String(detail.id) === String(user.id) ? detail : null;
  const pendingEmail = loadedDetail ? requestedEmailOf(loadedDetail) : requestedEmail;

  let footer;
  if (pending) {
    footer = (
      <>
        <button type="button" className="sd-btn sd-btn--ghost sd-btn--sm" onClick={() => onEditProfile(user)} disabled={acting}>
          <Icon name="edit" size={16} /> Edit profile
        </button>
        <button type="button" className="sd-btn sd-btn--danger sd-btn--sm" onClick={() => onRevoke(user)} disabled={acting || isSelf}>
          Cancel invite
        </button>
        <button type="button" className="sd-btn sd-btn--teal sd-btn--sm" onClick={() => onResend(user)} disabled={acting || resendWait > 0}>
          <Icon name="send" size={16} /> {resendWait > 0 ? `Wait ${waitText(resendWait)}` : 'Resend invite'}
        </button>
      </>
    );
  } else if (deactivated) {
    footer = (
      <>
        <button type="button" className="sd-btn sd-btn--ghost sd-btn--sm" onClick={() => onEditProfile(user)} disabled={acting}>
          <Icon name="edit" size={16} /> Edit profile
        </button>
        <button type="button" className="sd-btn sd-btn--teal sd-btn--sm" onClick={() => onToggle(user)} disabled={acting}>
          <Icon name="refresh" size={16} /> Reactivate
        </button>
      </>
    );
  } else if (isSelf) {
    // Own account: no role / deactivate actions (the API refuses both); profile edits are fine.
    footer = (
      <button type="button" className="sd-btn sd-btn--ghost sd-btn--sm" onClick={() => onEditProfile(user)} disabled={acting}>
        <Icon name="edit" size={16} /> Edit profile
      </button>
    );
  } else {
    footer = (
      <>
        <button type="button" className="sd-btn sd-btn--ghost sd-btn--sm" onClick={() => onEditProfile(user)} disabled={acting}>
          <Icon name="edit" size={16} /> Edit profile
        </button>
        <button type="button" className="sd-btn sd-btn--danger sd-btn--sm" onClick={() => onToggle(user)} disabled={acting}>
          Deactivate
        </button>
        <button type="button" className="sd-btn sd-btn--teal sd-btn--sm" onClick={() => onChangeRole(user)} disabled={acting}>
          <Icon name="shield" size={16} /> Change role
        </button>
      </>
    );
  }
  if (user.role === ROLES.STUDENT && !deactivated && user.department_id) {
    footer = (
      <>
        {footer}
        <button type="button" className="sd-btn sd-btn--ghost sd-btn--sm" onClick={() => onPlacement(user)} disabled={acting}>
          <Icon name="tree" size={16} /> Set programme
        </button>
      </>
    );
  }

  return (
    <DetailDrawer
      open
      onClose={onClose}
      eyebrow="Platform user"
      title={name}
      mono={name}
      pills={(
        <>
          <span className="sp-pill sp-pill--glass">{roleLabel(user.role)}</span>
          <UserStatus user={user} />
        </>
      )}
      footer={footer}
    >
      <DrawerSection title="Account">
        <InfoList
          items={[
            { label: 'Email', value: user.email, full: true },
            ...(pendingEmail ? [{ label: 'Email change pending', value: pendingEmail, full: true }] : []),
            { label: 'Phone', value: formatIndianPhone(user.phone_number || user.phone) || null },
            { label: 'Role', value: roleLabel(user.role) },
            { label: 'Institution', value: institutionOf(user) },
            // D-55: Super Admins and College Admins have no department, so the row is not shown for them.
            ...([ROLES.HOD, ROLES.FACULTY, ROLES.STUDENT].includes(user.role) ? [
              { label: 'Department', value: user.department_name || user.department },
            ] : []),
            ...(user.role === ROLES.STUDENT ? [
              { label: 'Programme', value: user.program_name || 'Not set' },
              { label: 'Semester', value: user.semester_name || 'Not set' },
            ] : []),
            { label: 'Status', value: userStatusLabel(user) },
            { label: 'Last active', value: lastActive(user) },
          ]}
        />
      </DrawerSection>

      <DrawerSection title="Access">
        {pending ? (
          <SectionState title="Waiting for activation">
            The user has not set a password yet. Resend the invite if the link has expired.
          </SectionState>
        ) : deactivated ? (
          <SectionState title="Account deactivated">
            The user cannot sign in. Reactivate to restore access with the same role.
          </SectionState>
        ) : (
          <SectionState title={isSelf ? 'Your account' : 'Signed up and active'}>
            {isSelf ? SELF_REASON : 'Role changes are guarded — an admin cannot raise a user above their own role.'}
          </SectionState>
        )}
      </DrawerSection>
    </DetailDrawer>
  );
}

/* ---------------------------------------------------------------- page */
const STAFF_ROLES = [ROLES.COLLEGE_ADMIN, ROLES.HOD, ROLES.FACULTY];

/** Module tabs: each one is the same table with a role / status preset. */
const TABS = [
  { value: 'all', label: 'All users' },
  { value: 'students', label: 'Students' },
  { value: 'staff', label: 'Staff' },
  { value: 'superadmins', label: 'Super Admins' },
  { value: 'pending', label: 'Pending invites' },
];
const TAB_KEYS = TABS.map((t) => t.value);

/**
 * One call with include_counts=true: counts_by_role and counts_by_status for the caller's scope
 * plus the institution / department / search filters (role and status filters are ignored).
 */
async function loadUserCounts({ q, institution, department }) {
  const res = unwrap(await usersApi.getUsers({
    page: 1, pageSize: 1, includeCounts: true, search: q, tenantId: institution, departmentId: department,
  }));
  const byRole = res?.counts_by_role || {};
  const byStatus = res?.counts_by_status || {};
  const roles = Object.fromEntries(Object.values(ROLES).map((r) => [r, Number(byRole[r]) || 0]));
  // The Super Admins tab ignores institution / department (Super Admins have none), so its badge
  // is counted the same way: platform-wide, search only.
  let superadminsTab = roles[ROLES.SUPERADMIN];
  if (institution || department) {
    const sa = unwrap(await usersApi.getUsers({ page: 1, pageSize: 1, role: ROLES.SUPERADMIN, search: q }));
    superadminsTab = typeof sa?.total === 'number' ? sa.total : null;
  }
  return {
    superadminsTab,
    all: Object.values(byRole).reduce((a, n) => a + (Number(n) || 0), 0),
    active: Number(byStatus.active) || 0,
    pending: Number(byStatus.pending_activation) || 0,
    deactivated: Number(byStatus.deactivated) || 0,
    roles,
  };
}

function UsersView() {
  const [tab] = useTabParam(TAB_KEYS, 'all');
  const [url, setUrl] = useUrlState({ q: '', role: '', institution: '', department: '', status: '', page: '1' });
  const page = pageParam(url.page);
  const [search, setSearch] = useDebouncedUrlSearch(url.q, (q) => setUrl({ q, page: '1' }));
  const [createOpen, setCreateOpen] = useState(false);
  const [editUser, setEditUser] = useState(null);
  // D-26: requests made in this visit (the user detail does not report a waiting address).
  const [requestedEmails, setRequestedEmails] = useState({});
  const [roleModal, setRoleModal] = useState(null);
  const [newRole, setNewRole] = useState('');
  // D-07: the API says who heads the department; saving again then replaces them.
  const [roleConflict, setRoleConflict] = useState('');
  const [roleConfirmed, setRoleConfirmed] = useState({ replaceHod: false, confirmLastAdmin: false });
  const [lastAdmin, setLastAdmin] = useState(false);
  const [acting, setActing] = useState(false);
  const resendRetry = useInviteResendHold();
  const [drawerUser, setDrawerUser] = useState(null);
  const [placementUser, setPlacementUser] = useState(null);
  const [confirmUser, setConfirmUser] = useState(null);
  const [revokeUser, setRevokeUser] = useState(null);
  const { TipLayer } = useQuirriTip();
  const { user: me } = useAuth();
  const isSelf = useCallback((u) => Boolean(me?.id && u?.id && String(me.id) === String(u.id)), [me?.id]);

  const { data: collegeData } = useAsyncResource(
    () => fetchAllPages((p) => fetchData(() => collegesApi.list(p))),
    [],
    { lookup: 'colleges' },
  );
  const colleges = useMemo(() => asList(collegeData, []), [collegeData]);
  const collegeById = useMemo(() => new Map(colleges.map((c) => [String(c.id), c])), [colleges]);

  const { data: deptData } = useAsyncResource(
    () => (url.institution
      ? fetchAllPages((p) => fetchData(() => departmentsApi.list({ college_id: url.institution, ...p })))
      : Promise.resolve(null)),
    [url.institution],
    { lookup: 'departments' },
  );
  const departments = useMemo(() => asList(deptData, []), [deptData]);

  const { data: counts, reload: reloadCounts } = useAsyncResource(
    () => loadUserCounts({ q: url.q, institution: url.institution, department: url.department }),
    [url.q, url.institution, url.department],
  );
  // Role / status presets per tab; the role select narrows within All and Staff.
  const roleOptions = tab === 'staff'
    ? [{ value: '', label: 'All staff roles' }, ...ROLE_OPTIONS.filter((o) => STAFF_ROLES.includes(o.value))]
    : ROLE_OPTIONS;
  const roleChoice = roleOptions.some((o) => o.value === url.role) ? url.role : '';
  const query = useMemo(() => {
    let role = roleChoice;
    if (tab === 'students') role = ROLES.STUDENT;
    else if (tab === 'superadmins') role = ROLES.SUPERADMIN;
    else if (tab === 'staff' && !role) role = STAFF_ROLES.join(',');
    else if (tab === 'pending') role = roleChoice;
    return {
      page,
      pageSize: PAGE_SIZE,
      search: url.q,
      role,
      status: tab === 'pending' ? 'pending' : url.status,
      tenantId: tab === 'superadmins' ? '' : url.institution,
      departmentId: tab === 'superadmins' ? '' : url.department,
    };
  }, [tab, roleChoice, page, url.q, url.status, url.institution, url.department]);

  const { data, loading, error, reload } = useAsyncResource(
    async () => unwrap(await usersApi.getUsers(query)),
    [query],
  );

  const users = useMemo(
    () => (Array.isArray(data) ? data : asList(data?.users || data, [])),
    [data],
  );
  const total = data?.total ?? users.length;
  const filtersOn = Boolean(url.q || roleChoice || url.status || url.institution || url.department);

  const refresh = async () => {
    await reload();
    reloadCounts().catch(() => {});
  };

  // One URL write: the tab plus a reset of the role / status presets (search and institution stay).
  const changeTab = (v) => {
    setUrl({ tab: v === 'all' ? null : v, role: '', status: '', page: '1' }, { push: true });
  };

  const institutionCell = (u) => {
    const c = u?.tenant_id ? collegeById.get(String(u.tenant_id)) : null;
    if (c) {
      return (
        <span className="sa-inst">
          <span>{c.name}</span>
          <small>{[c.code, c.is_active === false ? 'inactive' : null].filter(Boolean).join(' · ')}</small>
        </span>
      );
    }
    return institutionOf(u) || <span className="sa-muted">Platform</span>;
  };

  /** Resolves false when the dialog must stay open for a second confirmation. */
  const handleToggleStatus = async (user) => {
    setActing(true);
    try {
      if (isDeactivated(user)) {
        await usersApi.reactivate(user.id);
        toast.success('User reactivated');
      } else {
        await usersApi.deactivate(user.id, { confirmLastAdmin: lastAdmin });
        toast.success('User deactivated');
      }
      await refresh();
    } catch (err) {
      if (isLastAdminRefusal(err)) {
        setLastAdmin(true);
        return false;
      }
      toast.error(apiErrorMessage(err, 'Failed to update status'));
    } finally {
      setActing(false);
    }
  };

  const handleResend = async (user) => {
    if (resendRetry.disabled(inviteKey(user))) return;
    setActing(true);
    try {
      await usersApi.resendInvite(user);
      toast.success('Invite resent');
    } catch (err) {
      // 429: show the server's wait message and hold Resend for Retry-After (that person, or every row for the per-admin limit).
      resendRetry.arm(err, inviteKey(user));
      toast.error(apiErrorMessage(err, 'Failed to resend invite'));
    } finally {
      setActing(false);
    }
  };

  const confirmRevoke = async () => {
    const user = revokeUser;
    if (!user) return;
    setActing(true);
    try {
      await usersApi.revokeInvite(user.id, { confirmLastAdmin: lastAdmin });
      toast.success(`Invite for ${user.email} cancelled`);
      setRevokeUser(null);
      setDrawerUser(null);
      await refresh();
    } catch (err) {
      if (isLastAdminRefusal(err)) setLastAdmin(true);
      else toast.error(apiErrorMessage(err, 'Could not cancel the invite'));
    } finally {
      setActing(false);
    }
  };

  const openRoleChange = (user) => {
    setDrawerUser(null);
    setRoleModal(user);
    setRoleConflict('');
    setRoleConfirmed({ replaceHod: false, confirmLastAdmin: false });
    setNewRole(user.role || '');
  };

  const handleRoleSave = async () => {
    if (!roleModal?.id || !newRole) return;
    setActing(true);
    try {
      await usersApi.updateUserRole(roleModal.id, newRole, roleConfirmed);
      toast.success('Role updated');
      setRoleModal(null);
      await refresh();
    } catch (err) {
      const message = apiErrorMessage(err, 'Failed to update role');
      if (isLastAdminRefusal(err)) {
        setRoleConfirmed((c) => ({ ...c, confirmLastAdmin: true }));
        setRoleConflict(LAST_ADMIN_TEXT);
      } else if (err?.response?.status === 409 && /already heads/.test(message)) {
        setRoleConfirmed((c) => ({ ...c, replaceHod: true }));
        setRoleConflict(message);
      } else toast.error(message);
    } finally {
      setActing(false);
    }
  };

  const closeDrawer = useCallback(() => setDrawerUser(null), []);
  const askToggle = (user) => {
    setDrawerUser(null);
    setLastAdmin(false);
    setConfirmUser(user);
  };
  const askRevoke = (user) => {
    setLastAdmin(false);
    setRevokeUser(user);
  };
  const confirmToggle = async () => {
    if (!confirmUser) return;
    if ((await handleToggleStatus(confirmUser)) !== false) setConfirmUser(null);
  };

  const menuItems = (user) => {
    const pending = isPending(user);
    const deactivated = isDeactivated(user);
    const self = isSelf(user);
    return [
      { label: 'View details', icon: 'eye', onClick: () => setDrawerUser(user) },
      { label: 'Edit profile', icon: 'edit', disabled: acting, onClick: () => setEditUser(user) },
      pending ? {
        label: resendRetry.disabled(inviteKey(user)) ? `Resend invite (wait ${waitText(resendRetry.seconds(inviteKey(user)))})` : 'Resend invite',
        icon: 'send',
        disabled: acting || resendRetry.disabled(inviteKey(user)),
        onClick: () => handleResend(user),
      } : null,
      pending && !self ? { label: 'Cancel invite', icon: 'x', danger: true, disabled: acting, onClick: () => askRevoke(user) } : null,
      !pending && !deactivated && !self ? { label: 'Change role', icon: 'shield', disabled: acting, onClick: () => openRoleChange(user) } : null,
      user.role === ROLES.STUDENT && !deactivated && user.department_id
        ? { label: 'Set programme', icon: 'tree', disabled: acting, onClick: () => setPlacementUser(user) } : null,
      !pending && !deactivated && !self ? { label: 'Deactivate', icon: 'lock', danger: true, disabled: acting, onClick: () => askToggle(user) } : null,
      deactivated ? { label: 'Reactivate', icon: 'refresh', disabled: acting, onClick: () => askToggle(user) } : null,
    ];
  };

  const n = (v) => (v == null ? null : countLabel(v));
  const staffCount = counts
    ? STAFF_ROLES.reduce((a, r) => (a == null || counts.roles[r] == null ? null : a + counts.roles[r]), 0)
    : null;
  const tabs = TABS.map((t) => ({
    ...t,
    count: !counts ? undefined : {
      all: n(counts.all),
      students: n(counts.roles[ROLES.STUDENT]),
      staff: n(staffCount),
      superadmins: n(counts.superadminsTab),
      pending: n(counts.pending),
    }[t.value] ?? undefined,
  }));

  const roleParts = CREATE_ROLES.map((r) => ({
    key: r.value,
    label: r.label,
    value: counts?.roles[r.value] || 0,
    ...ROLE_COLOR[r.value],
  }));
  const statusParts = [
    { key: 'active', label: 'Active', value: counts?.active || 0, tone: 'good' },
    { key: 'pending', label: 'Pending activation', value: counts?.pending || 0, tone: 'warn' },
    { key: 'deactivated', label: 'Deactivated', value: counts?.deactivated || 0, tone: 'neutral' },
  ];
  const tabTitle = TABS.find((t) => t.value === tab)?.label || 'Users';

  return (
    <ModulePage className="sa-page">
      <TipLayer />
      <ModuleHead
        actions={(
          <>
          <button type="button" className="sd-btn sd-btn--amber" onClick={() => setCreateOpen(true)}>
            <Icon name="userPlus" size={16} /> Create user
          </button>
          </>
        )}
      />

      <TabNav tabs={tabs} value={tab} onChange={changeTab} label="User groups" idBase="users" />

      <TabPanel value={tab} current={tab} idBase="users">
        {tab === 'all' ? (
          <div className="dv-grid">
            {counts ? (
              <ModernDonutCard title="Users by role" totalLabel="Total users" unit="Users" parts={roleParts} />
            ) : (
              <Panel title="Users by role"><p className="dv-empty">Loading…</p></Panel>
            )}
            {counts ? (
              <ModernDonutCard
                title="Account status"
                totalLabel="Total users"
                unit="Users"
                parts={statusParts}
                note={counts.pending
                  ? { text: `${countLabel(counts.pending)} ${counts.pending === 1 ? 'invite' : 'invites'} not accepted yet.`, link: { href: '/superadmin/users?tab=pending', label: 'View pending' } }
                  : null}
              />
            ) : (
              <Panel title="Account status"><p className="dv-empty">Loading…</p></Panel>
            )}
          </div>
        ) : null}

        <Panel
          title={tabTitle}
          sub={data ? `${countLabel(total)} ${total === 1 ? 'person' : 'people'}${filtersOn ? (total === 1 ? ' matches these filters' : ' match these filters') : ''}` : null}
          bodyClassName={null}
          toolbar={(
            <>
              <SearchBox
                placeholder="Search name or email…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {tab === 'all' || tab === 'staff' || tab === 'pending' ? (
                <div className="sa-filter-select sa-filter-select--wide">
                  <QuirriSelect
                    ariaLabel="Filter by role"
                    value={roleChoice}
                    onChange={(e) => setUrl({ role: e.target.value, page: '1' })}
                    options={roleOptions.map((opt) => ({ value: opt.value, label: opt.label }))}
                  />
                </div>
              ) : null}
              {tab !== 'superadmins' ? (
                <>
                  <div className="sa-filter-select sa-filter-select--wide">
                    <QuirriSelect
                      ariaLabel="Filter by institution"
                      value={url.institution}
                      onChange={(e) => setUrl({ institution: e.target.value, department: '', page: '1' })}
                      placeholder="All institutions"
                      options={colleges.map((c) => ({ value: String(c.id), label: collegeOptionLabel(c, colleges) }))}
                    />
                  </div>
                  <div className="sa-filter-select sa-filter-select--wide">
                    <QuirriSelect
                      ariaLabel="Filter by department"
                      value={url.department}
                      onChange={(e) => setUrl({ department: e.target.value, page: '1' })}
                      placeholder="All departments"
                      disabled={!url.institution || !departments.length}
                      options={departments.map((d) => ({ value: String(d.id), label: d.code ? `${d.name} (${d.code})` : d.name }))}
                    />
                  </div>
                </>
              ) : null}
              {tab !== 'pending' ? (
                <SegTabs
                  label="Filter by status"
                  options={STATUS_FILTERS}
                  value={url.status}
                  onChange={(v) => setUrl({ status: v, page: '1' })}
                  trailing={filtersOn ? (
                    <button
                      type="button"
                      className="sd-btn sd-btn--ghost sd-btn--sm"
                      onClick={() => setUrl({ q: '', role: '', institution: '', department: '', status: '', page: '1' })}
                    >
                      Clear
                    </button>
                  ) : null}
                />
              ) : filtersOn ? (
                <button
                  type="button"
                  className="sd-btn sd-btn--ghost sd-btn--sm"
                  onClick={() => setUrl({ q: '', role: '', institution: '', department: '', status: '', page: '1' })}
                >
                  Clear
                </button>
              ) : null}
            </>
          )}
        >
          {error ? (
            <div className="sa-panel-state">
              <SectionState
                tone="err"
                title="Could not load users"
                action={(
                  <button type="button" className="sd-btn sd-btn--ghost sd-btn--sm" onClick={() => reload()}>
                    <Icon name="refresh" size={16} /> Try again
                  </button>
                )}
              >
                {apiErrorMessage(error, 'Please try again.')}
              </SectionState>
            </div>
          ) : null}

          {loading && !users.length ? <div className="sa-panel-state"><SectionState title="Loading users…" /></div> : null}

          {!loading && !error && !users.length ? (
            <div className="sa-panel-state">
              <SectionState
                title={filtersOn ? 'No users match these filters' : tab === 'pending' ? 'No pending invites' : 'No users here yet'}
                action={!filtersOn && tab === 'all' ? (
                  <button type="button" className="sd-btn sd-btn--ghost sd-btn--sm" onClick={() => setCreateOpen(true)}>
                    <Icon name="userPlus" size={16} /> Create the first user
                  </button>
                ) : null}
              >
                {filtersOn
                  ? 'Try a different name, role, institution or status.'
                  : tab === 'pending' ? 'Everyone you invited has set a password.' : 'People you invite appear here once created.'}
              </SectionState>
            </div>
          ) : null}

          {users.length ? (
            <div className="sp-table-wrap">
              <table className="sp-table un-table sa-table-tight sa-users-table sa-stack">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Institution</th>
                    <th>Status</th>
                    <th>Last active</th>
                    <th><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => {
                    const name = displayName(user);
                    return (
                      <tr key={user.id}>
                        <td>
                          <button type="button" className="un-name-btn pm-person" onClick={() => setDrawerUser(user)}>
                            <span className={`pm-av${isDeactivated(user) ? ' sa-av--muted' : ''}`}>{initials(name)}</span>
                            <span>
                              <b>{name}{isSelf(user) ? <span className="sp-pill sa-self-pill sa-you">You</span> : null}</b>
                              <small><BreakText>{user.email}</BreakText></small>
                            </span>
                          </button>
                        </td>
                        <td data-label="Role"><RolePill role={user.role} /></td>
                        <td data-label="Institution">{institutionCell(user)}</td>
                        <td data-label="Status" className="sa-nowrap"><UserStatus user={user} /></td>
                        <td data-label="Last active" className="sa-muted sa-nowrap">{lastActive(user)}</td>
                        <td className="sa-actions-cell">
                          <div className="un-actions">
                            <RowMenu label={`Actions for ${name}`} items={menuItems(user)} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </Panel>

        <Pager
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          shown={users.length}
          onPage={(p) => setUrl({ page: String(p) }, { push: true })}
          noun="users"
        />
      </TabPanel>

      <UserDrawer
        user={drawerUser}
        isSelf={isSelf(drawerUser)}
        requestedEmail={drawerUser ? requestedEmails[drawerUser.id] : null}
        acting={acting}
        resendWait={resendRetry.seconds(inviteKey(drawerUser))}
        onClose={closeDrawer}
        onResend={handleResend}
        onRevoke={askRevoke}
        onToggle={askToggle}
        onChangeRole={openRoleChange}
        onPlacement={(u) => { setDrawerUser(null); setPlacementUser(u); }}
        onEditProfile={(u) => { setDrawerUser(null); setEditUser(u); }}
      />

      {editUser ? (
        <EditProfileModal
          user={editUser}
          isSelf={isSelf(editUser)}
          onClose={() => setEditUser(null)}
          onSaved={({ requestedEmail } = {}) => {
            if (requestedEmail) setRequestedEmails((m) => ({ ...m, [editUser.id]: requestedEmail }));
            setEditUser(null); reload(); reloadCounts();
          }}
        />
      ) : null}

      <QuirriModal
        open={Boolean(revokeUser)}
        onClose={() => !acting && setRevokeUser(null)}
        title="Cancel this invite?"
        crumb={revokeUser ? `${displayName(revokeUser)} · ${revokeUser.email || ''}` : null}
        footer={(
          <>
            <button type="button" className="sd-btn sd-btn--ghost" onClick={() => setRevokeUser(null)} disabled={acting}>Keep invite</button>
            <div className="right">
              <button type="button" className="sd-btn un-btn-danger" onClick={confirmRevoke} disabled={acting}>
                {acting ? 'Cancelling…' : lastAdmin ? 'Cancel invite anyway' : 'Cancel invite'}
              </button>
            </div>
          </>
        )}
      >
        <ConfirmNote danger title="Their activation link stops working.">
          This person never signed in, so nothing else is lost. You can invite the same email again later.
        </ConfirmNote>
        {lastAdmin ? (
          <div role="alert" className="sa-gap-top">
            <ConfirmNote danger icon="alert" title="This is the college’s last administrator.">{LAST_ADMIN_TEXT}</ConfirmNote>
          </div>
        ) : null}
      </QuirriModal>

      {placementUser ? (
        <StudentPlacementModal
          user={placementUser}
          onClose={() => setPlacementUser(null)}
          onSaved={async () => { setPlacementUser(null); await reload(); }}
        />
      ) : null}

      <StatusConfirm
        user={confirmUser}
        busy={Boolean(confirmUser) && acting}
        lastAdmin={lastAdmin}
        onCancel={() => setConfirmUser(null)}
        onConfirm={confirmToggle}
      />

      {createOpen ? (
        <CreateUserModal
          key="create-user"
          open={createOpen}
          colleges={colleges}
          defaultCollegeId={url.institution || ''}
          onClose={() => setCreateOpen(false)}
          onSaved={refresh}
        />
      ) : null}

      <QuirriModal
        open={Boolean(roleModal)}
        onClose={() => setRoleModal(null)}
        title="Change role"
        crumb="Role change is guarded — an admin cannot escalate a user above their own role."
        footer={(
          <>
            <button type="button" className="sd-btn sd-btn--ghost" onClick={() => setRoleModal(null)}>Cancel</button>
            <div className="right">
              <button type="button" className="sd-btn sd-btn--amber" onClick={handleRoleSave} disabled={acting}>
                <Icon name="tick" size={16} />
                {acting ? 'Saving…' : roleConflict ? (roleConfirmed.replaceHod ? 'Replace and save' : 'Change anyway') : 'Save role'}
              </button>
            </div>
          </>
        )}
      >
        {roleModal ? (
          <div className="un-form sa-form">
            <div className="pm-person sa-role-who">
              <span className="pm-av">{initials(displayName(roleModal))}</span>
              <div>
                <b>{displayName(roleModal)}</b>
                <small>{[roleLabel(roleModal.role), institutionOf(roleModal)].filter(Boolean).join(' · ')}</small>
              </div>
            </div>
            <QuirriSelect
              id="change-role"
              label="New role"
              value={newRole}
              onChange={(e) => { setNewRole(e.target.value); setRoleConflict(''); setRoleConfirmed({ replaceHod: false, confirmLastAdmin: false }); }}
              options={CREATE_ROLES.map((opt) => ({ value: opt.value, label: opt.label }))}
            />
            {roleConflict ? (
              <div role="alert">
                <ConfirmNote danger icon="alert" title={roleConfirmed.replaceHod ? 'This department already has a head.' : 'This is the college’s last administrator.'}>{roleConflict}</ConfirmNote>
              </div>
            ) : null}
          </div>
        ) : null}
      </QuirriModal>
    </ModulePage>
  );
}

export default function UsersPage() {
  return (
    <Suspense fallback={<SectionState title="Loading users…" />}>
      <UsersView />
    </Suspense>
  );
}
