'use client';

import { applyApiFieldErrors } from '@/lib/api/errors';
import { useEffect, useRef, useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { editResolver } from '@/lib/validation/editResolver';
import toast from 'react-hot-toast';
import { QuirriRHFField, QuirriCombobox, AssignedCodeField } from '@/components/superadmin/quirri-ui';
import { Icon, FormDrawer, FormSection } from '@/components/shared/module-ui';
import { departmentsApi } from '@/lib/api/superadmin/modules';
import { unwrap, apiErrorMessage } from '@/lib/api/superadmin/http';
import { tenantDepartmentCreateSchema, departmentUpdateSchema } from '@/lib/validation';
import { loadHodOptions, loadCreateHodOptions } from './departmentModel';

const EMPTY = { name: '', code: '', hod_user_id: '' };

/**
 * Create / edit a department in a side drawer (3 fields → drawer, not a page).
 * focus: 'hod' opens straight on the HOD picker (used by "Assign HOD").
 * onSaved(department) receives the saved record (create returns the new id).
 */
export default function DepartmentFormDrawer({ open, department = null, tenantId, focus = null, onClose, onSaved }) {
  const editing = Boolean(department?.id);
  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty },
  } = useForm({
    // D-49: a saved name older than the name rules does not block editing the rest.
    resolver: editing
      ? editResolver(departmentUpdateSchema, () => ({ name: department?.name ?? '' }))
      : zodResolver(tenantDepartmentCreateSchema),
    defaultValues: EMPTY,
    mode: 'onBlur',
  });
  const [saving, setSaving] = useState(false);
  // Double-click guard: `saving` only disables the button after a re-render, and the async zod
  // check lets a second submit through first, which created the department twice.
  const submitting = useRef(false);
  const [hodOptions, setHodOptions] = useState([]);
  const [hodState, setHodState] = useState('idle');
  // Bumped after a 409 "Reload and try again" so the HOD list is read again.
  const [hodReload, setHodReload] = useState(0);

  useEffect(() => {
    if (!open) return undefined;
    if (editing) {
      reset({
        name: department.name ?? '',
        code: department.code ?? '',
        hod_user_id: department.hod_user_id ? String(department.hod_user_id) : '',
      });
      return undefined;
    }
    reset(EMPTY);
    return undefined;
  }, [open, editing, department, reset]);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setHodState('loading');
    // Create (2.5): any active HOD of the college; the server moves them into the new department.
    (editing ? loadHodOptions(tenantId, department) : loadCreateHodOptions(tenantId))
      .then((opts) => { if (!cancelled) { setHodOptions(opts); setHodState('ready'); } })
      .catch(() => { if (!cancelled) { setHodOptions([]); setHodState('error'); } });
    return () => { cancelled = true; };
  }, [open, tenantId, editing, department, hodReload]);

  useEffect(() => {
    if (!open || focus !== 'hod') return undefined;
    const t = setTimeout(() => document.getElementById('dept-hod')?.focus(), 80);
    return () => clearTimeout(t);
  }, [open, focus, hodState]);

  const onSave = handleSubmit(async (values) => {
    if (submitting.current) return;
    if (!tenantId) {
      toast.error('Your college is missing from this session. Sign in again.');
      return;
    }
    submitting.current = true;
    setSaving(true);
    try {
      const hod = values.hod_user_id || null;
      let saved;
      if (editing) {
        saved = unwrap(await departmentsApi.update(department.id, {
          name: values.name,
          hod_user_id: hod,
        }));
        toast.success('Department updated');
      } else {
        saved = unwrap(await departmentsApi.create({
          college_id: tenantId,
          name: values.name,
          hod_user_id: hod || undefined,
        }));
        toast.success('Department created');
      }
      onSaved?.({
        ...(editing ? department : {}),
        ...values,
        ...(saved && typeof saved === 'object' ? saved : {}),
      });
    } catch (err) {
      if (!applyApiFieldErrors(err, setError, { values })) {
        const message = apiErrorMessage(err, editing ? 'Could not save the department' : 'Could not create the department');
        // 2.5: the HOD refusals (422) and the rare 409 race belong under the HOD field.
        if (values.hod_user_id && /HOD|head of/i.test(message) && [409, 422].includes(err?.response?.status)) {
          setError('hod_user_id', { type: 'server', message }, { shouldFocus: true });
          if (err.response.status === 409) setHodReload((n) => n + 1);
        } else {
          toast.error(message);
        }
      }
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  });

  const hasErrors = Object.keys(errors).length > 0;

  return (
    <FormDrawer
      open={open}
      onClose={onClose}
      busy={saving}
      title={editing ? `Edit ${department?.name || 'department'}` : 'New department'}
      description={editing
        ? 'Change the name or head of department. The unique ID cannot be changed. Status changes live on the department page.'
        : 'Add a department to your college. A unique ID is assigned automatically. You can choose its HOD now or later.'}
      footer={(
        <>
          <button type="button" className="sd-btn sd-btn--ghost" onClick={onClose} disabled={saving}>Cancel</button>
          <button
            type="submit"
            form="department-form"
            className="sd-btn sd-btn--amber"
            disabled={saving || (editing && !isDirty)}
          >
            <Icon name="tick" size={16} />
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Create department'}
          </button>
        </>
      )}
    >
      <form id="department-form" onSubmit={onSave} noValidate className="un-form">
        <FormSection n={1} title="Department" sub="The name staff and students see. The unique ID is assigned automatically.">
          <QuirriRHFField
            control={control}
            name="name"
            fieldType="departmentName"
            label="Department name"
            placeholder="e.g. Computer Science"
          />
          <AssignedCodeField
            control={control}
            label="Department ID"
            editing={editing}
          />
        </FormSection>
        <FormSection
          n={2}
          title="Head of department"
          sub={editing
            ? "Optional. The HOD reviews this department's chapters before students see them."
            : 'Optional. The HOD you choose is moved into this department and made its head.'}
        >
          <Controller
            control={control}
            name="hod_user_id"
            render={({ field, fieldState }) => (
              <QuirriCombobox
                id="dept-hod"
                label="HOD"
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                name={field.name}
                error={fieldState.error?.message}
                disabled={hodState === 'loading'}
                placeholder={hodState === 'loading' ? 'Loading staff…' : 'Optional — type to search'}
                options={hodOptions}
                emptyMessage={editing
                  ? `No HOD is placed in ${department?.name || 'this department'} yet`
                  : 'No active HOD accounts in your college yet'}
                hint={hodState === 'error'
                  ? 'Could not load staff. You can assign an HOD later.'
                  : !editing
                    ? (hodState === 'ready' && hodOptions.length === 0
                      ? 'Add an HOD in Staff & HOD first, or assign one later.'
                      : 'Only active HOD accounts are listed. Someone who already heads a department must be replaced there first.')
                    : hodState === 'ready' && hodOptions.length === 0
                      ? `Nobody is placed in ${department?.name || 'this department'} yet. Add staff in Staff & HOD and choose this department, then pick the HOD here.`
                      : `Only active staff placed in ${department?.name || 'this department'} are listed.`}
                full
              />
            )}
          />
        </FormSection>
        {hasErrors ? (
          <p className="pm-form-error" role="alert">Check the highlighted fields and try again.</p>
        ) : null}
      </form>
    </FormDrawer>
  );
}
