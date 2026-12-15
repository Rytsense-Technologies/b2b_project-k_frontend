import { z } from 'zod';
import {
  displayCodeField,
  emailField,
  institutionNameField,
  personNameField,
  phoneField,
  positiveIntField,
} from '../fields';
import { indiaLocationFields, refineIndiaDistrict, refineIndiaPincode } from './indiaLocation';

/** One college admin invite (create college + D-26 add-admin-later). */
export const collegeAdminSchema = z.object({
  name: personNameField('Admin name'),
  email: emailField('Admin email'),
  mobile: phoneField('Mobile', { required: false }),
});

/** Matches POST /api/v1/colleges — student_seat_cap + India location (no plan/licence). */
export const collegeCreateSchema = z
  .object({
    university_id: z.string().min(1, 'Select a university'),
    name: institutionNameField('College name', 'college'),
    code: displayCodeField,
    ...indiaLocationFields,
    student_seat_cap: positiveIntField('Seat cap', { required: true, max: 500000 }),
    admins: z.array(collegeAdminSchema).min(1, 'Add at least one administrator'),
  })
  .superRefine(refineIndiaDistrict)
  .superRefine(refineIndiaPincode)
  .superRefine((data, ctx) => {
    const seen = new Map();
    (data.admins || []).forEach((admin, index) => {
      const key = String(admin?.email || '').trim().toLowerCase();
      if (!key) return;
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['admins', index, 'email'],
          message: 'Two administrators share this email. Use a different email for each.',
        });
        return;
      }
      seen.set(key, index);
    });
  });

/** PATCH — code and university_id are immutable. */
export const collegeUpdateSchema = z
  .object({
    name: institutionNameField('College name', 'college'),
    ...indiaLocationFields,
    // PATCH answers 422 for student_seat_cap: null; same sentence here so the form never sends it.
    student_seat_cap: positiveIntField('Seat cap', {
      required: true,
      max: 500000,
      requiredMessage: 'The seat cap cannot be removed. Enter the number of seats.',
    }),
  })
  .superRefine(refineIndiaDistrict)
  .superRefine(refineIndiaPincode);
