// Pay in 3: fulfilment for payments 2 and 3, and release of any certificate
// held while payments were owing. Shared by /courses/instalment/success and the
// payment webhooks. Safe to call more than once.
import { createClient } from '@sanity/client'
import type { CheckoutSession } from '@/lib/payments/checkout'
import {
  fmtCents, markInstalmentPaid, scheduleEmailHtml, type PaymentPlan,
} from '@/lib/courses/paymentPlan'
import { emailCourseCertificate } from '@/lib/courses/completion'
import { emailBundleCertificate } from '@/lib/courses/bundleCompletion'
import { planStaffEmail, sendOrThrow } from '@/lib/courses/planEmails'

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
  dataset:   process.env.NEXT_PUBLIC_SANITY_DATASET!,
  token:     process.env.SANITY_API_TOKEN!,
  apiVersion: '2024-01-01',
  useCdn: false,
})

export interface InstalmentResult {
  courseName: string
  number: number
  amountCents: number
  plan: PaymentPlan
  /** This payment had already been made through another checkout */
  duplicate?: boolean
}

export async function fulfilCourseInstalment(session: CheckoutSession): Promise<InstalmentResult | null> {
  if (!session.paid) return null
  const m = session.metadata ?? {}
  const enrollmentId = m.enrollmentId ?? ''
  const number = parseInt(m.instalment ?? '0', 10)
  if (!enrollmentId || !number) return null

  const before = await client.fetch<{
    status?: string
    courseName?: string
    student?: { firstName?: string; lastName?: string; email?: string }
    paymentPlan?: PaymentPlan
  } | null>(
    `*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && _id == $id][0]{ status, courseName, student, paymentPlan }`,
    { id: enrollmentId },
  )
  const inst = before?.paymentPlan?.instalments?.find(i => i.number === number)
  if (!before || !inst) return null
  const alreadyPaid = inst.status === 'paid'

  // Two checkouts were open for the same payment and both were paid. Record it
  // and tell staff once, so the extra charge can be refunded.
  if (alreadyPaid && inst.checkoutId !== session.id) {
    const seen = before.paymentPlan?.duplicateCheckoutIds ?? []
    if (!seen.includes(session.id)) {
      const name = `${before.student?.firstName ?? ''} ${before.student?.lastName ?? ''}`.trim() || 'A learner'
      await sendOrThrow({
        to: planStaffEmail(),
        subject: `Pay in 3 payment made twice: ${name}`,
        html: `<p>${name} (${before.student?.email ?? 'no email'}) paid payment ${number} for ${before.courseName ?? 'a course'} twice. The second charge was ${fmtCents(session.amountTotalCents)}${session.paymentRef ? ` (payment id ${session.paymentRef})` : ''}.</p>`
          + '<p>It was not counted toward their next payment. Please refund it in the payment dashboard, or contact them.</p>',
      })
      await client.patch(enrollmentId).set({ 'paymentPlan.duplicateCheckoutIds': [...seen, session.id] }).commit()
    }
    return {
      courseName: before.courseName ?? 'your course', number, amountCents: inst.amountCents,
      plan: before.paymentPlan!, duplicate: true,
    }
  }

  const plan = await markInstalmentPaid(enrollmentId, number, session.id)
  if (!plan) return null
  const courseName = before.courseName ?? 'your course'

  if (!alreadyPaid) {
    const total = plan.instalments.length
    const firstName = before.student?.firstName ?? ''
    const studentName = `${before.student?.firstName ?? ''} ${before.student?.lastName ?? ''}`.trim()

    if (plan.complete) {
      try {
        await releaseHeldCertificates(enrollmentId)
      } catch (err) {
        console.error('Held certificate release error:', err)
      }
    }

    // Receipt to the learner
    if (before.student?.email) {
      try {
        await sendOrThrow({
          to: before.student.email,
          subject: `Payment ${number} of ${total} received — ${courseName}`,
          html: `
<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
  <div style="background-color:#0D3B6E;padding:28px 32px;">
    <h1 style="color:#ffffff;margin:0;font-size:20px;font-weight:700;">Payment Received</h1>
    <p style="color:rgba(255,255,255,0.5);margin:8px 0 0;font-size:13px;">Western Dental Academy</p>
  </div>
  <div style="padding:32px;background:#ffffff;border:1px solid #e5e7eb;">
    <p style="color:#0D3B6E;font-size:15px;margin:0 0 16px;">Hi ${firstName || 'there'},</p>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      Thank you! We received payment ${number} of ${total} (${fmtCents(inst.amountCents)}) for <strong>${courseName}</strong>.
      ${plan.complete
        ? 'Your course is now paid in full. We will contact you to book your in-person practical, and your Certificate of Completion will be emailed to you when you finish.'
        : ''}
    </p>
    ${plan.complete ? '' : scheduleEmailHtml(plan)}
    <p style="color:#374151;font-size:13px;line-height:1.6;margin:0;">
      Questions? <a href="mailto:info@westerndentalacademy.com" style="color:#378ADD;">info@westerndentalacademy.com</a>
    </p>
  </div>
  <div style="padding:16px 32px;background:#F4F7F9;text-align:center;">
    <p style="color:#9ca3af;font-size:11px;margin:0;">Western Dental Academy — westerndentalacademy.com</p>
  </div>
</div>`,
        })
      } catch (err) {
        console.error('Instalment receipt email error:', err)
      }
    }

    // Note to staff
    try {
      await sendOrThrow({
        to: planStaffEmail(),
        subject: plan.complete
          ? `Pay in 3 paid in full: ${studentName} (${courseName})`
          : `Pay in 3 payment ${number} of ${total} received: ${studentName}`,
        html: `<p>${studentName || 'A learner'} (${before.student?.email ?? 'no email'}) paid payment ${number} of ${total} (${fmtCents(inst.amountCents)}) for ${courseName}.</p>`
          + (plan.complete ? '<p>All payments are made. Their in-person practical can be booked now, and any held certificate is emailed automatically.</p>' : '')
          + (before.status === 'suspended' ? '<p>Their course access is suspended. Reactivate it in the WDA Hub (Courses tab) if it was suspended for a missed payment.</p>' : ''),
      })
    } catch (err) {
      console.error('Instalment staff email error:', err)
    }
  }

  return { courseName, number, amountCents: inst.amountCents, plan }
}

