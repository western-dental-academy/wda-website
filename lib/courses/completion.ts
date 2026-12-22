// Handles a finished course: marks the enrolment completed, emails the
// certificate of completion (with feedback link), completes the certificate
// bundle if this was its last course, and opens the next locked course.
// Used by the Moodle completion webhook and the daily course-unlock check.
import { createClient } from '@sanity/client'
import { Resend } from 'resend'
import { generateCompletionCertificate } from '@/lib/courses/completionCertificate'
import { unlockCourses } from '@/lib/courses/unlock'
import { completeBundleIfDone } from '@/lib/courses/bundleCompletion'
import { balanceOwingCents, getGoverningPlan } from '@/lib/courses/paymentPlan'
import { sendCertificateHeldEmail } from '@/lib/courses/planEmails'

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
  dataset:   process.env.NEXT_PUBLIC_SANITY_DATASET!,
  token:     process.env.SANITY_API_TOKEN!,
  apiVersion: '2024-01-01',
  useCdn: false,
})

const resend = new Resend(process.env.RESEND_API_KEY)

export type CompletionOutcome =
  | { outcome: 'notFound' }
  | { outcome: 'alreadyProcessed'; enrollmentId: string }
  | { outcome: 'completed'; enrollmentId: string }

export async function processCourseCompletion(moodleUserId: number, moodleCourseId: number): Promise<CompletionOutcome> {
  // Find the active or extended enrollment
  const enrollment = await client.fetch<{
    _id: string
    status: string
    completedAt?: string
    certificateSent: boolean
    certificateHeld?: boolean
    courseName: string
    student: { firstName: string; lastName: string; email: string }
    courseHours?: number
    certificateSummary?: string
    parentId?: string
  } | null>(
    `*[_type == "courseEnrollment" && !(_id in path("drafts.**"))
       && moodleUserId == $uid
       && course->moodleCourseId == $cid
       && status in ["active", "extended"]][0]{
      _id, status, completedAt, certificateSent, certificateHeld, courseName,
      student{ firstName, lastName, email },
      "courseHours": course->hours,
      "certificateSummary": course->certificateSummary,
      "parentId": parentEnrollment._ref
    }`,
    { uid: moodleUserId, cid: moodleCourseId }
  )

  if (!enrollment) {
    return { outcome: 'notFound' }
  }

  // Idempotent
  if (enrollment.completedAt && (enrollment.certificateSent || enrollment.certificateHeld)) {
    return { outcome: 'alreadyProcessed', enrollmentId: enrollment._id }
  }

  const completedAt    = new Date().toISOString()
  const feedbackToken  = crypto.randomUUID()

  // Pay in 3: while payments are still owing, the course is marked complete
  // but the certificate waits. It is emailed when the last payment is made.
  let governing: Awaited<ReturnType<typeof getGoverningPlan>> = null
  try {
    governing = await getGoverningPlan(enrollment._id)
  } catch (err) {
    console.error('Payment plan check error:', err)
  }
  const held = !!governing && balanceOwingCents(governing.plan) > 0

  const certificateSent = held ? false : await emailCourseCertificate({
    courseName:         enrollment.courseName,
    student:            enrollment.student,
    courseHours:        enrollment.courseHours,
    certificateSummary: enrollment.certificateSummary,
    completedAt,
    feedbackToken,
  })

  // Update enrollment
  await client.patch(enrollment._id).set({
    status:          'completed',
    completedAt,
    certificateSent,
    certificateHeld: held,
    feedbackToken,
  }).commit()

  if (held && governing && enrollment.student.email) {
    try {
      await sendCertificateHeldEmail({
        ownerId:    governing.ownerId,
        plan:       governing.plan,
        courseName: enrollment.courseName,
        firstName:  enrollment.student.firstName,
        email:      enrollment.student.email,
      })
    } catch (err) {
      console.error('Certificate on hold email error:', err)
    }
  }

  // Last course of a certificate: mark the certificate complete and email it
  if (enrollment.parentId) {
    try {
      await completeBundleIfDone(enrollment.parentId)
    } catch (err) {
      console.error('Bundle completion error:', err)
    }
  }

  // Staged certificates: open the next course if this one was its prerequisite
  try {
    await unlockCourses({ moodleUserId })
  } catch (err) {
    console.error('Course unlock after completion error:', err)
  }

  return { outcome: 'completed', enrollmentId: enrollment._id }
}

