// Handles a finished course: marks the enrolment completed, emails the
// certificate of completion (with feedback link), completes the certificate
// bundle if this was its last course, and opens the next locked course.
// Used by the Moodle completion webhook and the daily course-unlock check.
import { createClient } from '@sanity/client'
import { Resend } from 'resend'
import { generateCompletionCertificate } from '@/lib/courses/completionCertificate'
import { unlockCourses } from '@/lib/courses/unlock'
import { completeBundleIfDone } from '@/lib/courses/bundleCompletion'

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
      _id, status, completedAt, certificateSent, courseName,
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
  if (enrollment.completedAt && enrollment.certificateSent) {
    return { outcome: 'alreadyProcessed', enrollmentId: enrollment._id }
  }

  const completedAt    = new Date().toISOString()
  const hours          = enrollment.courseHours ?? 0
  const feedbackToken  = crypto.randomUUID()
  const SITE_URL       = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://westerndentalacademy.com'
  const feedbackUrl    = `${SITE_URL}/courses/feedback?token=${feedbackToken}`

  // Generate certificate PDF
  let pdfBuffer: Buffer | null = null
  try {
    pdfBuffer = await generateCompletionCertificate({
      firstName:   enrollment.student.firstName,
      lastName:    enrollment.student.lastName,
      courseName:  enrollment.courseName,
      completedAt,
      hours,
      summary:     enrollment.certificateSummary,
    })
  } catch (err) {
    console.error('Completion certificate generation error:', err)
  }

  // Update enrollment
  await client.patch(enrollment._id).set({
    status:          'completed',
    completedAt,
    certificateSent: pdfBuffer != null,
    feedbackToken,
  }).commit()

  // Email certificate
  if (pdfBuffer && enrollment.student.email) {
    try {
      await resend.emails.send({
        from: 'Western Dental Academy <info@westerndentalacademy.com>',
        to: enrollment.student.email,
        subject: `Certificate of Completion — ${enrollment.courseName}`,
        html: `
<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
  <div style="background-color:#0D3B6E;padding:28px 32px;">
    <h1 style="color:#ffffff;margin:0;font-size:20px;font-weight:700;">Certificate of Completion</h1>
    <p style="color:rgba(255,255,255,0.5);margin:8px 0 0;font-size:13px;">Western Dental Academy</p>
  </div>
  <div style="padding:32px;background:#ffffff;border:1px solid #e5e7eb;">
    <p style="color:#0D3B6E;font-size:15px;margin:0 0 16px;">Hi ${enrollment.student.firstName},</p>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      Congratulations on completing <strong>${enrollment.courseName}</strong>!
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
            filename: `WDA-Certificate-${enrollment.student.firstName}-${enrollment.student.lastName}.pdf`,
            content: pdfBuffer,
          },
        ],
      })
    } catch (err) {
      console.error('Completion email error:', err)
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
