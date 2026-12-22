import { instalmentPayUrl } from '@/lib/courses/paymentPlan'
import { auth, currentUser } from '@clerk/nextjs/server'
import { SignOutButton } from '@clerk/nextjs'
import { redirect } from 'next/navigation'
import { createClient } from '@sanity/client'
import Link from 'next/link'
import { type DateGroup, type WorkshopRegistration, type WorkshopWaitlistEntry } from '@/components/AdminWorkshopRegistrations'
import { type WorkshopDateItem } from '@/components/AdminWorkshopDates'
import { type Task } from '@/components/AdminTaskManager'
import { type FeedbackEntry, type QRFeedbackEntry } from '@/components/admin/AdminWorkshopFeedback'
import AdminTabs from '@/components/AdminTabs'
import { type DentalOfficeEntry, type OfficeReferralEntry } from '@/components/admin/AdminOfficeReferrals'
import { stripe } from '@/lib/stripe/client'
import {
  buildOutreachRows,
  OUTREACH_COURSE_ENROLLMENTS_QUERY,
  OUTREACH_OFFICES_QUERY,
  OUTREACH_WORKSHOP_REGS_QUERY,
  type ContestOffice,
  type ContestReferral,
} from '@/lib/offices/leaderboard'
import { getPolicyReport, isPolicyManager } from '@/lib/staff/policies'
import { getPolicyAckReport } from '@/lib/studentForms/policies'

const ADMIN_EMAILS = [
  'aiden@westerndentalacademy.com',
  'lance@westerndentalacademy.com',
  'ryan@westerndentalacademy.com',
  'jolene@westerndentalacademy.com',
  'alana@westerndentalacademy.com',
  'collette@westerndentalacademy.com',
  'amber@westerndentalacademy.com',
  'tammy@westerndentalacademy.com',
]

const FINANCIAL_EMAILS = [
  'aiden@westerndentalacademy.com',
  'lance@westerndentalacademy.com',
  'ryan@westerndentalacademy.com',
  'tammy@westerndentalacademy.com',
]

const SANITY_EMAILS = ['aiden@westerndentalacademy.com']