export interface CourseCertificateInput {
  courseName: string
  student: { firstName: string; lastName: string; email: string }
  courseHours?: number
  certificateSummary?: string
  completedAt: string
  feedbackToken: string
}

// Makes the Certificate of Completion PDF and emails it with the feedback
// link. Returns true when the PDF was made (the existing certificateSent rule).
// Also used to send a certificate that was held for a payment plan, with
// throwOnEmailError so it stays held (and is retried) if the email fails.
export async function emailCourseCertificate(e: CourseCertificateInput, throwOnEmailError = false): Promise<boolean> {
  const SITE_URL    = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://westerndentalacademy.com'
  const feedbackUrl = `${SITE_URL}/courses/feedback?token=${e.feedbackToken}`

  let pdfBuffer: Buffer | null = null
  try {
    pdfBuffer = await generateCompletionCertificate({
      firstName:   e.student.firstName,
      lastName:    e.student.lastName,
      courseName:  e.courseName,
      completedAt: e.completedAt,
      hours:       e.courseHours ?? 0,
      summary:     e.certificateSummary,
    })
  } catch (err) {
    console.error('Completion certificate generation error:', err)
  }

  if (pdfBuffer && e.student.email) {
    try {
      const { error } = await resend.emails.send({
        from: 'Western Dental Academy <info@westerndentalacademy.com>',
        to: e.student.email,
        subject: `Certificate of Completion — ${e.courseName}`,
        html: `
<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
  <div style="background-color:#0D3B6E;padding:28px 32px;">
    <h1 style="color:#ffffff;margin:0;font-size:20px;font-weight:700;">Certificate of Completion</h1>
    <p style="color:rgba(255,255,255,0.5);margin:8px 0 0;font-size:13px;">Western Dental Academy</p>
  </div>
  <div style="padding:32px;background:#ffffff;border:1px solid #e5e7eb;">
    <p style="color:#0D3B6E;font-size:15px;margin:0 0 16px;">Hi ${e.student.firstName},</p>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      Congratulations on completing <strong>${e.courseName}</strong>!
      Your Certificate of Completion is attached to this email.
      It shows the course hours, so please keep it for your continuing education records.
    </p>
    <p style="color:#374151;font-size:13px;line-height:1.6;margin:0 0 24px;">
      Questions? <a href="mailto:info@westerndentalacademy.com" style="color:#378ADD;">info@westerndentalacademy.com</a>
    </p>
    <div style="border-top:1px solid #e5e7eb;padding-top:24px;text-align:center;">
      <p style="color:#0D3B6E;font-size:15px;font-weight:700;margin:0 0 8px;">How was your experience?</p>
      <p style="color:#6b7280;font-size:13px;margin:0 0 20px;">Your feedback helps us improve our courses — it only takes 30 seconds.</p>
      <a
        href="${feedbackUrl}"
        style="display:inline-block;background-color:#E67E22;color:#ffffff;padding:12px 28px;border-radius:6px;font-size:14px;font-weight:700;text-decoration:none;"
      >
        Share Your Feedback →
      </a>
    </div>
  </div>
  <div style="padding:16px 32px;background:#F4F7F9;text-align:center;">
    <p style="color:#9ca3af;font-size:11px;margin:0;">Western Dental Academy — westerndentalacademy.com</p>
  </div>
</div>`,
        attachments: [
          {
            filename: `WDA-Certificate-${e.student.firstName}-${e.student.lastName}.pdf`,
            content: pdfBuffer,
          },
        ],
      })
      if (error) throw new Error(`${error.name}: ${error.message}`)
    } catch (err) {
      console.error('Completion email error:', err)
      if (throwOnEmailError) throw err
    }
  }

  return pdfBuffer != null
}