// Emails every certificate that was held for this plan (the courses of a
// certificate bundle first, then the bundle certificate itself).
export async function releaseHeldCertificates(ownerId: string): Promise<number> {
  const held = await client.fetch<Array<{
    _id: string
    isBundle: boolean
    courseName?: string
    completedAt?: string
    feedbackToken?: string
    student?: { firstName?: string; lastName?: string; email?: string }
    courseHours?: number
    childHours?: number
    certificateSummary?: string
  }>>(
    `*[_type == "courseEnrollment" && !(_id in path("drafts.**"))
       && (_id == $id || parentEnrollment._ref == $id)
       && certificateHeld == true && status == "completed"]{
      _id, courseName, completedAt, feedbackToken, student,
      "isBundle": count(coalesce(course->includedCourses, [])) > 0,
      "courseHours": course->hours,
      "certificateSummary": course->certificateSummary,
      "childHours": math::sum(*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && parentEnrollment._ref == ^._id].course->hours)
    }`,
    { id: ownerId },
  )

  const ordered = [...held].sort((a, b) => Number(a.isBundle) - Number(b.isBundle))
  let released = 0
  for (const e of ordered) {
    try {
      const completedAt = e.completedAt ?? new Date().toISOString()
      const student = {
        firstName: e.student?.firstName ?? '',
        lastName:  e.student?.lastName ?? '',
        email:     e.student?.email ?? '',
      }
      let sent = false
      if (e.isBundle) {
        sent = await emailBundleCertificate({
          firstName: student.firstName,
          lastName:  student.lastName,
          email:     student.email,
          name:      e.courseName ?? 'Certificate',
          completedAt,
          hours:     e.courseHours ?? e.childHours ?? 0,
          summary:   e.certificateSummary,
        }, true)
      } else {
        const feedbackToken = e.feedbackToken ?? crypto.randomUUID()
        sent = await emailCourseCertificate({
          courseName: e.courseName ?? 'your course',
          student,
          courseHours: e.courseHours,
          certificateSummary: e.certificateSummary,
          completedAt,
          feedbackToken,
        }, true)
        if (!e.feedbackToken) await client.patch(e._id).set({ feedbackToken }).commit()
      }
      if (!sent) continue // still held; the daily cron tries again
      await client.patch(e._id).set({ certificateHeld: false, certificateSent: true }).commit()
      released++
    } catch (err) {
      console.error('Held certificate not sent, will retry:', e._id, err)
    }
  }
  return released
}
