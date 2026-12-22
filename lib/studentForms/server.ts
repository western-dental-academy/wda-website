// Server side of the student forms: Sanity access, enrolment lookups,
// applying an approved extension, and the emails.
//
// Privacy: the Sanity dataset is public, so every form document (and every
// uploaded supporting document) is stored under a dotted id
// ("studentForm.<uuid>", "studentFormFile.<uuid>"). Sanity never serves
// dotted-id documents without a token, so only the server can read them.
import { instalmentPayUrl, type PaymentPlan } from '@/lib/courses/paymentPlan'
import { randomUUID } from 'crypto'
import { createClient } from '@sanity/client'
import { Resend } from 'resend'
import { reactivateUserEnrollment, suspendUserEnrollment } from '@/lib/moodle'
import {
  extensionDaysFor,
  extensionEndDate,
  extensionFee,
  fmtDay,
  fmtMoney,
  FORM_TITLES,
  learnerIdFor,
  MAX_EXTENSIONS,
  OPEN_STATUSES,
  type StudentFormStatus,
  type StudentFormType,
} from './shared'

export const formsClient = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
  dataset: process.env.NEXT_PUBLIC_SANITY_DATASET!,
  token: process.env.SANITY_API_TOKEN!,
  apiVersion: '2024-01-01',
  useCdn: false,
})

export const FORMS_ADMIN_EMAILS = [
  'aiden@westerndentalacademy.com',
  'lance@westerndentalacademy.com',
  'ryan@westerndentalacademy.com',
  'jolene@westerndentalacademy.com',
  'alana@westerndentalacademy.com',
  'collette@westerndentalacademy.com',
  'amber@westerndentalacademy.com',
  'tammy@westerndentalacademy.com',
]

export const FORMS_STAFF_INBOX = 'info@westerndentalacademy.com'
const FROM = 'Western Dental Academy <info@westerndentalacademy.com>'
const PHONE = '587-269-1644'

export function siteUrl(): string {
  return process.env.NEXT_PUBLIC_SITE_URL ?? 'https://westerndentalacademy.com'
}

export function payUrlFor(formId: string, token: string): string {
  return `${siteUrl()}/forms/pay/${formId.replace('studentForm.', '')}?t=${token}`
}

export const newFormId = () => `studentForm.${randomUUID()}`
export const newFileId = () => `studentFormFile.${randomUUID()}`

// Every verified email on the signed-in Clerk user, lower-cased
export function verifiedEmails(user: { emailAddresses?: Array<{ emailAddress: string; verification?: { status?: string } | null }> } | null): string[] {
  return (user?.emailAddresses ?? [])
    .filter(e => !e.verification || e.verification.status === 'verified')
    .map(e => e.emailAddress.trim().toLowerCase())
}

// ── Enrolments ──────────────────────────────────────────────────────────────

export interface LearnerCourse {
  _id: string
  courseName: string
  status: string
  enrolledAt?: string
  accessExpiresAt?: string
  completedAt?: string
  moodleUserId?: number
  moodleCourseId?: number
  firstName?: string
  lastName?: string
  email: string
  phone?: string
  coursePrice?: number
  accessDurationDays?: number
  extensionPrice?: number
  hasInstantExtension?: boolean
  // A certificate (bundle of subjects) rather than a single Professional
  // Development course. The extension and withdrawal forms are PD only for now.
  isCertificate?: boolean
  // Pay in 3
  paymentPlan?: PaymentPlan
  planPayUrl?: string
  hasHeldCertificate?: boolean
  children: Array<{ _id: string; courseName: string; status: string; accessExpiresAt?: string; completedAt?: string; moodleUserId?: number; moodleCourseId?: number }>
}

