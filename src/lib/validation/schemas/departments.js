import { z } from 'zod';
import { displayCodeField, entityNameField } from '../fields';

const optionalUuid = z
  .string()
  .optional()
  .default('')
  .transform((v) => (String(v || '').trim() ? String(v).trim() : ''));

/** POST /api/v1/departments */
export const departmentCreateSchema = z.object({
  college_id: z.string().min(1, 'Select a college'),
  name: entityNameField('Department name', 'department'),
  code: displayCodeField,
  hod_user_id: optionalUuid,
});

/** PATCH /api/v1/departments/{id} — college_id immutable */
export const departmentUpdateSchema = z.object({
  name: entityNameField('Department name', 'department'),
  code: displayCodeField,
  hod_user_id: optionalUuid,
});

/** CA create — college forced by session, no college picker */
export const tenantDepartmentCreateSchema = z.object({
  name: entityNameField('Department name', 'department'),
  code: displayCodeField,
  hod_user_id: optionalUuid,
});
