'use client';

import { useEffect, useMemo } from 'react';
import { Controller, useWatch } from 'react-hook-form';
import { QuirriRHFField, QuirriSelect } from '@/components/superadmin/quirri-ui';
import { academicsApi } from '@/lib/api/superadmin/academics';
import { fetchData } from '@/lib/api/superadmin/modules';
import { asList } from '@/lib/api/superadmin/http';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { fetchAllPages } from '@/lib/api/fetchAllPages';

/**
 * D-06: optional programme picker caps assigned years/semesters by duration.
 * Sends `course_duration_years` (hidden via setValue); the server checks the department’s real programmes.
 */
export default function TeachingLoadFields({
  control,
  setValue,
  departmentId,
  idPrefix = 'teach',
}) {
  const programmeId = useWatch({ control, name: 'programme_id' }) || '';

  const { data: progData, loading: progLoading } = useAsyncResource(
    () => (departmentId
      ? fetchAllPages((p) => fetchData(() => academicsApi.listPrograms({
        department_id: departmentId,
        ...p,
      })))
      : Promise.resolve(null)),
    [departmentId],
    { lookup: 'programmes' },
  );
  const programmes = useMemo(
    () => asList(progData, []).filter((p) => p.is_active !== false),
    [progData],
  );

  useEffect(() => {
    setValue('programme_id', '');
    setValue('course_duration_years', '');
  }, [departmentId, setValue]);

  // What the load is checked against: the picked programme, else every programme of the department.
  const limits = useMemo(() => {
    const picked = programmes.find((p) => String(p.id) === String(programmeId));
    return (picked ? [picked] : programmes)
      .filter((p) => p.duration_years)
      .map((p) => ({ years: Number(p.duration_years), perYear: Number(p.semesters_per_year) || 2 }));
  }, [programmeId, programmes]);

  useEffect(() => {
    const prog = programmes.find((p) => String(p.id) === String(programmeId));
    setValue('course_duration_years', prog?.duration_years ? String(prog.duration_years) : '');
    setValue('load_programmes', limits);
  }, [programmeId, programmes, limits, setValue]);

  const maxYear = limits.length ? Math.max(...limits.map((p) => p.years)) : 8;
  const maxSem = limits.length ? Math.max(...limits.map((p) => p.years * p.perYear)) : 16;

  return (
    <>
      <Controller
        control={control}
        name="programme_id"
        render={({ field, fieldState }) => (
          <QuirriSelect
            id={`${idPrefix}-programme`}
            label="Programme (for load limits)"
            value={field.value || ''}
            onChange={field.onChange}
            onBlur={field.onBlur}
            name={field.name}
            error={fieldState.error?.message}
            placeholder={departmentId ? 'Optional — caps years and semesters' : 'Pick a department first'}
            disabled={!departmentId || progLoading}
            options={[
              { value: '', label: 'No programme selected' },
              ...programmes.map((p) => ({
                value: p.id,
                label: `${p.name}${p.duration_years ? ` (${p.duration_years} yr)` : ''}`,
              })),
            ]}
            hint="Optional. Without a pick, the department’s longest programme sets the limit."
          />
        )}
      />
      <div className="grid2">
        <QuirriRHFField
          control={control}
          name="assigned_years"
          fieldType="search"
          label="Assigned years"
          placeholder={`e.g. 1, 2${maxYear < 8 ? ` (max ${maxYear})` : ''}`}
          hint={`Optional — comma-separated year numbers (1–${maxYear}).`}
        />
        <QuirriRHFField
          control={control}
          name="assigned_semesters"
          fieldType="search"
          label="Assigned semesters"
          placeholder={`e.g. 1, 2${maxSem < 16 ? ` (max ${maxSem})` : ''}`}
          hint={`Optional — comma-separated semester numbers (1–${maxSem}).`}
        />
      </div>
    </>
  );
}