const COURSE_FIELDS = `
  _id, courseName, status, enrolledAt, accessExpiresAt, completedAt, moodleUserId,
  "moodleCourseId": course->moodleCourseId,
  "firstName": student.firstName, "lastName": student.lastName,
  "email": lower(student.email), "phone": student.phone,
  "coursePrice": course->price, "accessDurationDays": course->accessDurationDays,
  "extensionPrice": course->extensionPrice,
  "hasInstantExtension": defined(extensionStripeSessionId),
  "isCertificate": count(coalesce(course->includedCourses, [])) > 0,
  "paymentPlan": select(stripePaymentStatus == "paid" => paymentPlan),
  "hasHeldCertificate": certificateHeld == true || count(*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && parentEnrollment._ref == ^._id && certificateHeld == true]) > 0,
  "children": *[_type == "courseEnrollment" && !(_id in path("drafts.**")) && parentEnrollment._ref == ^._id] | order(courseName asc){
    _id, courseName, status, accessExpiresAt, completedAt,
    "moodleUserId": coalesce(moodleUserId, ^.moodleUserId), "moodleCourseId": course->moodleCourseId
  }
`

// Top-level enrolments (single courses and certificate bundles, not the
// subjects inside a bundle) for any of the learner's emails
export async function getLearnerCourses(emails: string[]): Promise<LearnerCourse[]> {
  if (!emails.length) return []
  const courses = await formsClient.fetch<LearnerCourse[]>(
    `*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && lower(student.email) in $emails
       && !defined(parentEnrollment) && stripePaymentStatus != "unpaid"] | order(enrolledAt desc){ ${COURSE_FIELDS} }`,
    { emails },
  )
  // Pay in 3: a link to make the next payment
  return courses.map(c => {
    const next = c.paymentPlan?.instalments?.find(i => i.number > 1 && i.status !== 'paid')
    return next ? { ...c, planPayUrl: instalmentPayUrl(c._id, next.number) } : c
  })
}

export async function getLearnerCourse(enrollmentId: string, emails: string[]): Promise<LearnerCourse | null> {
  if (!emails.length) return null
  return formsClient.fetch<LearnerCourse | null>(
    `*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && _id == $id
       && lower(student.email) in $emails && !defined(parentEnrollment)][0]{ ${COURSE_FIELDS} }`,
    { id: enrollmentId, emails },
  )
}

// ── Form records ────────────────────────────────────────────────────────────

export interface StudentFormFileRef {
  _key: string
  fileId: string
  filename: string
  contentType: string
  size: number
}

export interface StudentFormRecord {
  _id: string
  formType: StudentFormType
  status: StudentFormStatus
  submittedAt: string
  enrollmentId: string
  courseName: string
  fullName: string
  nameOnFile?: string
  learnerId?: string
  email: string
  phone?: string
  enrolledAt?: string
  originalExpiresAt?: string
  courseStatusAtSubmission?: string
  // extension
  extensionDays?: number
  requestedEndDate?: string
  reason?: string
  supportingDocs?: 'attached' | 'not-applicable'
  documentList?: string
  files?: StudentFormFileRef[]
  coursePrice?: number
  // withdrawal
  requestedWithdrawalDate?: string
  reasons?: string[]
  reasonOther?: string
  comments?: string
  // signature
  acknowledgements?: string[]
  signedName: string
  signedAt: string
  ipAddress?: string
  userAgent?: string
  // office (shared)
  reviewedBy?: string
  receivedBy?: string
  adminNotes?: string
  learnerNotifiedAt?: string
  notificationMethod?: string
  notificationComments?: string
  // office (extension)
  previousExtensionCount?: number
  decision?: 'approved' | 'approved-conditions' | 'denied'
  approvedDays?: number
  approvedEndDate?: string
  extensionNumber?: number
  feeStatus?: 'waived' | 'paid' | 'not-applicable' | 'pending'
  feeAmount?: number
  conditions?: string
  approvedBy?: string
  approverPosition?: string
  decidedAt?: string
  payToken?: string
  checkoutSessionId?: string
  paidAt?: string
  extensionAppliedAt?: string
  // office (withdrawal)
  officeChecklist?: Record<string, boolean>
  effectiveWithdrawalDate?: string
  refundAmount?: number
  processedBy?: string
  completedAt?: string
}

