// When the last course in a certificate bundle is completed, mark the bundle
// (certificate) enrolment complete and email the overall certificate.
// Called from the Moodle completion webhook. Safe to call more than once.
import { createClient } from '@sanity/client'
import { Resend } from 'resend'
import { generateCompletionCertificate } from '@/lib/courses/completionCertificate'
import { hasBalanceOwing } from '@/lib/courses/paymentPlan'

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
  dataset:   process.env.NEXT_PUBLIC_SANITY_DATASET!,
  token:     process.env.SANITY_API_TOKEN!,
  apiVersion: '2024-01-01',
  useCdn: false,
})

const resend = new Resend(process.env.RESEND_API_KEY)

export async function completeBundleIfDone(parentId: string): Promise<boolean> {
  const parent = await client.fetch<{
    _id: string
    status?: string
    completedAt?: string
    courseName?: string
    student?: { firstName?: string; lastName?: string; email?: string }
    bundleHours?: number
    summary?: string
    childTotal: number
    childDone: number
    childHours: number
  } | null>(
    `*[_id == $id][0]{
      _id, status, completedAt, courseName, student,
      "bundleHours": course->hours,
      "summary": course->certificateSummary,
      "childTotal": count(*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && parentEnrollment._ref == ^._id]),
      "childDone":  count(*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && parentEnrollment._ref == ^._id && status == "completed"]),
      "childHours": math::sum(*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && parentEnrollment._ref == ^._id].course->hours)
    }`,
    { id: parentId }
  )

  if (!parent || parent.completedAt) return false
  if (parent.childTotal === 0 || parent.childDone < parent.childTotal) return false

  const completedAt = new Date().toISOString()
  const hours = parent.bundleHours ?? parent.childHours ?? 0
  const firstName = parent.student?.firstName ?? ''
  const lastName  = parent.student?.lastName ?? ''
  const name = parent.courseName ?? 'Certificate'

  // Pay in 3: the certificate waits until the last payment is made
  let held = false
  try {
    held = await hasBalanceOwing(parent._id)
  } catch (err) {
    console.error('Payment plan check error:', err)
  }

  const sent = held ? false : await emailBundleCertificate({
    firstName, lastName, email: parent.student?.email, name, completedAt, hours, summary: parent.summary,
  })

  await client.patch(parent._id).set({
    status: 'completed',
    completedAt,
    certificateSent: sent,
    certificateHeld: held,
  }).commit()

  return true
}

export interface BundleCertificateInput {
  firstName: string
  lastName: string
  email?: string
  name: string
  completedAt: string
  hours: number
  summary?: string
}

// Makes the certificate PDF and emails it. Returns true when the PDF was made.
// Also used to send a certificate that was held for a payment plan, with
// throwOnEmailError so it stays held (and is retried) if the email fails.
export async function emailBundleCertificate(b: BundleCertificateInput, throwOnEmailError = false): Promise<boolean> {
  let pdf: Buffer | null = null
  try {
    pdf = await generateCompletionCertificate({
      firstName: b.firstName, lastName: b.lastName, courseName: b.name, completedAt: b.completedAt, hours: b.hours, summary: b.summary,
    })
  } catch (err) {
    console.error('Bundle certificate generation error:', err)
  }

  if (pdf && b.email) {
    await resend.emails.send({
      from: 'Western Dental Academy <info@westerndentalacademy.com>',
      to: b.email,
      subject: `Congratulations! You've completed ${b.name}`,
      html: `
<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
  <div style="background-color:#0D3B6E;padding:28px 32px;">
    <h1 style="color:#ffffff;margin:0;font-size:20px;font-weight:700;">Certificate Complete</h1>
    <p style="color:rgba(255,255,255,0.5);margin:8px 0 0;font-size:13px;">Western Dental Academy</p>
  </div>
  <div style="padding:32px;background:#ffffff;border:1px solid #e5e7eb;">
    <p style="color:#0D3B6E;font-size:15px;margin:0 0 16px;">Hi ${b.firstName || 'there'},</p>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      Congratulations! You have completed every course in <strong>${b.name}</strong>.
      Your certificate is attached to this email.
    </p>
    <p style="color:#374151;font-size:13px;line-height:1.6;margin:0;">
      Questions? <a href="mailto:info@westerndentalacademy.com" style="color:#378ADD;">info@westerndentalacademy.com</a>
    </p>
  </div>
  <div style="padding:16px 32px;background:#F4F7F9;text-align:center;">
    <p style="color:#9ca3af;font-size:11px;margin:0;">Western Dental Academy — westerndentalacademy.com</p>
  </div>
</div>`,
      attachments: [{
        filename: `WDA-Certificate-${b.firstName}-${b.lastName}.pdf`,
        content: pdf,
      }],
    }).then(({ error }) => {
      if (error) throw new Error(`${error.name}: ${error.message}`)
    }).catch(err => {
      console.error('Bundle certificate email error:', err)
      if (throwOnEmailError) throw err
    })
  }

  return pdf != null
}
