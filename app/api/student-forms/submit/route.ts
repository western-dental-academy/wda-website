import { NextRequest } from 'next/server'
import { auth, currentUser } from '@clerk/nextjs/server'
import {
  EXTENSION_ACKS,
  EXTENSION_CONSENTS,
  ESIGN_STATEMENT,
  WITHDRAWAL_ACKS,
  WITHDRAWAL_CERTIFY,
  WITHDRAWAL_REASONS,
  extensionEndDate,
  type StudentFormType,
} from '@/lib/studentForms/shared'
import {
  extensionHistory,
  formBlocker,
  formsClient,
  getLearnerCourse,
  learnerSummary,
  newFormId,
  sendSubmissionEmails,
  verifiedEmails,
} from '@/lib/studentForms/server'

const bad = (error: string, status = 400) => Response.json({ error }, { status })
const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(v + 'T12:00:00Z').getTime())

// POST — a learner signs and submits an extension or withdrawal form.
// Supporting documents are uploaded afterwards (/api/student-forms/upload),
// then /api/student-forms/notify sends the emails.
export async function POST(req: NextRequest) {
  const { userId } = await auth()
  if (!userId) return bad('Please sign in again.', 401)
  const user = await currentUser()
  const emails = verifiedEmails(user)

  let b: Record<string, unknown>
  try {
    b = await req.json()
  } catch {
    return bad('Invalid request.')
  }

  const formType = b.formType as StudentFormType
  if (formType !== 'extension' && formType !== 'withdrawal') return bad('Unknown form.')

  const course = await getLearnerCourse(clip(b.enrollmentId, 100), emails)
  if (!course) return bad('We could not find this course on your account.', 404)
  const blocker = await formBlocker(course, formType)
  if (blocker) return bad(blocker, 409)

  const fullName = clip(b.fullName, 120)
  const phone = clip(b.phone, 40)
  const signedName = clip(b.signedName, 120)
  if (!fullName) return bad('Please enter your full name.')
  if (!phone) return bad('Please enter your phone number.')
  if (!signedName) return bad('Please type your full name to sign the form.')
  if (b.esign !== true) return bad('Please confirm that your typed name is your electronic signature.')

  const statements = formType === 'extension'
    ? [...EXTENSION_ACKS, ...EXTENSION_CONSENTS]
    : [...WITHDRAWAL_ACKS, WITHDRAWAL_CERTIFY]
  const agreed = Array.isArray(b.agreed) ? b.agreed : []
  if (agreed.length !== statements.length || !agreed.every(a => a === true)) {
    return bad('Please tick every statement in the acknowledgement section.')
  }

  const { nameOnFile, learnerId, extensionDays } = learnerSummary(course)
  const now = new Date()
  const _id = newFormId()
  const base = {
    _id,
    _type: 'studentFormRequest',
    formType,
    status: 'submitted',
    submittedAt: now.toISOString(),
    enrollmentId: course._id,
    courseName: course.courseName,
    fullName,
    nameOnFile,
    learnerId,
    email: course.email,
    phone,
    enrolledAt: course.enrolledAt,
    originalExpiresAt: course.accessExpiresAt,
    courseStatusAtSubmission: course.accessExpiresAt && new Date(course.accessExpiresAt) < now ? 'expired' : course.status,
    coursePrice: course.coursePrice ?? 0,
    acknowledgements: [...statements, ESIGN_STATEMENT],
    signedName,
    signedAt: now.toISOString(),
    ipAddress: (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || '',
    userAgent: (req.headers.get('user-agent') ?? '').slice(0, 300),
  }

  let doc: Record<string, unknown>
  if (formType === 'extension') {
    const reason = clip(b.reason, 4000)
    if (reason.length < 10) return bad('Please describe why you need an extension.')
    const supportingDocs = b.supportingDocs === 'attached' ? 'attached' : b.supportingDocs === 'not-applicable' ? 'not-applicable' : ''
    if (!supportingDocs) return bad('Please choose whether you are attaching supporting documents.')
    const previous = await extensionHistory(course._id)
    doc = {
      ...base,
      extensionDays,
      requestedEndDate: extensionEndDate(course.accessExpiresAt, extensionDays, now).toISOString(),
      reason,
      supportingDocs,
      documentList: clip(b.documentList, 2000),
      files: [],
      previousExtensionCount: previous.length,
    }
  } else {
    const date = clip(b.requestedWithdrawalDate, 10)
    if (!isDate(date)) return bad('Please choose your requested withdrawal date.')
    const reasons = (Array.isArray(b.reasons) ? b.reasons : []).filter((r): r is string => typeof r === 'string' && WITHDRAWAL_REASONS.includes(r))
    const reasonOther = reasons.includes('Other') ? clip(b.reasonOther, 300) : ''
    doc = {
      ...base,
      requestedWithdrawalDate: date,
      reasons,
      reasonOther,
      comments: clip(b.comments, 4000),
    }
  }

  await formsClient.create(doc as { _id: string; _type: string })

  // No documents to upload: send the emails now
  if (formType === 'withdrawal' || doc.supportingDocs !== 'attached') {
    await sendSubmissionEmails(_id)
  }

  return Response.json({ ok: true, id: _id })
}