export async function getForm(id: string): Promise<StudentFormRecord | null> {
  if (!id.startsWith('studentForm.')) return null
  return formsClient.fetch<StudentFormRecord | null>(
    `*[_type == "studentFormRequest" && _id == $id][0]`,
    { id },
  )
}

// Forms for a set of enrolments, newest first (portal status lines)
export async function getFormsForEnrollments(ids: string[]) {
  if (!ids.length) return []
  return formsClient.fetch<Array<Pick<StudentFormRecord, '_id' | 'formType' | 'status' | 'submittedAt' | 'enrollmentId' | 'approvedEndDate' | 'payToken' | 'feeAmount'>>>(
    `*[_type == "studentFormRequest" && enrollmentId in $ids] | order(submittedAt desc){
      _id, formType, status, submittedAt, enrollmentId, approvedEndDate, payToken, feeAmount
    }`,
    { ids },
  )
}

export async function extensionHistory(enrollmentId: string) {
  return formsClient.fetch<Array<{ _id: string; decidedAt?: string; approvedEndDate?: string; extensionAppliedAt?: string }>>(
    `*[_type == "studentFormRequest" && formType == "extension" && enrollmentId == $id && defined(extensionAppliedAt)] | order(extensionAppliedAt asc){
      _id, decidedAt, approvedEndDate, extensionAppliedAt
    }`,
    { id: enrollmentId },
  )
}

// Why a learner can't open a form for this course right now, or null
// Which kinds of course the learner is registered in (decides which policies they see)
export function learnerGroups(courses: Array<Pick<LearnerCourse, 'isCertificate'>>): { pd: boolean; certificate: boolean } {
  return { pd: courses.some(c => !c.isCertificate), certificate: courses.some(c => !!c.isCertificate) }
}

export const CERTIFICATE_FORMS_MESSAGE =
  `These forms are for Professional Development courses. For an extension or withdrawal from your certificate, please contact us at ${PHONE} or info@westerndentalacademy.com.`

export async function formBlocker(course: LearnerCourse, type: StudentFormType): Promise<string | null> {
  if (course.isCertificate) return CERTIFICATE_FORMS_MESSAGE
  const open = await formsClient.fetch<number>(
    `count(*[_type == "studentFormRequest" && enrollmentId == $id && formType == $type && status in $open])`,
    { id: course._id, type, open: OPEN_STATUSES },
  )
  if (open > 0) return `You already have a ${FORM_TITLES[type].toLowerCase()} in progress for this course. We'll email you when it's been reviewed.`
  if (course.status === 'completed') return 'You have already completed this course.'
  if (type === 'withdrawal' && course.status === 'suspended') return 'Access to this course has already been removed. Please contact us if you need help.'
  if (type === 'extension') {
    const done = await extensionHistory(course._id)
    if (done.length >= MAX_EXTENSIONS) {
      return `This course has already had the maximum of ${MAX_EXTENSIONS} extensions. Please contact us at ${PHONE} or info@westerndentalacademy.com.`
    }
  }
  return null
}

export function learnerSummary(course: LearnerCourse) {
  return {
    nameOnFile: [course.firstName, course.lastName].filter(Boolean).join(' '),
    learnerId: learnerIdFor(course.moodleUserId),
    extensionDays: extensionDaysFor(course.accessDurationDays),
    fee: extensionFee(course.coursePrice),
  }
}

// ── Applying an extension ───────────────────────────────────────────────────

