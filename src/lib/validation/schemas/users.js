import { z } from 'zod';
import {
  academicLabelField,
  emailField,
  personNameField,
  phoneField,
  positiveIntField,
} from '../fields';

/** Matches backend `MAX_COURSE_DURATION_YEARS` / teaching-scope bounds. */
export const MAX_COURSE_DURATION_YEARS = 8;
export const MAX_ASSIGNED_YEAR = MAX_COURSE_DURATION_YEARS;
export const MAX_ASSIGNED_SEMESTER = MAX_COURSE_DURATION_YEARS * 2;
export const MAX_ASSIGNED_ENTRIES = 16;

const PLATFORM_ROLES = ['superadmin', 'college_admin', 'hod', 'faculty', 'student'];

/**
 * Optional comma-separated or array of ints (teaching scope).
 * Empty → null. Caps length and per-item max to mirror BE validators.
 */
function optionalIntListField(label, { maxItem, maxEntries = MAX_ASSIGNED_ENTRIES } = {}) {
  return z
    .union([z.string(), z.array(z.union([z.string(), z.number()])), z.null(), z.undefined()])
    .transform((v) => {
      if (v == null || v === '') return null;
      const parts = Array.isArray(v)
        ? v.map((x) => String(x).trim()).filter(Boolean)
        : String(v)
            .split(/[,;\s]+/)
            .map((s) => s.trim())
            .filter(Boolean);
      if (!parts.length) return null;
      // "1-4" or "2a" must be refused, not read as 14 or 2.
      return parts.map((p) => (/^\d+$/.test(p) ? Number(p) : NaN));
    })
    .superRefine((list, ctx) => {
      if (list == null) return;
      if (list.length > maxEntries) {
        ctx.addIssue({
          code: 'custom',
          message: `Enter at most ${maxEntries} ${label.toLowerCase()} values`,
        });
        return;
      }
      for (const n of list) {
        if (!Number.isInteger(n) || n < 1 || n > maxItem) {
          ctx.addIssue({
            code: 'custom',
            message: `Each ${label.toLowerCase()} must be a whole number from 1 to ${maxItem}`,
          });
          return;
        }
      }
      if (new Set(list).size !== list.length) {
        ctx.addIssue({
          code: 'custom',
          message: `${label} cannot contain duplicate values`,
        });
      }
    });
}

function yearWithinDurationRefine(data, ctx) {
  if (
    data.year_of_study != null
    && data.course_duration_years != null
    && data.year_of_study > data.course_duration_years
  ) {
    ctx.addIssue({
      code: 'custom',
      message: 'Current year cannot exceed programme duration',
      path: ['year_of_study'],
    });
  }
}

const academicOptionalFields = {
  department: academicLabelField('Department', { required: false }),
  // Picked from the institution's live departments (POST /users takes department_id).
  department_id: z.string().optional().default(''),
  // Students: academic structure placement (optional).
  program_id: z.string().optional().default(''),
  semester_id: z.string().optional().default(''),
  course_duration_years: positiveIntField('Program duration (years)', {
    required: false,
    max: MAX_COURSE_DURATION_YEARS,
  }),
  year_of_study: positiveIntField('Current year of study', {
    required: false,
    max: MAX_COURSE_DURATION_YEARS,
  }),
  // UI-only programme picker for D-06 load caps (duration is sent as course_duration_years).
  programme_id: z.string().optional().default(''),
  assigned_years: optionalIntListField('Assigned years', { maxItem: MAX_ASSIGNED_YEAR }),
  assigned_semesters: optionalIntListField('Assigned semesters', {
    maxItem: MAX_ASSIGNED_SEMESTER,
  }),
  load_programmes: z.array(z.object({ years: z.number(), perYear: z.number() })).optional().default([]),
  replace_hod: z.boolean().optional().default(false),
};

/** Programmes the load is checked against: [{ years, perYear }]. Filled in by TeachingLoadFields. */
const loadProgrammesField = z
  .array(z.object({ years: z.number(), perYear: z.number() }))
  .optional()
  .default([]);

function teachingLoadRefine(data, ctx) {
  // D-06: years/semesters capped by programme duration; year 1 + semester 5 is refused.
  const years = data.assigned_years;
  const semesters = data.assigned_semesters;
  if (!years && !semesters) return;
  const programmes = data.load_programmes?.length
    ? data.load_programmes
    : [{ years: data.course_duration_years || MAX_ASSIGNED_YEAR, perYear: 2 }];
  const maxYear = Math.max(...programmes.map((p) => p.years));
  const maxSem = Math.max(...programmes.map((p) => p.years * p.perYear));
  if (Array.isArray(years)) {
    for (const y of years) {
      if (y > maxYear) {
        ctx.addIssue({
          code: 'custom',
          message: `Each assigned year must be from 1 to ${maxYear} for this department or programme`,
          path: ['assigned_years'],
        });
        break;
      }
    }
  }
  if (Array.isArray(semesters)) {
    for (const s of semesters) {
      if (s > maxSem) {
        ctx.addIssue({
          code: 'custom',
          message: `Each assigned semester must be from 1 to ${maxSem} for this department or programme`,
          path: ['assigned_semesters'],
        });
        break;
      }
    }
  }
  if (Array.isArray(years) && years.length && Array.isArray(semesters) && semesters.length) {
    // Same rule as backend services/teaching_load.py: every semester lies in an assigned year.
    const stray = semesters.find((s) => s <= maxSem && !programmes.some(
      (p) => s <= p.years * p.perYear && years.includes(Math.ceil(s / p.perYear)),
    ));
    if (stray) {
      ctx.addIssue({
        code: 'custom',
        message: `Semester ${stray} is not part of the assigned years. Choose semesters of the years you entered.`,
        path: ['assigned_semesters'],
      });
    }
  }
}

