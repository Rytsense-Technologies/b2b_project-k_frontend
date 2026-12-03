import { z } from 'zod';
import {
  addressField,
  displayCodeField,
  institutionNameField,
} from '../fields';
import {
  indiaLocationFieldsRequired,
  refineIndiaDistrict,
  refineIndiaPincode,
} from './indiaLocation';

/**
 * D-03: full India location required (state, district, city, pincode).
 * D-04: refineIndiaPincode rejects pincode / state prefix mismatches.
 */
export const universityCreateSchema = z
  .object({
    name: institutionNameField('University name', 'university'),
    code: displayCodeField,
    ...indiaLocationFieldsRequired,
    address: addressField('Address', { required: false }),
  })
  .superRefine(refineIndiaDistrict)
  .superRefine(refineIndiaPincode);

/** Code is immutable after create — kept optional for display-only form state. */
export const universityUpdateSchema = z
  .object({
    name: institutionNameField('University name', 'university'),
    code: z.string().optional(),
    ...indiaLocationFieldsRequired,
    address: addressField('Address', { required: false }),
  })
  .superRefine(refineIndiaDistrict)
  .superRefine(refineIndiaPincode);