// Extends the enrolment (and, for a certificate bundle, every subject in it
// that isn't finished) by `days`, in Sanity and Moodle. Returns the new end.
export async function applyExtension(enrollmentId: string, days: number): Promise<string> {
  const rows = await formsClient.fetch<Array<{
    _id: string; status: string; accessExpiresAt?: string; moodleUserId?: number; moodleCourseId?: number
  }>>(
    `*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && (_id == $id || parentEnrollment._ref == $id)]{
      _id, status, accessExpiresAt, moodleUserId, "moodleCourseId": course->moodleCourseId
    }`,
    { id: enrollmentId },
  )
  const parent = rows.find(r => r._id === enrollmentId)
  if (!parent) throw new Error('Enrolment not found')
  const newEnd = extensionEndDate(parent.accessExpiresAt, days)

  for (const r of rows) {
    if (r.status === 'completed') continue
    // Locked subjects get their dates when they unlock; just carry the new end over
    if (r.status === 'locked') {
      if (r.accessExpiresAt) await formsClient.patch(r._id).set({ accessExpiresAt: newEnd.toISOString() }).commit()
      continue
    }
    if (r.moodleUserId && r.moodleCourseId) {
      try {
        await reactivateUserEnrollment(r.moodleUserId, r.moodleCourseId, newEnd)
      } catch (err) {
        console.error('Moodle extension error for', r._id, err)
      }
    }
    await formsClient.patch(r._id).set({ status: 'active', accessExpiresAt: newEnd.toISOString() }).commit()
  }
  return newEnd.toISOString()
}

// Removes course access (withdrawal): the enrolment and any bundle subjects
export async function removeAccess(enrollmentId: string): Promise<void> {
  const rows = await formsClient.fetch<Array<{ _id: string; status: string; moodleUserId?: number; moodleCourseId?: number }>>(
    `*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && (_id == $id || parentEnrollment._ref == $id)]{
      _id, status, moodleUserId, "moodleCourseId": course->moodleCourseId
    }`,
    { id: enrollmentId },
  )
  for (const r of rows) {
    if (r.status === 'suspended') continue
    if (r.moodleUserId && r.moodleCourseId && r.status !== 'locked') {
      await suspendUserEnrollment(r.moodleUserId, r.moodleCourseId)
    }
    await formsClient.patch(r._id).set({ status: 'suspended' }).commit()
  }
}

// Runs after the learner pays the extension fee. Safe to call more than once.
export async function fulfilExtensionFee(formId: string, sessionId: string): Promise<{ newExpiresAt: string; courseName: string } | null> {
  const form = await getForm(formId)
  if (!form || form.formType !== 'extension') return null
  if (form.extensionAppliedAt && form.approvedEndDate) {
    return { newExpiresAt: form.approvedEndDate, courseName: form.courseName }
  }
  if (form.checkoutSessionId && form.checkoutSessionId !== sessionId) return null

  const newEnd = await applyExtension(form.enrollmentId, form.approvedDays ?? form.extensionDays ?? 30)
  const now = new Date().toISOString()
  await formsClient.patch(form._id).set({
    status: 'approved',
    feeStatus: 'paid',
    paidAt: now,
    approvedEndDate: newEnd,
    extensionAppliedAt: now,
    learnerNotifiedAt: now,
    notificationMethod: 'Email',
  }).commit()

  const updated = { ...form, approvedEndDate: newEnd }
  await Promise.allSettled([
    sendFormEmail({ to: form.email, subject: `Your extension for ${form.courseName} is confirmed`, html: extensionAppliedHtml(updated, true) }),
    sendFormEmail({ to: FORMS_STAFF_INBOX, subject: `Extension fee paid: ${form.fullName}, ${form.courseName}`, html: staffFeePaidHtml(updated) }),
  ])
  return { newExpiresAt: newEnd, courseName: form.courseName }
}

// ── Email ───────────────────────────────────────────────────────────────────

const resend = new Resend(process.env.RESEND_API_KEY)

export async function sendFormEmail(opts: { to: string; subject: string; html: string; replyTo?: string }) {
  return resend.emails.send({ from: FROM, ...opts })
}

export function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function shell(title: string, body: string): string {
  return `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
      <div style="background-color:#1E3560;padding:28px 32px;">
        <h1 style="color:#ffffff;margin:0;font-size:20px;font-weight:700;">${title}</h1>
        <p style="color:rgba(255,255,255,0.5);margin:8px 0 0;font-size:13px;">Western Dental Academy</p>
      </div>
      <div style="padding:32px;background:#ffffff;border:1px solid #e5e7eb;">${body}</div>
      <div style="padding:16px 32px;background-color:#F4F7F9;text-align:center;">
        <p style="color:#9ca3af;font-size:11px;margin:0;">Western Dental Academy · ${PHONE} · westerndentalacademy.com</p>
      </div>
    </div>`
}

