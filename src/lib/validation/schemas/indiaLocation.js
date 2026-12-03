import { z } from 'zod';
import {
  INDIA_COUNTRY,
  getDistrictsForState,
  INDIA_STATES,
  pincodeMatchesState,
} from '@/lib/india';
import {
  pincodeField,
  placeNameField,
} from '../fields';

const STATE_NAMES = INDIA_STATES.map((s) => s.name);

/**
 * Shared India location shape for institution forms.
 * Country is always IN — never collect another country.
 * City/pincode optional here (colleges); universities use `indiaLocationFieldsRequired`.
 */
export const indiaLocationFields = {
  country: z.literal(INDIA_COUNTRY.code).default(INDIA_COUNTRY.code),
  state: z
    .string({ error: 'Select a state' })
    .transform((v) => String(v ?? '').trim())
    .refine((v) => STATE_NAMES.includes(v), 'Select a state from the list'),
  district: z
    .string()
    .transform((v) => String(v ?? '').trim())
    .optional()
    .default(''),
  city: placeNameField('City', { required: false }),
  pincode: pincodeField('Pincode', { required: false }),
};

/**
 * D-03: full India location required (university create/edit).
 * State, district, city and pincode — same IndiaLocationFields UI as colleges.
 */
export const indiaLocationFieldsRequired = {
  country: z.literal(INDIA_COUNTRY.code).default(INDIA_COUNTRY.code),
  state: z
    .string({ error: 'Select a state' })
    .transform((v) => String(v ?? '').trim())
    .refine((v) => STATE_NAMES.includes(v), 'Select a state from the list'),
  district: z
    .string({ error: 'Select a district' })
    .transform((v) => String(v ?? '').trim())
    .refine((v) => Boolean(v), 'Select a district for the chosen state'),
  city: placeNameField('City', { required: true }),
  pincode: pincodeField('Pincode', { required: true }),
};

/** Optional state (legacy free-text). Prefer list. */
export const indiaLocationFieldsOptionalState = {
  country: z.literal(INDIA_COUNTRY.code).default(INDIA_COUNTRY.code),
  state: z
    .string()
    .transform((v) => String(v ?? '').trim())
    .pipe(
      z.union([
        z.literal(''),
        z.string().refine((v) => STATE_NAMES.includes(v), 'Select a state from the list'),
      ]),
    ),
  district: z
    .string()
    .transform((v) => String(v ?? '').trim())
    .optional()
    .default(''),
  city: placeNameField('City', { required: false }),
  pincode: pincodeField('Pincode', { required: false }),
};

/**
 * Cross-field: district required when state is selected; must belong to that state.
 */
export function refineIndiaDistrict(data, ctx) {
  const hasState = Boolean(data?.state);
  const hasDistrict = Boolean(data?.district);

  if (hasState && !hasDistrict) {
    ctx.addIssue({
      code: 'custom',
      message: 'Select a district for the chosen state',
      path: ['district'],
    });
    return;
  }

  if (!hasDistrict) return;

  if (!hasState) {
    ctx.addIssue({
      code: 'custom',
      message: 'Select a state before choosing a district',
      path: ['district'],
    });
    return;
  }

  const allowed = getDistrictsForState(data.state);
  if (!allowed.includes(data.district)) {
    ctx.addIssue({
      code: 'custom',
      message: 'Select a district in the chosen state',
      path: ['district'],
    });
  }
}

/**
 * D-04: pincode must belong to the selected state's PIN blocks (aligned with BE).
 */
export function refineIndiaPincode(data, ctx) {
  if (!data?.state || !data?.pincode) return;
  const digits = String(data.pincode).replace(/\D/g, '');
  if (digits.length !== 6) return;
  if (!pincodeMatchesState(data.state, digits)) {
    ctx.addIssue({
      code: 'custom',
      message: `Pincode does not belong to ${data.state}. Check the pincode or the state.`,
      path: ['pincode'],
    });
  }
}
