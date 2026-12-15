/**
 * Field Rules & Validation — public API
 * Prefer importing from here in pages and components.
 */

export {
  FIELD_RULES,
  getFieldRule,
  applyFieldFilter,
  rejectedCharacters,
  personNameField,
  institutionNameField,
  entityNameField,
  placeNameField,
  pincodeField,
  verificationCodeField,
  codeField,
  emailField,
  phoneField,
  toIndianMobile,
  PHONE_RULE_MESSAGE,
  passwordField,
  PASSWORD_RULE_MESSAGE,
  isStrongPassword,
  isCommonPassword,
  COMMON_PASSWORD_MESSAGE,
  addressField,
  searchField,
  urlField,
  academicLabelField,
  voiceQuestionField,
  mcqQuestionField,
  mcqOptionField,
  mcqExplanationField,
  resetReasonField,
  conversationTitleField,
  positiveIntField,
} from './fields';

export {
  trimValue,
  collapseSpaces,
  normalizeEmail,
  normalizePhone,
  formatIndianPhone,
  toProperCase,
  normalizeCode,
  normalizeSearch,
} from './normalize';

export {
  loginSchema,
  signupSchema,
  profileSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from './schemas/auth';

export {
  universityCreateSchema,
  universityUpdateSchema,
} from './schemas/universities';

export {
  platformUserCreateSchema,
  platformUserProfileSchema,
  tenantMemberCreateSchema,
  tenantStudentCreateSchema,
  tenantFacultyCreateSchema,
  studentDepartmentChangeSchema,
  MAX_COURSE_DURATION_YEARS,
  MAX_ASSIGNED_YEAR,
  MAX_ASSIGNED_SEMESTER,
} from './schemas/users';

export {
  collegeAdminSchema,
  collegeCreateSchema,
  collegeUpdateSchema,
} from './schemas/colleges';

export {
  departmentCreateSchema,
  departmentUpdateSchema,
  tenantDepartmentCreateSchema,
} from './schemas/departments';

export {
  MAX_PROGRAMME_SEMESTERS,
  programmeCreateSchema,
  programmeUpdateSchema,
  semesterSchema,
  subjectSchema,
  subjectUpdateSchema,
  chapterSchema,
} from './schemas/academics';

export {
  settingsProfileSchema,
  settingsPasswordSchema,
  settingsConfirmEmailSchema,
} from './schemas/settings';

export {
  mcqSubmitSchema,
  mcqQuestionEditSchema,
  mcqQuestionCreateSchema,
  mcqResetReasonSchema,
} from './schemas/mcq';

export {
  voiceChatSchema,
  conversationRenameSchema,
} from './schemas/voiceQna';