function row(label: string, value: string): string {
  return `
    <tr>
      <td style="padding:8px 0;border-bottom:1px solid #f3f4f6;color:#6b7280;font-size:13px;width:170px;vertical-align:top;">${label}</td>
      <td style="padding:8px 0;border-bottom:1px solid #f3f4f6;color:#1E3560;font-size:13px;font-weight:600;white-space:pre-wrap;">${value}</td>
    </tr>`
}

const p = (t: string) => `<p style="color:#2B303A;font-size:14px;line-height:1.6;margin:0 0 16px;">${t}</p>`

function button(href: string, label: string): string {
  return `<p style="margin:24px 0;"><a href="${href}" style="display:inline-block;background:#4A9FD4;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px;">${label}</a></p>`
}

const firstName = (f: StudentFormRecord) => esc(f.fullName.split(' ')[0] || 'there')

export function staffNewFormHtml(f: StudentFormRecord): string {
  const rows =
    f.formType === 'extension'
      ? [
          row('Requested', `${f.extensionDays} days, to ${esc(fmtDay(f.requestedEndDate))}`),
          row('Current expiry', esc(fmtDay(f.originalExpiresAt))),
          row('Previous extensions', String(f.previousExtensionCount ?? 0)),
          row('Supporting documents', f.supportingDocs === 'attached' ? `Attached (${f.files?.length ?? 0} file${(f.files?.length ?? 0) === 1 ? '' : 's'})` : 'Not applicable'),
        ]
      : [
          row('Withdrawal date', esc(fmtDay(f.requestedWithdrawalDate))),
          row('Reasons', esc([...(f.reasons ?? []), f.reasonOther ? `Other: ${f.reasonOther}` : ''].filter(Boolean).join(', ') || 'Not given')),
        ]
  return shell(`New ${FORM_TITLES[f.formType]}`, `
    <table style="width:100%;border-collapse:collapse;">
      ${row('Learner', esc(f.fullName))}
      ${row('Email', esc(f.email))}
      ${row('Phone', esc(f.phone || '—'))}
      ${row('Course', esc(f.courseName))}
      ${rows.join('')}
    </table>
    ${button(`${siteUrl()}/admin?tab=forms`, 'Review in WDA Hub')}
    <p style="color:#9ca3af;font-size:12px;margin:0;">Reasons, comments and any supporting documents are only shown in the WDA Hub, to keep them private.</p>`)
}

export function learnerReceivedHtml(f: StudentFormRecord): string {
  const next =
    f.formType === 'extension'
      ? 'Our team will review your request and email you with a decision. Extension requests are subject to approval and are not automatically granted.'
      : 'Our team will process your withdrawal and email you once it is complete. If a refund applies, it will be reviewed under the Western Dental Academy Refund Policy.'
  return shell(`We received your ${FORM_TITLES[f.formType].toLowerCase()}`, `
    ${p(`Hi ${firstName(f)},`)}
    ${p(`Thank you. We received your ${FORM_TITLES[f.formType].toLowerCase()} for <strong>${esc(f.courseName)}</strong> on ${esc(fmtDay(f.submittedAt))}.`)}
    ${p(next)}
    ${button(`${siteUrl()}/portal`, 'View in your student portal')}
    ${p(`Questions? Call us at ${PHONE} or reply to this email.`)}`)
}

