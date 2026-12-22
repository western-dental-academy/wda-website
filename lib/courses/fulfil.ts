// Online course purchase fulfilment: Moodle enrolment, enrolment record,
// referral reward and confirmation email. Shared by /courses/success and the
// payment webhooks. Safe to call more than once.
import { createClient } from '@sanity/client'
import { Resend } from 'resend'
import { getOrCreateMoodleUser, enrollUserInCourse } from '@/lib/moodle'
import { rewardReferrer } from '@/lib/referrals'
import { redeemGroupCode } from '@/lib/groupCodes'
import type { CheckoutSession } from '@/lib/payments/checkout'
import { pdRefundPolicyEmailHtml } from '@/lib/courses/refundPolicy'
import { markInstalmentPaid, scheduleEmailHtml, type PaymentPlan } from '@/lib/courses/paymentPlan'

const resend = new Resend(process.env.RESEND_API_KEY)

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
  dataset:   process.env.NEXT_PUBLIC_SANITY_DATASET!,
  token:     process.env.SANITY_API_TOKEN!,
  apiVersion: '2024-01-01',
  useCdn: false,
})

export interface CourseFulfilment {
  accessExpiresAt: string
  studentFirstName: string
  courseName: string
  /** Certificate bundle (course with includedCourses) */
  isBundle: boolean
}

interface BundleItem {
  courseId: string
  title?: string
  moodleCourseId?: number
  unlockAfterId?: string
}

// Creates the per-course enrolments for a bundle purchase. Courses without a
// prerequisite are enrolled in Moodle now; the rest start "locked" and are
// opened by lib/courses/unlock.ts. Deterministic ids keep this idempotent.
async function createBundleEnrollments(
  parentId: string,
  items: BundleItem[],
  moodleUserId: number | null,
  now: Date,
  expiry: Date
) {
  const parent = await client.fetch<{ student?: Record<string, unknown> } | null>(
    `*[_id == $id][0]{ student }`,
    { id: parentId }
  )

  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    const locked = Boolean(item.unlockAfterId)
    let enrolled = false
    if (!locked && moodleUserId != null && item.moodleCourseId) {
      try {
        await enrollUserInCourse(moodleUserId, item.moodleCourseId, expiry)
        enrolled = true
      } catch (err) {
        console.error('Moodle bundle enrolment error:', item.title, err)
      }
    }

    await client.createIfNotExists({
      _id: `${parentId}-course-${i + 1}`,
      _type: 'courseEnrollment',
      student: parent?.student,
      course: { _type: 'reference', _ref: item.courseId },
      courseName: item.title,
      parentEnrollment: { _type: 'reference', _ref: parentId },
      ...(item.unlockAfterId ? { unlockAfterCourse: { _type: 'reference', _ref: item.unlockAfterId } } : {}),
      ...(moodleUserId != null ? { moodleUserId } : {}),
      // Not 'paid': the parent enrolment carries the payment, so revenue counts stay right
      stripePaymentStatus: 'included',
      status: locked ? 'locked' : 'active',
      enrolledAt: now.toISOString(),
      ...(enrolled ? { accessGrantedAt: now.toISOString() } : {}),
      accessExpiresAt: expiry.toISOString(),
    })
  }
}

