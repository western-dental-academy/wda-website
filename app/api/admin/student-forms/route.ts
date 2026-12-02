import { NextRequest } from 'next/server'
import { randomUUID } from 'crypto'
import { auth, currentUser } from '@clerk/nextjs/server'
import { MAX_EXTENSIONS, WITHDRAWAL_OFFICE_STEPS, extensionFee } from '@/lib/studentForms/shared'
import {
  applyExtension,
  extensionAppliedHtml,
  extensionDeniedHtml,
  extensionFeeHtml,
  extensionHistory,
  formsClient,
  FORMS_ADMIN_EMAILS,
  getForm,
  payUrlFor,
  removeAccess,
  sendFormEmail,
  withdrawalCompleteHtml,
  type StudentFormRecord,
} from '@/lib/studentForms/server'

const bad = (error: string, status = 400) => Response.json({ error }, { status })
const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v)

// POST { action, id, ... } — staff actions on a student form (WDA Hub → Student Forms)
//  save              office fields: reviewedBy, receivedBy, adminNotes, notification record,
//                    withdrawal checklist, effective date, refund amount, processedBy
//  decide            extension decision: decision, approvedDays, fee ('waived'|'charge'|'not-applicable'),
//                    feeAmount?, conditions, approvedBy, approverPosition
//  remove-access     withdrawal: suspend the course in Moodle and on the site
//  complete          withdrawal: mark processed and email the learner
export async function POST(req: NextRequest) {
  const { userId } = await auth()
  if (!userId) return bad('Unauthorized', 401)
  const user = await currentUser()
  const staffEmail = user?.emailAddresses[0]?.emailAddress ?? ''
  if (!FORMS_ADMIN_EMAILS.includes(staffEmail)) return bad('Forbidden', 403)
  const staffName = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || staffEmail

  const b = await req.json().catch(() => null) as Record<string, unknown> | null
  if (!b) return bad('Invalid JSON')
  const form = await getForm(clip(b.id, 120))
  if (!form) return bad('Form not found.', 404)

  if (b.action === 'save') {
    const set: Record<string, unknown> = {}
    for (const k of ['reviewedBy', 'receivedBy', 'processedBy', 'notificationMethod'] as const) {
      if (typeof b[k] === 'string') set[k] = clip(b[k], 120)
    }
    for (const k of ['adminNotes', 'notificationComments'] as const) {
      if (typeof b[k] === 'string') set[k] = clip(b[k], 4000)
    }
    if (typeof b.learnerNotifiedAt === 'string') {
      const d = clip(b.learnerNotifiedAt, 10)
      set.learnerNotifiedAt = isDate(d) ? `${d}T12:00:00-06:00` : undefined
    }
    if (form.formType === 'withdrawal') {
      if (b.officeChecklist && typeof b.officeChecklist === 'object') {
        const cl: Record<string, boolean> = {}
        for (const s of WITHDRAWAL_OFFICE_STEPS) cl[s.key] = (b.officeChecklist as Record<string, unknown>)[s.key] === true
        set.officeChecklist = cl
      }
      if (typeof b.effectiveWithdrawalDate === 'string') {
        const d = clip(b.effectiveWithdrawalDate, 10)
        set.effectiveWithdrawalDate = isDate(d) ? d : undefined
      }
      if (b.refundAmount !== undefined) {
        const n = Number(b.refundAmount)
        set.refundAmount = b.refundAmount === '' || !Number.isFinite(n) ? undefined : Math.max(0, Math.round(n * 100) / 100)
      }
      if (form.status === 'submitted' && set.officeChecklist) set.status = 'in-progress'
    }
    const unset = Object.keys(set).filter(k => set[k] === undefined)
    for (const k of unset) delete set[k]
    await formsClient.patch(form._id).set(set).unset(unset).commit()
    return Response.json({ ok: true, form: await getForm(form._id) })
  }

  if (b.action === 'decide') {
    if (form.formType !== 'extension') return bad('Only extension requests have a decision.')
    if (form.status !== 'submitted') return bad('A decision has already been recorded for this request.', 409)
    const decision = b.decision
    if (decision !== 'approved' && decision !== 'approved-conditions' && decision !== 'denied') return bad('Please choose a decision.')
    const conditions = clip(b.conditions, 2000)
    if (decision === 'approved-conditions' && !conditions) return bad('Please describe the conditions.')
    const approvedBy = clip(b.approvedBy, 120) || staffName
    const approverPosition = clip(b.approverPosition, 120)
    const now = new Date().toISOString()

    if (decision === 'denied') {
      const set = { status: 'denied', decision, conditions, approvedBy, approverPosition, decidedAt: now, reviewedBy: form.reviewedBy || staffName, learnerNotifiedAt: now, notificationMethod: 'Email' }
      await formsClient.patch(form._id).set(set).commit()
      await sendFormEmail({ to: form.email, subject: `Your extension request for ${form.courseName}`, html: extensionDeniedHtml({ ...form, ...set } as StudentFormRecord) }).catch(() => {})
      return Response.json({ ok: true, form: await getForm(form._id) })
    }

    const history = await extensionHistory(form.enrollmentId)
    if (history.length >= MAX_EXTENSIONS) return bad(`This course has already had ${MAX_EXTENSIONS} extensions.`, 409)
    const approvedDays = Math.round(Number(b.approvedDays) || form.extensionDays || 30)
    if (approvedDays < 1 || approvedDays > 365) return bad('Extension days must be between 1 and 365.')
    const fee = b.fee
    if (fee !== 'waived' && fee !== 'charge' && fee !== 'not-applicable') return bad('Please choose how the extension fee is handled.')

    const base = {
      decision, approvedDays, conditions, approvedBy, approverPosition, decidedAt: now,
      reviewedBy: form.reviewedBy || staffName, extensionNumber: history.length + 1,
    }

    if (fee === 'charge') {
      const feeAmount = b.feeAmount !== undefined && b.feeAmount !== '' ? Math.round(Number(b.feeAmount) * 100) / 100 : extensionFee(form.coursePrice)
      if (!Number.isFinite(feeAmount) || feeAmount <= 0) return bad('The fee amount must be more than $0. Choose "Waived" or "Not applicable" instead.')
      const payToken = randomUUID()
      const set = { ...base, status: 'payment-requested', feeStatus: 'pending', feeAmount, payToken, learnerNotifiedAt: now, notificationMethod: 'Email' }
      await formsClient.patch(form._id).set(set).unset(['checkoutSessionId']).commit()
      await sendFormEmail({
        to: form.email,
        subject: `Your extension for ${form.courseName} is approved: payment needed`,
        html: extensionFeeHtml({ ...form, ...set } as StudentFormRecord, payUrlFor(form._id, payToken)),
      }).catch(() => {})
      return Response.json({ ok: true, form: await getForm(form._id) })
    }

    // Fee waived or not applicable: extend now
    const approvedEndDate = await applyExtension(form.enrollmentId, approvedDays)
    const set = { ...base, status: 'approved', feeStatus: fee, feeAmount: 0, approvedEndDate, extensionAppliedAt: now, learnerNotifiedAt: now, notificationMethod: 'Email' }
    await formsClient.patch(form._id).set(set).commit()
    await sendFormEmail({
      to: form.email,
      subject: `Your extension for ${form.courseName} is approved`,
      html: extensionAppliedHtml({ ...form, ...set } as StudentFormRecord),
    }).catch(() => {})
    return Response.json({ ok: true, form: await getForm(form._id) })
  }

  if (b.action === 'remove-access') {
    if (form.formType !== 'withdrawal') return bad('Only for withdrawal requests.')
    try {
      await removeAccess(form.enrollmentId)
    } catch (err) {
      console.error('Withdrawal remove-access error:', err)
      return bad('Could not remove access in Moodle. Please try again, or suspend it from the Courses tab.', 500)
    }
    await formsClient.patch(form._id)
      .setIfMissing({ officeChecklist: {} })
      .set({ 'officeChecklist.courseAccessRemoved': true, status: form.status === 'submitted' ? 'in-progress' : form.status })
      .commit()
    return Response.json({ ok: true, form: await getForm(form._id) })
  }

  if (b.action === 'complete') {
    if (form.formType !== 'withdrawal') return bad('Only for withdrawal requests.')
    if (form.status === 'completed') return bad('Already marked as processed.', 409)
    const now = new Date().toISOString()
    const set = {
      status: 'completed',
      completedAt: now,
      processedBy: form.processedBy || staffName,
      effectiveWithdrawalDate: form.effectiveWithdrawalDate || form.requestedWithdrawalDate,
      learnerNotifiedAt: now,
      notificationMethod: 'Email',
      'officeChecklist.withdrawalProcessed': true,
    }
    await formsClient.patch(form._id).setIfMissing({ officeChecklist: {} }).set(set).commit()
    const updated = (await getForm(form._id))!
    await sendFormEmail({ to: form.email, subject: `Your withdrawal from ${form.courseName} has been processed`, html: withdrawalCompleteHtml(updated) }).catch(() => {})
    return Response.json({ ok: true, form: updated })
  }

  return bad('Unknown action.')
}
