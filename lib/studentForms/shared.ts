// Student forms (Course Extension Request, Withdrawal Request).
// Client-safe: wording, options and small helpers shared by the portal form,
// the API routes and the WDA Hub review screen. The wording comes from the
// office's Word forms; change it here and every new submission uses it
// (each submission keeps a copy of the exact text the learner agreed to).

export type StudentFormType = 'extension' | 'withdrawal'

export type StudentFormStatus =
  | 'submitted'          // waiting for staff review
  | 'payment-requested'  // extension approved, waiting on the 15% fee
  | 'approved'           // extension applied
  | 'denied'             // extension denied
  | 'in-progress'        // withdrawal being processed
  | 'completed'          // withdrawal fully processed
  | 'cancelled'

export const FORM_TITLES: Record<StudentFormType, string> = {
  extension: 'Course Extension Request',
  withdrawal: 'Course Withdrawal Request',
}

export const STATUS_LABELS: Record<StudentFormStatus, string> = {
  submitted: 'Submitted, under review',
  'payment-requested': 'Approved, fee payment needed',
  approved: 'Approved',
  denied: 'Not approved',
  'in-progress': 'Being processed',
  completed: 'Processed',
  cancelled: 'Cancelled',
}

export const OPEN_STATUSES: StudentFormStatus[] = ['submitted', 'payment-requested', 'in-progress']

// ── Extension rules ──────────────────────────────────────────────────────────

export const MAX_EXTENSIONS = 2
export const EXTENSION_FEE_PCT = 15
// "Three months or less" — any access period up to 92 days counts as three months
export const SHORT_COURSE_MAX_DAYS = 92

export function extensionDaysFor(accessDurationDays: number | null | undefined): 30 | 60 {
  return (accessDurationDays ?? 0) > SHORT_COURSE_MAX_DAYS ? 60 : 30
}

export function extensionFee(coursePrice: number | null | undefined): number {
  return Math.round((coursePrice ?? 0) * EXTENSION_FEE_PCT) / 100
}

// New end date for an extension: counted from the current expiry, or from
// today when access has already run out.
export function extensionEndDate(currentExpiresAt: string | null | undefined, days: number, now = new Date()): Date {
  const current = currentExpiresAt ? new Date(currentExpiresAt) : null
  const base = current && current > now ? current : now
  return new Date(base.getTime() + days * 86_400_000)
}

export const EXTENSION_ACKS = [
  'Extension requests are subject to approval and are not automatically granted.',
  'A maximum of two (2) course extensions may be granted per course.',
  'Extension fees may apply unless a documented medical emergency qualifies for a fee waiver.',
  'Practical, clinical, laboratory, or competency-based assessments may require re-evaluation or reassessment if course completion is significantly delayed.',
  'Failure to complete course requirements by the revised deadline will result in an Incomplete status and would require re-enrolment.',
]

export const EXTENSION_PRIVACY = [
  'The personal information collected on this form is used for the purpose of reviewing, processing, and administering course extension requests. Information will be collected, used, stored, and disclosed only as necessary to assess eligibility for an extension, communicate decisions, maintain academic records, and comply with applicable legal and academy requirements.',
  'Supporting documentation submitted with this request, including medical or other sensitive information, will be treated confidentially and accessed only by authorized personnel with a legitimate need to review the information.',
  "This information is collected and managed in accordance with applicable privacy legislation and the academy's privacy policies.",
]

export const EXTENSION_CONSENTS = [
  'I confirm that the information provided in this request is accurate and complete to the best of my knowledge.',
  'I consent to the collection, use, and retention of my personal information for the purpose of evaluating and administering this extension request.',
  'I authorize the academy to review any supporting documentation submitted in support of this request.',
  "I understand that failure to provide sufficient information may affect the academy's ability to assess my request.",
  "I understand that my personal information will be managed in accordance with the academy's privacy policies and applicable privacy legislation.",
]

// ── Withdrawal ───────────────────────────────────────────────────────────────

export const WITHDRAWAL_REASONS = [
  'Personal reasons',
  'Medical reasons',
  'Family responsibilities',
  'Work commitments',
  'Financial reasons',
  'Course no longer required',
  'Enrolled in another programme',
  'Technical or access issues',
  'Other',
]

export const WITHDRAWAL_ACKS = [
  'This request constitutes my formal notification of withdrawal from the above course.',
  'Withdrawal may affect my eligibility for a refund in accordance with the Western Dental Academy Refund Policy.',
  'Failure to access course materials or complete coursework does not constitute an official withdrawal.',
  'Access to course materials and learner support services may be discontinued following processing of this withdrawal.',
  'If I wish to resume my studies in the future, I may be required to re-enrol and meet any current course requirements and fees.',
  'All professional development courses must be completed within 12 months of the original enrolment date.',
]

export const WITHDRAWAL_CERTIFY = 'I certify that the information provided in this form is accurate and complete.'

export const WITHDRAWAL_PRIVACY =
  'Western Dental Academy collects personal information on this form for the purpose of processing withdrawal requests, maintaining student records, and administering educational services. Information will be handled in accordance with applicable privacy legislation and Western Dental Academy policies.'

// Office checklist on the withdrawal form
export const WITHDRAWAL_OFFICE_STEPS = [
  { key: 'withdrawalApproved', label: 'Withdrawal approved' },
  { key: 'withdrawalProcessed', label: 'Withdrawal processed' },
  { key: 'refundReviewRequired', label: 'Refund review required' },
  { key: 'refundApproved', label: 'Refund approved' },
  { key: 'refundDenied', label: 'Refund denied' },
  { key: 'courseAccessRemoved', label: 'Course access removed' },
  { key: 'academicRecordUpdated', label: 'Academic record updated' },
] as const

export type WithdrawalOfficeKey = (typeof WITHDRAWAL_OFFICE_STEPS)[number]['key']

export const ESIGN_STATEMENT =
  'I agree that typing my full name below is my electronic signature on this form.'

// ── Supporting documents ─────────────────────────────────────────────────────

export const MAX_FILES = 3
export const MAX_FILE_BYTES = 4 * 1024 * 1024
export const ALLOWED_FILE_TYPES: Record<string, string> = {
  'application/pdf': 'PDF',
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
  'image/heic': 'HEIC',
  'image/heif': 'HEIF',
  'application/msword': 'DOC',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'DOCX',
}

// ── Formatting ───────────────────────────────────────────────────────────────

export function fmtDay(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso + 'T12:00:00Z') : new Date(iso)
  return d.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Regina' })
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('en-CA', {
    year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Regina',
  })
}

export function fmtMoney(n: number | null | undefined): string {
  return '$' + (n ?? 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function learnerIdFor(moodleUserId: number | null | undefined): string {
  return moodleUserId ? String(moodleUserId + 99999) : ''
}

// Today's date in Alberta as YYYY-MM-DD
export function todayInAlberta(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Regina' })
}