export async function fulfilCourseCheckout(session: CheckoutSession): Promise<CourseFulfilment | null> {
  if (!session.paid) return null

  const m = session.metadata ?? {}
  const enrollmentId       = m.enrollmentId       ?? ''
  const moodleCourseId     = parseInt(m.moodleCourseId ?? '0', 10)
  const accessDurationDays = parseInt(m.accessDurationDays ?? '365', 10)
  const courseName         = m.courseName         ?? 'Online Course'
  const studentEmail       = m.studentEmail       ?? (session.customerEmail ?? '')
  const studentFirstName   = m.studentFirstName   ?? ''
  const studentLastName    = m.studentLastName    ?? ''

  if (!enrollmentId) return null

  // Check if already processed (idempotent). Whatever the enrolment's status is
  // now (extended, suspended, expired, completed), access is only granted once,
  // so reopening the confirmation page can't restore or reset it.
  const existing = await client.fetch<{ accessGrantedAt?: string; accessExpiresAt?: string } | null>(
    `*[_id == $id][0]{ accessGrantedAt, accessExpiresAt }`,
    { id: enrollmentId }
  )

  let accessExpiresAt: string

  if (existing?.accessGrantedAt && existing.accessExpiresAt) {
    accessExpiresAt = existing.accessExpiresAt
  } else {
    // Grant access
    const now = new Date()
    const expiry = new Date(now.getTime() + accessDurationDays * 24 * 60 * 60 * 1000)
    accessExpiresAt = expiry.toISOString()

    // Certificate / program bundle: one enrolment per included course
    const bundle = (await client.fetch<BundleItem[] | null>(
      `*[_id == $id][0].course->includedCourses[]{
        "courseId": course._ref,
        "title": course->title,
        "moodleCourseId": course->moodleCourseId,
        "unlockAfterId": unlockAfter._ref
      }`,
      { id: enrollmentId }
    )) ?? []

    // Moodle enrollment
    let moodleUserId: number | null = null
    let moodleUsername: string | null = null
    try {
      const moodleUser = await getOrCreateMoodleUser(studentEmail, studentFirstName, studentLastName)
      moodleUserId = moodleUser.id
      moodleUsername = moodleUser.username
      if (bundle.length === 0) await enrollUserInCourse(moodleUserId, moodleCourseId, expiry)
    } catch (err) {
      console.error('Moodle enrollment error:', err)
    }

    if (bundle.length > 0) {
      await createBundleEnrollments(enrollmentId, bundle, moodleUserId, now, expiry)
    }

    // Update Sanity enrollment
    await client.patch(enrollmentId).set({
      stripeSessionId:     session.id,
      stripePaymentStatus: 'paid',
      ...(session.id.startsWith('gift-')
        ? { paymentProvider: 'gift-certificate' }
        : session.provider === 'clover' ? { paymentProvider: 'clover', cloverPaymentId: session.paymentRef } : {}),
      status:              'active',
      accessGrantedAt:     now.toISOString(),
      accessExpiresAt:     accessExpiresAt,
      ...(moodleUserId != null ? { moodleUserId } : {}),
    }).commit()

    // Pay in 3: this checkout was the first payment
    let plan: PaymentPlan | null = null
    if (m.paymentPlan === '1') {
      try {
        plan = await markInstalmentPaid(enrollmentId, 1, session.id)
      } catch (err) {
        console.error('Payment plan update error:', err)
      }
    }

    await rewardReferrer(enrollmentId)

    // Mark a referral code used at checkout as redeemed
    if (m.referralCertId) {
      try {
        await client.patch(m.referralCertId)
          .set({ status: 'redeemed', redeemedAt: now.toISOString(), redeemedBy: studentEmail })
          .setIfMissing({ partialRedemptions: [] })
          .append('partialRedemptions', [{
            _key: `course-${now.getTime()}`,
            redeemedAt: now.toISOString(),
            redeemedBy: studentEmail,
            amountUsed: Number(m.referralDiscountDollars ?? 0),
            remainingAfter: 0,
            workshopName: courseName,
          }])
          .commit()
      } catch (err) {
        console.error('Referral code redemption error:', err)
      }
    }

    // Count one use of an office group code used at checkout
    if (m.groupCodeId) {
      try {
        await redeemGroupCode({
          groupCodeId: m.groupCodeId,
          enrollmentId,
          email: studentEmail,
          courseName,
          discountDollars: Number(m.groupDiscountDollars ?? 0),
        })
      } catch (err) {
        console.error('Group code redemption error:', err)
      }
    }

    // Take the amount used off a dollar gift certificate used at checkout
    if (m.giftCertId) {
      try {
        const remaining = Math.max(0, Number(m.giftNewRemainingBalance ?? 0))
        await client.patch(m.giftCertId)
          .set({
            remainingBalance: remaining,
            status: remaining === 0 ? 'redeemed' : 'active',
            ...(remaining === 0 ? { redeemedAt: now.toISOString(), redeemedBy: studentEmail } : {}),
          })
          .setIfMissing({ partialRedemptions: [] })
          .append('partialRedemptions', [{
            _key: `course-${now.getTime()}`,
            redeemedAt: now.toISOString(),
            redeemedBy: studentEmail,
            amountUsed: Number(m.giftDiscountDollars ?? 0),
            remainingAfter: remaining,
            workshopName: courseName,
          }])
          .commit()
      } catch (err) {
        console.error('Gift certificate redemption error:', err)
      }
    }

    // Send confirmation email
    const expiryFormatted = new Date(accessExpiresAt).toLocaleDateString('en-CA', {
      year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Regina',
    })

    const titleOf = (id?: string) => bundle.find(b => b.courseId === id)?.title ?? 'the previous course'
    const bundleHtml = bundle.length === 0 ? '' : `
    <div style="background:#F4F7F9;border-radius:8px;padding:20px 24px;margin:0 0 20px;">
      <p style="margin:0 0 8px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;color:rgba(13,59,110,0.5);">Your Courses</p>
      <ul style="margin:0;padding-left:18px;color:#374151;font-size:14px;line-height:1.8;">
        ${bundle.map(b => b.unlockAfterId
          ? `<li><strong>${b.title ?? 'Course'}</strong>: unlocks when you complete ${titleOf(b.unlockAfterId)}</li>`
          : `<li><strong>${b.title ?? 'Course'}</strong>: open now</li>`).join('')}
      </ul>
      <p style="margin:8px 0 0;color:#6b7280;font-size:13px;line-height:1.6;">We'll email you each time a new course opens.</p>
    </div>`

    try {
      await resend.emails.send({
        from: 'Western Dental Academy <info@westerndentalacademy.com>',
        to: studentEmail,
        subject: `You're enrolled — ${courseName}`,
        html: `
<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
  <div style="background-color:#0D3B6E;padding:28px 32px;">
    <h1 style="color:#ffffff;margin:0;font-size:20px;font-weight:700;">Course Enrolment Confirmed</h1>
    <p style="color:rgba(255,255,255,0.5);margin:8px 0 0;font-size:13px;">Western Dental Academy</p>
  </div>
  <div style="padding:32px;background:#ffffff;border:1px solid #e5e7eb;">
    <p style="color:#0D3B6E;font-size:15px;margin:0 0 16px;">Hi ${studentFirstName},</p>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      You are now enrolled in <strong>${courseName}</strong>. Your access is valid until <strong>${expiryFormatted}</strong>.
    </p>
    <div style="background:#F4F7F9;border-radius:8px;padding:20px 24px;margin:0 0 20px;">
      <p style="margin:0 0 8px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;color:rgba(13,59,110,0.5);">Step 1: Log in to your course (Moodle)</p>
      <ol style="margin:0;padding-left:18px;color:#374151;font-size:14px;line-height:1.8;">
        <li>Watch for a separate email from <strong>Western Dental Academy (Moodle)</strong> about setting your password. It usually arrives within a few minutes. Check your junk or spam folder if you don't see it.</li>
        <li>Click the link in that email and choose your password. The link expires after a short time. If it has expired, go to <a href="https://learn.westerndentalacademy.com/login/forgot_password.php" style="color:#378ADD;">learn.westerndentalacademy.com</a> and click <strong>Lost password?</strong> to get a new one.</li>
        <li>Log in at <a href="https://learn.westerndentalacademy.com" style="color:#378ADD;">learn.westerndentalacademy.com</a> with ${moodleUsername ? `your username <strong>${moodleUsername}</strong>` : 'the username shown in that email'} and your new password.</li>
        <li>Open <strong>${bundle.length > 0 ? (bundle.find(b => !b.unlockAfterId)?.title ?? courseName) : courseName}</strong> under My courses to begin.</li>
      </ol>
    </div>
    <div style="background:#F4F7F9;border-radius:8px;padding:20px 24px;margin:0 0 20px;">
      <p style="margin:0 0 8px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;color:rgba(13,59,110,0.5);">Step 2: Set up your WDA student portal</p>
      <p style="margin:0 0 8px;color:#374151;font-size:14px;line-height:1.6;">Your student portal is where you see your courses and access dates, request an extension, and review and acknowledge WDA's student policies, including the Academic Integrity Policy (please acknowledge it within 7 days). It has its own login, separate from Moodle.</p>
      <ol style="margin:0;padding-left:18px;color:#374151;font-size:14px;line-height:1.8;">
        <li>Go to <a href="https://westerndentalacademy.com/sign-up" style="color:#378ADD;">westerndentalacademy.com/sign-up</a></li>
        <li>Create your account with this same email address: <strong>${studentEmail}</strong>. Using the same email is how we match your courses to your portal.</li>
        <li>Enter the verification code we email you, then go to <a href="https://westerndentalacademy.com/portal" style="color:#378ADD;">westerndentalacademy.com/portal</a>. Your course is listed there.</li>
        <li>Next time, just sign in at the same address.</li>
      </ol>
    </div>${bundleHtml}${plan ? scheduleEmailHtml(plan) : ''}${pdRefundPolicyEmailHtml()}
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
      console.error('Course confirmation email error:', err)
    }
  }

  const includedCount = await client.fetch<number | null>(
    `count(*[_id == $id][0].course->includedCourses)`,
    { id: enrollmentId }
  )

  return { accessExpiresAt, studentFirstName, courseName, isBundle: (includedCount ?? 0) > 0 }
}
