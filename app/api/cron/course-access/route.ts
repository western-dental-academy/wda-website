import { extensionDaysFor, extensionFee, fmtMoney } from '@/lib/studentForms/shared'
import { NextRequest } from 'next/server'
import { createClient } from '@sanity/client'
import { Resend } from 'resend'
import { suspendUserEnrollment } from '@/lib/moodle'

export const dynamic = 'force-dynamic'

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
  dataset:   process.env.NEXT_PUBLIC_SANITY_DATASET!,
  token:     process.env.SANITY_API_TOKEN!,
  apiVersion: '2024-01-01',
  useCdn: false,
})

const resend = new Resend(process.env.RESEND_API_KEY)

interface Enrollment {
  _id: string
  status: string
  enrolledAt?: string
  accessExpiresAt: string
  moodleUserId?: number
  moodleCourseId?: number
  courseName?: string
  studentEmail?: string
  studentFirstName?: string
  lastReminderSentAt?: string
  midpointReminderSentAt?: string
  coursePrice?: number
  accessDurationDays?: number
  // Course enrolment inside a certificate bundle: the bundle's own enrolment
  // sends the reminder and expiry emails, so these stay quiet
  isBundleCourse?: boolean
  // A certificate bundle: the PD extension offer doesn't apply
  isCertificate?: boolean
}

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get('Authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const now = new Date()
  const sevenDaysOut = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)

  // Fetch all active/extended enrollments
  const enrollments = await client.fetch<Enrollment[]>(
    `*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && status in ["active", "extended"]]{
      _id, status, enrolledAt, accessExpiresAt, moodleUserId, lastReminderSentAt, midpointReminderSentAt,
      "moodleCourseId": course->moodleCourseId,
      "courseName": courseName,
      "studentEmail": student.email,
      "studentFirstName": student.firstName,
      "coursePrice": course->price,
      "accessDurationDays": course->accessDurationDays,
      "isBundleCourse": defined(parentEnrollment),
      "isCertificate": count(coalesce(course->includedCourses, [])) > 0
    }`
  )

  const expired: string[]            = []
  const reminded: string[]           = []
  const midpointReminded: string[]   = []
  const errors: string[]             = []

  for (const enrollment of enrollments) {
    if (!enrollment.accessExpiresAt) continue
    const expiresAt = new Date(enrollment.accessExpiresAt)

    if (expiresAt <= now) {
      // Suspend Moodle access
      try {
        if (enrollment.moodleUserId && enrollment.moodleCourseId) {
          await suspendUserEnrollment(enrollment.moodleUserId, enrollment.moodleCourseId)
        }
        await client.patch(enrollment._id).set({ status: 'expired' }).commit()
        expired.push(enrollment._id)

        // Send expiry notification
        if (enrollment.studentEmail && !enrollment.isBundleCourse) {
          await resend.emails.send({
            from: 'Western Dental Academy <info@westerndentalacademy.com>',
            to: enrollment.studentEmail,
            subject: `Your access to ${enrollment.courseName ?? 'your course'} has expired`,
            html: `
<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
  <div style="background-color:#0D3B6E;padding:28px 32px;">
    <h1 style="color:#ffffff;margin:0;font-size:20px;font-weight:700;">Course Access Expired</h1>
    <p style="color:rgba(255,255,255,0.5);margin:8px 0 0;font-size:13px;">Western Dental Academy</p>
  </div>
  <div style="padding:32px;background:#ffffff;border:1px solid #e5e7eb;">
    <p style="color:#0D3B6E;font-size:15px;margin:0 0 16px;">Hi ${enrollment.studentFirstName ?? 'there'},</p>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      Your access to <strong>${enrollment.courseName ?? 'your course'}</strong> has expired.
      ${enrollment.isCertificate
        ? `If you need more time, please contact us at 587-269-1644 or info@westerndentalacademy.com.`
        : `If you need more time, you can send a Course Extension Request from your student portal.
      Sign in (or create your account) with this email address, then choose <strong>Request extension</strong> on your course.`}
    </p>
    <div style="text-align:center;margin:24px 0;">
      <a href="https://westerndentalacademy.com/portal"
         style="display:inline-block;background-color:#E67E22;color:#ffffff;padding:12px 24px;border-radius:6px;font-size:14px;font-weight:bold;text-decoration:none;">
        Open My Student Portal
      </a>
    </div>
  </div>
  <div style="padding:16px 32px;background:#F4F7F9;text-align:center;">
    <p style="color:#9ca3af;font-size:11px;margin:0;">Western Dental Academy — westerndentalacademy.com</p>
  </div>
</div>`,
          }).catch(() => {})
        }
      } catch (err) {
        errors.push(`${enrollment._id}: ${String(err)}`)
      }
    } else if (!enrollment.midpointReminderSentAt && enrollment.enrolledAt && !enrollment.isBundleCourse
      && now >= new Date((new Date(enrollment.enrolledAt).getTime() + expiresAt.getTime()) / 2)) {
      // Midpoint reminder — send once at the halfway point of the access period
      const midpoint   = new Date((new Date(enrollment.enrolledAt).getTime() + expiresAt.getTime()) / 2)
      if (now >= midpoint && enrollment.studentEmail) {
        const expiryDisplay = expiresAt.toLocaleDateString('en-CA', {
          weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Regina',
        })
        const daysLeft = Math.round((expiresAt.getTime() - now.getTime()) / (24 * 60 * 60 * 1000))
        const extFee  = extensionFee(enrollment.coursePrice)
        const extDays = extensionDaysFor(enrollment.accessDurationDays)
        const extensionPriceLine = extFee > 0 && !enrollment.isCertificate
          ? `<p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
              If you need more time, you can extend your access for an additional ${extDays} days for <strong>${fmtMoney(extFee)}</strong> (15% of the course cost).
             </p>
             <div style="text-align:center;margin:0 0 24px;">
               <a href="https://westerndentalacademy.com/api/courses/extend-redirect?enrollmentId=${enrollment._id}"
                  style="display:inline-block;background-color:#E67E22;color:#ffffff;padding:12px 24px;border-radius:6px;font-size:14px;font-weight:bold;text-decoration:none;">
                 Extend My Access →
               </a>
             </div>`
          : ''
        try {
          await resend.emails.send({
            from: 'Western Dental Academy <info@westerndentalacademy.com>',
            to: enrollment.studentEmail,
            subject: `Halfway there! Your ${enrollment.courseName ?? 'course'} access expires in about ${daysLeft} days`,
            html: `
<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
  <div style="background-color:#0D3B6E;padding:28px 32px;">
    <h1 style="color:#ffffff;margin:0;font-size:20px;font-weight:700;">Course Access Reminder</h1>
    <p style="color:rgba(255,255,255,0.5);margin:8px 0 0;font-size:13px;">Western Dental Academy</p>
  </div>
  <div style="padding:32px;background:#ffffff;border:1px solid #e5e7eb;">
    <p style="color:#0D3B6E;font-size:15px;margin:0 0 16px;">Hi ${enrollment.studentFirstName ?? 'there'},</p>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      Just a friendly reminder that you're halfway through your access period for
      <strong>${enrollment.courseName ?? 'your course'}</strong>.
    </p>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      Your access expires on <strong>${expiryDisplay}</strong> — that's about ${daysLeft} days away.
    </p>
    ${extensionPriceLine}
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      If you're on track to finish before your access expires, keep up the great work!
    </p>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">You can access your course anytime at:</p>
    <div style="text-align:center;margin:0 0 8px;">
      <a href="https://learn.westerndentalacademy.com"
         style="display:inline-block;background-color:#0D3B6E;color:#ffffff;padding:12px 24px;border-radius:6px;font-size:14px;font-weight:bold;text-decoration:none;">
        Go to Course →
      </a>
    </div>
  </div>
  <div style="padding:16px 32px;background:#F4F7F9;text-align:center;">
    <p style="color:#9ca3af;font-size:11px;margin:0;">Western Dental Academy — westerndentalacademy.com</p>
  </div>
</div>`,
          })
          await client.patch(enrollment._id).set({ midpointReminderSentAt: now.toISOString() }).commit()
          midpointReminded.push(enrollment._id)
        } catch (err) {
          console.error(`Midpoint reminder failed for ${enrollment._id}:`, err)
          errors.push(`midpoint-${enrollment._id}: ${String(err)}`)
        }
      }
    } else if (expiresAt <= sevenDaysOut) {
      // 7-day reminder — only send once
      const alreadySent = enrollment.lastReminderSentAt
        ? new Date(enrollment.lastReminderSentAt) > new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000)
        : false

      if (!alreadySent && enrollment.studentEmail && !enrollment.isBundleCourse) {
        const expiryDisplay = expiresAt.toLocaleDateString('en-CA', {
          year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Regina',
        })
        try {
          await resend.emails.send({
            from: 'Western Dental Academy <info@westerndentalacademy.com>',
            to: enrollment.studentEmail,
            subject: `Your access to ${enrollment.courseName ?? 'your course'} expires soon`,
            html: `
<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
  <div style="background-color:#0D3B6E;padding:28px 32px;">
    <h1 style="color:#ffffff;margin:0;font-size:20px;font-weight:700;">Course Access Expiring Soon</h1>
    <p style="color:rgba(255,255,255,0.5);margin:8px 0 0;font-size:13px;">Western Dental Academy</p>
  </div>
  <div style="padding:32px;background:#ffffff;border:1px solid #e5e7eb;">
    <p style="color:#0D3B6E;font-size:15px;margin:0 0 16px;">Hi ${enrollment.studentFirstName ?? 'there'},</p>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      Your access to <strong>${enrollment.courseName ?? 'your course'}</strong> expires on <strong>${expiryDisplay}</strong>.
      Don&rsquo;t forget to complete the course before your access ends.
    </p>
    <div style="text-align:center;margin:24px 0;">
      <a href="https://learn.westerndentalacademy.com"
         style="display:inline-block;background-color:#0D3B6E;color:#ffffff;padding:12px 24px;border-radius:6px;font-size:14px;font-weight:bold;text-decoration:none;">
        Continue Course →
      </a>
    </div>
  </div>
  <div style="padding:16px 32px;background:#F4F7F9;text-align:center;">
    <p style="color:#9ca3af;font-size:11px;margin:0;">Western Dental Academy — westerndentalacademy.com</p>
  </div>
</div>`,
          })
          await client.patch(enrollment._id).set({ lastReminderSentAt: now.toISOString() }).commit()
          reminded.push(enrollment._id)
        } catch (err) {
          errors.push(`reminder-${enrollment._id}: ${String(err)}`)
        }
      }
    }
  }

  return Response.json({
    suspended: expired.length,
    expiryReminders: reminded.length,
    midpointReminders: midpointReminded.length,
    errors,
    checkedAt: now.toISOString(),
  })
}
