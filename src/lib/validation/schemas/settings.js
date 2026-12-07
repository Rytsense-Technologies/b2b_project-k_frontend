import { z } from 'zod';
import { emailField, FIELD_RULES, passwordField, personNameField, phoneField, verificationCodeField } from '../fields';

export const settingsProfileSchema = z.object({
  first_name: personNameField('First name'),
  last_name: personNameField('Last name', { required: false }),
  email: emailField('Email'),
  phone: phoneField('Phone number', { required: false }),
  role: z.string().optional(),
});

export const settingsPasswordSchema = z
  .object({
    current_password: z
      .string({ error: 'Enter your current password' })
      .min(1, 'Enter your current password')
      .max(FIELD_RULES.password.max, `Password must be ${FIELD_RULES.password.max} characters or fewer`),
    new_password: passwordField('New password'),
    confirm_password: z
      .string({ error: 'Confirm your new password' })
      .min(1, 'Confirm your new password'),
  })
  .refine((data) => data.new_password === data.confirm_password, {
    message: 'New passwords do not match',
    path: ['confirm_password'],
  });

/** D-26: the owner confirms the address an administrator asked for (POST /auth/me/email/confirm). */
export const settingsConfirmEmailSchema = z.object({
  email: emailField('New email'),
  code: verificationCodeField('Code'),
  current_password: z
    .string({ error: 'Enter your current password' })
    .min(1, 'Enter your current password')
    .max(FIELD_RULES.password.max, `Password must be ${FIELD_RULES.password.max} characters or fewer`),
});