export const platformUserCreateSchema = z
  .object({
    first_name: personNameField('First name'),
    last_name: personNameField('Last name'),
    email: emailField('Email'),
    phone_number: phoneField('Phone number', { required: false }),
    role: z.enum(PLATFORM_ROLES, {
      error: 'Select a role',
    }),
    college_id: z.string().optional().default(''),
    ...academicOptionalFields,
  })
  .superRefine((data, ctx) => {
    if (data.role !== 'superadmin' && !String(data.college_id || '').trim()) {
      ctx.addIssue({
        code: 'custom',
        message: 'Select an institution',
        path: ['college_id'],
      });
    }
    // D-07: HOD must head a department.
    if (data.role === 'hod' && !String(data.department_id || '').trim()) {
      ctx.addIssue({
        code: 'custom',
        message: 'Choose the department this HOD will head',
        path: ['department_id'],
      });
    }
    yearWithinDurationRefine(data, ctx);
    if (data.role === 'hod' || data.role === 'faculty') {
      teachingLoadRefine(data, ctx);
    }
  });

const optionalDepartmentId = z
  .string()
  .optional()
  .default('')
  .transform((v) => (String(v || '').trim() ? String(v).trim() : ''));

/**
 * Platform Users — edit name, email, phone, department, teaching load (D-26).
 * A college admin invited with a single name has no last name; `last_name_optional` lets it stay so.
 */
export const platformUserProfileSchema = z
  .object({
    first_name: personNameField('First name'),
    last_name: personNameField('Last name', { required: false }),
    last_name_optional: z.boolean().optional().default(false),
    email: emailField('Email'),
    phone_number: phoneField('Phone number', { required: false }),
    department_id: optionalDepartmentId,
    programme_id: z.string().optional().default(''),
    course_duration_years: positiveIntField('Program duration (years)', {
      required: false,
      max: MAX_COURSE_DURATION_YEARS,
    }),
    assigned_years: optionalIntListField('Assigned years', { maxItem: MAX_ASSIGNED_YEAR }),
    assigned_semesters: optionalIntListField('Assigned semesters', {
      maxItem: MAX_ASSIGNED_SEMESTER,
    }),
    load_programmes: loadProgrammesField,
    replace_hod: z.boolean().optional().default(false),
    role: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.last_name && !data.last_name_optional) {
      ctx.addIssue({ code: 'custom', message: 'Last name is required', path: ['last_name'] });
    }
    if (data.role === 'student' && !data.department_id) {
      ctx.addIssue({ code: 'custom', message: 'Choose a department', path: ['department_id'] });
    }
    if (data.role === 'hod' && !String(data.department_id || '').trim()) {
      ctx.addIssue({
        code: 'custom',
        message: 'Choose the department this HOD will head',
        path: ['department_id'],
      });
    }
    if (data.role === 'hod' || data.role === 'faculty') {
      teachingLoadRefine(data, ctx);
    }
  });

/** College Admin moves or first-assigns a student to a department. */
export const studentDepartmentChangeSchema = z.object({
  department_id: z.string().trim().min(1, 'Select a department'),
});

/** College Admin creates a student in their own tenant (no college picker). */
export const tenantStudentCreateSchema = z
  .object({
    first_name: personNameField('First name'),
    last_name: personNameField('Last name'),
    email: emailField('Email'),
    phone_number: phoneField('Phone number', { required: false }),
    department_id: optionalDepartmentId,
    course_duration_years: positiveIntField('Program duration (years)', {
      required: false,
      max: MAX_COURSE_DURATION_YEARS,
    }),
    year_of_study: positiveIntField('Current year of study', {
      required: false,
      max: MAX_COURSE_DURATION_YEARS,
    }),
    // Academic structure placement (optional); a programme needs its semester.
    program_id: z.string().optional().default(''),
    semester_id: z.string().optional().default(''),
  })
  .superRefine(yearWithinDurationRefine)
  .superRefine((v, ctx) => {
    if (v.program_id && !v.semester_id) {
      ctx.addIssue({ code: 'custom', path: ['semester_id'], message: 'Select the current semester' });
    }
  });

/** College Admin creates faculty or HOD (optional teaching scope). */
export const tenantFacultyCreateSchema = z
  .object({
    first_name: personNameField('First name'),
    last_name: personNameField('Last name'),
    email: emailField('Email'),
    phone_number: phoneField('Phone number', { required: false }),
    role: z.enum(['faculty', 'hod'], { error: 'Select a role' }),
    department_id: optionalDepartmentId,
    programme_id: z.string().optional().default(''),
    course_duration_years: positiveIntField('Program duration (years)', {
      required: false,
      max: MAX_COURSE_DURATION_YEARS,
    }),
    assigned_years: optionalIntListField('Assigned years', { maxItem: MAX_ASSIGNED_YEAR }),
    assigned_semesters: optionalIntListField('Assigned semesters', {
      maxItem: MAX_ASSIGNED_SEMESTER,
    }),
    load_programmes: loadProgrammesField,
    replace_hod: z.boolean().optional().default(false),
  })
  .superRefine((data, ctx) => {
    // D-07: HOD must head a department.
    if (data.role === 'hod' && !String(data.department_id || '').trim()) {
      ctx.addIssue({
        code: 'custom',
        message: 'Choose the department this HOD will head',
        path: ['department_id'],
      });
    }
    teachingLoadRefine(data, ctx);
  });

/** @deprecated Prefer tenantStudentCreateSchema / tenantFacultyCreateSchema */
export const tenantMemberCreateSchema = tenantStudentCreateSchema;