// Office outreach contest management (Marketing tab); other staff see the read-only leaderboard on /staff
const OUTREACH_MANAGERS = ['aiden@westerndentalacademy.com']

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
  dataset: process.env.NEXT_PUBLIC_SANITY_DATASET!,
  token: process.env.SANITY_API_TOKEN!,
  apiVersion: '2024-01-01',
  useCdn: false,
})

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const { tab } = await searchParams
  const { userId } = await auth()
  if (!userId) redirect('/sign-in')

  const user = await currentUser()
  const email = user?.emailAddresses[0]?.emailAddress ?? ''

  if (!ADMIN_EMAILS.includes(email)) {
    redirect('/')
  }

  const canViewFinancials = FINANCIAL_EMAILS.includes(email)
  const canViewSanity     = SANITY_EMAILS.includes(email)
  const canManageOutreach = OUTREACH_MANAGERS.includes(email)
  const policyReport = isPolicyManager(email) ? await getPolicyReport() : null
  const tutoringInquiries = await client.fetch(
    `*[_type == "tutoringInquiry" && !(_id in path("drafts.**"))] | order(submittedAt desc)[0...200]{
      _id, service, firstName, lastName, email, phone, school, stage, areas, details, format, availability,
      submittedAt, status, assignedTo, staffNotes, hours, amount, sessionDetails, paymentRequestedAt, paidAt
    }`,
  )

  // Student forms (extension / withdrawal) with live enrolment details, and
  // the student policy acknowledgement report (WDA Hub → Student Forms tab)
  const [studentForms, studentPolicyAcks] = await Promise.all([
    client.fetch(
      `*[_type == "studentFormRequest"] | order(submittedAt desc)[0...300]{
        ...,
        "files": files[]{ _key, fileId, filename, size },
        "currentStatus": *[_type == "courseEnrollment" && !(_id in path("drafts.**")) && _id == ^.enrollmentId][0].status,
        "currentExpiresAt": *[_type == "courseEnrollment" && !(_id in path("drafts.**")) && _id == ^.enrollmentId][0].accessExpiresAt,
        "hasInstantExtension": defined(*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && _id == ^.enrollmentId][0].extensionStripeSessionId),
        "extensionsApplied": *[_type == "studentFormRequest" && formType == "extension" && enrollmentId == ^.enrollmentId
          && defined(extensionAppliedAt) && _id != ^._id] | order(extensionAppliedAt asc){ "formId": _id, decidedAt, approvedEndDate }
      }`,
    ),
    getPolicyAckReport(),
  ])
  const currentUserName = [user?.firstName, user?.lastName].filter(Boolean).join(' ')

  const students = await client.fetch(
    `*[_type == "student" && !(_id in path("drafts.**"))] | order(applicationDate desc) {
      _id, firstName, lastName, email, phone, status, paymentStatus,
      applicationDate, acceptedDate, tuitionAmount, cohort, notes,
      moodleUserId, program->{ title },
      transcriptFile { asset->{ _id, url, originalFilename } }
    }`
  )

  const stats = {
    total: students.length,
    pending: students.filter((s: any) => s.status === 'pending').length,
    accepted: students.filter((s: any) => s.status === 'accepted').length,
    enrolled: students.filter((s: any) => s.status === 'enrolled').length,
    paid: students.filter((s: any) => s.paymentStatus === 'paid').length,
  }

  // Parse referral sources from notes
  const referralCounts: Record<string, number> = {}
  students.forEach((student: any) => {
    if (student.notes) {
      const match = student.notes.match(/Referral: (.+)/m)
      if (match) {
        const source = match[1].trim()
        referralCounts[source] = (referralCounts[source] ?? 0) + 1
      }
    }
  })

  const referralData = Object.entries(referralCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()

  const [announcements, programmes, workshopDates, workshopRegs, workshopWaitlist, staffTimeOff, rawTasks, clockEntries, pendingTimeOff, workshopFeedback, qrFeedback, giftCertificates, courseEnrollments, courseOfferings, dentalOffices, officeWorkshopRegs, officeCourseEnrollments, outreachOffices, outreachWorkshopRegs, outreachCourseEnrollments] = await Promise.all([
    client.fetch(
      `*[_type == "announcement" && !(_id in path("drafts.**")) && active == true] | order(publishedAt desc){
        _id, title, message, type, publishedAt, expiresAt,
        program->{ _id, title }
      }`
    ),
    client.fetch(
      `*[_type == "program" && !(_id in path("drafts.**"))] | order(title asc){ _id, title }`
    ),
    client.fetch(
      `*[_type == "workshopDate" && !(_id in path("drafts.**"))] | order(date asc){
        _id, date, active,
        offering->{ _id, title, category, capacity, hasVirtualOption, virtualPrice, price },
        "teamsWebinarId": coalesce(teamsWebinarId, offering->teamsWebinarId),
        "virtualRegistrantCount": count(*[_type == "workshopRegistration" && !(_id in path("drafts.**")) && workshopDateId == ^._id && deliveryMethod == "virtual"])
      }`
    ),
    client.fetch(
      `*[_type == "workshopRegistration" && !(_id in path("drafts.**"))] | order(registeredAt desc){
        _id, firstName, lastName, pronouns, mediaConsent, newsletterOptIn, newsletterInviteSentAt, email, workshop, registeredAt,
        stripePaymentStatus, checkedIn, checkedInAt, workshopDateId, certificateSent,
        deliveryMethod, dietaryRestrictions, referredByFirstName, referredByLastName, referredByEmail, referralRewardSent, referralRewardCode, feedbackToken, feedbackRating, feedbackEnjoyedMost,
        feedbackImprovement, feedbackWouldRecommend, feedbackSubmittedAt, feedbackShareConsent
      }`
    ),
    client.fetch(
      `*[_type == "workshopWaitlist" && !(_id in path("drafts.**"))] | order(joinedAt asc){
        _id, firstName, lastName, email, phone, workshopDateId, joinedAt, notified, notifiedAt
      }`
    ),
    client.fetch(
      `*[_type == "timeOffRequest" && !(_id in path("drafts.**")) && status == "approved"] | order(startDate asc){
        _id, type, startDate, endDate, halfDay, startTime, endTime,
        staffMember->{ fullName }
      }`
    ),
    client.fetch(
      `*[_type == "task" && !(_id in path("drafts.**"))] | order(dueDate asc, createdAt desc){
        _id, title, description, assignedTo, assignedBy,
        dueDate, priority, status, createdAt, completedAt
      }`
    ),
    client.fetch(
      `*[_type == "hoursLog" && !(_id in path("drafts.**")) && (clockIn >= $since || !defined(clockOut))] | order(clockIn desc)[0...100]{
        _id, clockIn, clockOut, notes,
        staffMember->{ _id, fullName }
      }`,
      { since: sevenDaysAgo }
    ),
    client.fetch(
      `*[_type == "timeOffRequest" && !(_id in path("drafts.**")) && status == "pending"] | order(submittedAt asc){
        _id, type, startDate, endDate, halfDay, reason, submittedAt,
        staffMember->{ _id, fullName, email }
      }`
    ),
    client.fetch(
      `*[_type == "workshopRegistration" && !(_id in path("drafts.**")) && defined(feedbackSubmittedAt)] | order(feedbackSubmittedAt desc){
        _id, firstName, lastName, workshop,
        feedbackRating, feedbackEnjoyedMost, feedbackImprovement,
        feedbackWouldRecommend, feedbackSubmittedAt, feedbackShareConsent
      }`
    ),
    client.fetch(
      `*[_type == "workshopFeedback" && !(_id in path("drafts.**"))] | order(submittedAt desc){
        _id, workshopDateId, workshopName, rating,
        enjoyedMost, improvement, wouldRecommend, submittedAt, feedbackShareConsent,
        respondentName, source, registrationId
      }`
    ),
    client.fetch(
      `*[_type == "giftCertificate" && !(_id in path("drafts.**"))] | order(purchasedAt desc){
        _id, code, amount, remainingBalance, recipientName, recipientEmail, senderName,
        status, purchasedAt, expiresAt, redeemedAt, redeemedBy, isAdminGenerated,
        generatedBy, generatedByName, percentOff, referredName
      }`
    ),
    client.fetch(
      `*[_type == "courseEnrollment" && !(_id in path("drafts.**"))] | order(enrolledAt desc){
        _id, courseName, status, enrolledAt, accessGrantedAt, accessExpiresAt,
        completedAt, certificateSent, moodleUserId, stripePaymentStatus,
        midpointReminderSentAt,
        feedbackRating, feedbackEnjoyedMost, feedbackImprovement,
        feedbackWouldRecommend, feedbackShareConsent, feedbackSubmittedAt,
        referredByFirstName, referredByLastName, referredByEmail, referralRewardSent, referralRewardCode,
        groupCodeText, groupCodePercent, discountDollars,
        paymentPlan, certificateHeld,
        student{ firstName, lastName, email, phone }
      }`
    ),
    client.fetch(
      `*[_type == "onlineCourse" && !(_id in path("drafts.**"))] | order(title asc){
        _id, title, price, extensionPrice, hours, accessDurationDays, moodleCourseId, active
      }`
    ),
    canManageOutreach ? client.fetch(
      `*[_type == "dentalOffice" && !(_id in path("drafts.**"))] | order(name asc){
        _id, name, city, email, website, visitedBy, visited
      }`
    ) : Promise.resolve([]),
    canManageOutreach ? client.fetch(
      `*[_type == "workshopRegistration" && !(_id in path("drafts.**")) && stripePaymentStatus == "paid"] | order(registeredAt desc){
        _id, "kind": "workshop", firstName, lastName, email, "item": workshop, registeredAt,
        "officeId": office._ref, officeOther, officeSource, dentalBackground
      }`
    ) : Promise.resolve([]),
    canManageOutreach ? client.fetch(
      `*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && stripePaymentStatus == "paid"] | order(enrolledAt desc){
        _id, "kind": "course", "firstName": student.firstName, "lastName": student.lastName,
        "email": student.email, "item": courseName, "registeredAt": enrolledAt,
        "officeId": office._ref, officeOther, officeSource
      }`
    ) : Promise.resolve([]),
    // Read-only contest standings for every Hub user (Staff tab) — no registrant details
    client.fetch(OUTREACH_OFFICES_QUERY),
    client.fetch(OUTREACH_WORKSHOP_REGS_QUERY),
    client.fetch(OUTREACH_COURSE_ENROLLMENTS_QUERY),
  ])

  const outreachRows = buildOutreachRows(
    outreachOffices as ContestOffice[],
    [...outreachWorkshopRegs, ...outreachCourseEnrollments] as ContestReferral[],
  )

  // Outreach leaderboard data — staff test registrations are left out
  const officeReferrals = ([...officeWorkshopRegs, ...officeCourseEnrollments] as OfficeReferralEntry[])
    .filter(r => !(r.email ?? '').toLowerCase().endsWith('@westerndentalacademy.com'))
  const tasks = rawTasks as Task[]

  // ── Revenue metrics (financial staff only) ─────────────────────────────────

  let totalRevenue     = 0
  let thisMonthRevenue = 0
  let outstandingBalance = 0
  let totalRefunded    = 0
  let thisMonthRefunded = 0

  if (canViewFinancials) {
    let succeededCharges: { amount: number; amount_refunded: number; created: number }[] = []
    try {
      const charges = await stripe.charges.list({ limit: 100 })
      succeededCharges = charges.data
        .filter((c) => c.status === 'succeeded')
        .map((c) => ({ amount: c.amount, amount_refunded: c.amount_refunded ?? 0, created: c.created }))
    } catch (err) {
      console.error('Stripe revenue fetch error:', err)
    }
    // Clover payments (recorded by the Clover webhook). Refunds made in the
    // Clover dashboard are not reflected here.
    try {
      const cloverPaid = await client.fetch<{ amountTotalCents: number; paidAt: string }[]>(
        `*[_type == "paymentCheckout" && !(_id in path("drafts.**")) && status == "paid"]{ amountTotalCents, paidAt }`,
      )
      succeededCharges.push(...cloverPaid.map(p => ({
        amount: p.amountTotalCents ?? 0,
        amount_refunded: 0,
        created: Math.floor(new Date(p.paidAt).getTime() / 1000),
      })))
    } catch (err) {
      console.error('Clover revenue fetch error:', err)
    }

    const startOfMonth = new Date(
      new Date().getFullYear(),
      new Date().getMonth(),
      1
    ).getTime() / 1000

    totalRevenue     = succeededCharges.reduce((sum, c) => sum + (c.amount - c.amount_refunded), 0) / 100
    thisMonthRevenue = succeededCharges
      .filter((c) => c.created >= startOfMonth)
      .reduce((sum, c) => sum + (c.amount - c.amount_refunded), 0) / 100
    totalRefunded    = succeededCharges.reduce((sum, c) => sum + c.amount_refunded, 0) / 100
    thisMonthRefunded = succeededCharges
      .filter((c) => c.created >= startOfMonth)
      .reduce((sum, c) => sum + c.amount_refunded, 0) / 100
    outstandingBalance = students
      .filter((s: any) =>
        (s.status === 'accepted' || s.status === 'enrolled') &&
        s.paymentStatus !== 'paid' &&
        s.tuitionAmount
      )
      .reduce((sum: number, s: any) => sum + (s.tuitionAmount as number), 0)
  }

  // Deduplicate registrations by _id — unpaid ghost docs from failed/retried checkouts
  // can leave multiple Sanity documents for the same person on the same date.
  const uniqueWorkshopRegs: WorkshopRegistration[] = Array.from(
    new Map((workshopRegs as WorkshopRegistration[]).map(r => [r._id, r])).values()
  )

  // Build DateGroup array for workshop registrations
  const dateGroups: DateGroup[] = (workshopDates as Array<{
    _id: string
    date: string
    active: boolean
    offering: { title: string; category: string; capacity: number } | null
  }>)
    .filter((d) => d.active !== false)
    .map((d) => ({
      dateId: d._id,
      workshop: d.offering?.title ?? '',
      date: d.date,
      capacity: d.offering?.capacity ?? 0,
      registrations: uniqueWorkshopRegs.filter((r) => r.workshopDateId === d._id),
      waitlist: (workshopWaitlist as WorkshopWaitlistEntry[]).filter((w) => w.workshopDateId === d._id),
    }))

  return (
    <main className="min-h-screen" style={{ backgroundColor: '#F4F7F9' }}>
      {/* Header */}
      <div style={{ backgroundColor: '#1E3560' }} className="px-4 sm:px-6 py-6 sm:py-10">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest mb-1" style={{ color: 'rgba(255,255,255,0.4)' }}>
              Admin Dashboard
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-white" style={{ fontFamily: 'var(--font-montserrat), sans-serif' }}>
              WDA Hub
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="https://learn.westerndentalacademy.com"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg px-4 py-2 text-sm font-semibold"
              style={{ backgroundColor: 'rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.8)' }}
            >
              Go to Moodle ↗
            </a>
            {canViewSanity && (
              <Link
                href="/studio/structure/students"
                className="rounded-lg px-4 py-2 text-sm font-semibold"
                style={{ backgroundColor: 'rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.8)' }}
              >
                Open Sanity Studio
              </Link>
            )}
            <SignOutButton signOutOptions={{ redirectUrl: '/sign-in' }}>
              <button
                className="rounded-lg px-4 py-2 text-sm font-semibold"
                style={{ backgroundColor: 'rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.8)' }}
              >
                Sign Out
              </button>
            </SignOutButton>
          </div>
        </div>
      </div>

      <AdminTabs
        stats={stats}
        tasks={tasks}
        currentUserEmail={email}
        staffTimeOff={staffTimeOff}
        workshopDates={workshopDates}
        students={students}
        announcements={announcements}
        programmes={programmes}
        referralData={referralData}
        canViewFinancials={canViewFinancials}
        workshopRegs={uniqueWorkshopRegs}
        workshopWaitlist={workshopWaitlist as WorkshopWaitlistEntry[]}
        dateGroups={dateGroups}
        totalRevenue={totalRevenue}
        thisMonthRevenue={thisMonthRevenue}
        outstandingBalance={outstandingBalance}
        totalRefunded={totalRefunded}
        thisMonthRefunded={thisMonthRefunded}
        clockEntries={clockEntries}
        pendingTimeOff={pendingTimeOff}
        workshopFeedback={workshopFeedback as FeedbackEntry[]}
        qrFeedback={qrFeedback as QRFeedbackEntry[]}
        giftCertificates={giftCertificates as any}
        courseEnrollments={(courseEnrollments as any[]).map(e => {
          // Pay in 3: a link staff can send if the learner lost the payment email
          const next = e.paymentPlan?.instalments?.find((i: { status: string }) => i.status !== 'paid')
          if (!next || e.stripePaymentStatus !== 'paid') return e
          try { return { ...e, planPayUrl: instalmentPayUrl(e._id, next.number) } } catch { return e }
        }) as any}
        courseOfferings={courseOfferings as any}
        dentalOffices={dentalOffices as DentalOfficeEntry[]}
        officeReferrals={officeReferrals}
        outreachRows={outreachRows}
        tutoringInquiries={tutoringInquiries}
        studentForms={studentForms}
        studentPolicyAcks={studentPolicyAcks}
        currentUserName={currentUserName}
        policyReport={policyReport}
        initialTab={typeof tab === 'string' ? tab : undefined}
      />
    </main>
  )
}