export function extensionAppliedHtml(f: StudentFormRecord, paid = false): string {
  return shell('Your course extension is approved', `
    ${p(`Hi ${firstName(f)},`)}
    ${p(`${paid ? 'Thank you for your payment. ' : ''}Your extension for <strong>${esc(f.courseName)}</strong> has been approved, and your access now runs until <strong>${esc(fmtDay(f.approvedEndDate))}</strong>.`)}
    ${f.conditions ? p(`<strong>Conditions:</strong> ${esc(f.conditions)}`) : ''}
    ${p('Please note that failure to complete course requirements by the revised deadline will result in an Incomplete status and would require re-enrolment.')}
    ${button('https://learn.westerndentalacademy.com', 'Continue your course')}`)
}

export function extensionFeeHtml(f: StudentFormRecord, payUrl: string): string {
  return shell('Your course extension is approved', `
    ${p(`Hi ${firstName(f)},`)}
    ${p(`Your extension request for <strong>${esc(f.courseName)}</strong> has been approved for ${f.approvedDays} days.`)}
    ${f.conditions ? p(`<strong>Conditions:</strong> ${esc(f.conditions)}`) : ''}
    ${p(`To finish, please pay the extension fee of <strong>${fmtMoney(f.feeAmount)}</strong> (15% of the course cost). Your access is extended as soon as the payment goes through.`)}
    ${button(payUrl, `Pay ${fmtMoney(f.feeAmount)}`)}
    ${p(`Questions? Call us at ${PHONE} or reply to this email.`)}`)
}

export function extensionDeniedHtml(f: StudentFormRecord): string {
  return shell('Your course extension request', `
    ${p(`Hi ${firstName(f)},`)}
    ${p(`We have reviewed your extension request for <strong>${esc(f.courseName)}</strong>. Unfortunately, we are not able to approve it.`)}
    ${f.conditions ? p(esc(f.conditions)) : ''}
    ${p(`If you have questions or would like to talk about your options, please call us at ${PHONE} or reply to this email.`)}`)
}

export function withdrawalCompleteHtml(f: StudentFormRecord): string {
  return shell('Your withdrawal has been processed', `
    ${p(`Hi ${firstName(f)},`)}
    ${p(`Your withdrawal from <strong>${esc(f.courseName)}</strong> has been processed${f.effectiveWithdrawalDate ? `, effective ${esc(fmtDay(f.effectiveWithdrawalDate))}` : ''}.`)}
    ${f.refundAmount ? p(`A refund of <strong>${fmtMoney(f.refundAmount)}</strong> has been approved and will be returned to your original payment method.`) : ''}
    ${p('If you wish to resume your studies in the future, you may be required to re-enrol and meet any current course requirements and fees.')}
    ${p(`Questions? Call us at ${PHONE} or reply to this email.`)}`)
}

function staffFeePaidHtml(f: StudentFormRecord): string {
  return shell('Extension fee paid', `
    <table style="width:100%;border-collapse:collapse;">
      ${row('Learner', esc(f.fullName))}
      ${row('Course', esc(f.courseName))}
      ${row('Fee', fmtMoney(f.feeAmount))}
      ${row('New end date', esc(fmtDay(f.approvedEndDate)))}
    </table>
    ${p('The extension has been applied in Moodle and the learner has been emailed.')}`)
}

// Emails info@ and the learner about a new submission. Sent once per form.
export async function sendSubmissionEmails(id: string): Promise<void> {
  const doc = await formsClient.getDocument<StudentFormRecord & { _rev: string; notifiedStaffAt?: string }>(id)
  if (!doc || doc._type !== 'studentFormRequest' || doc.notifiedStaffAt) return
  try {
    await formsClient.patch(id).ifRevisionId(doc._rev).set({ notifiedStaffAt: new Date().toISOString() }).commit()
  } catch {
    return // another request is sending them
  }
  const kind = doc.formType === 'extension' ? 'extension' : 'withdrawal'
  await Promise.allSettled([
    sendFormEmail({ to: FORMS_STAFF_INBOX, subject: `New ${kind} request: ${doc.fullName}, ${doc.courseName}`, html: staffNewFormHtml(doc), replyTo: doc.email }),
    sendFormEmail({ to: doc.email, subject: `We received your ${kind} request`, html: learnerReceivedHtml(doc) }),
  ])
}
