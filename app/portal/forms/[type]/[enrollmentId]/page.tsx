import { currentUser } from '@clerk/nextjs/server'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import type { Metadata } from 'next'
import StudentFormClient from '@/components/portal/StudentFormClient'
import { extensionHistory, formBlocker, getLearnerCourse, learnerSummary, verifiedEmails } from '@/lib/studentForms/server'
import { FORM_TITLES, extensionEndDate, fmtDay, todayInAlberta, type StudentFormType } from '@/lib/studentForms/shared'

export const metadata: Metadata = { title: 'Student Form', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="min-h-screen" style={{ backgroundColor: '#F4F7F9' }}>
      <div style={{ backgroundColor: '#1E3560' }} className="px-6 py-10">
        <div className="max-w-3xl mx-auto">
          <Link href="/portal" className="text-xs font-semibold" style={{ color: 'rgba(255,255,255,0.6)' }}>← Student Portal</Link>
          <p className="text-xs font-semibold uppercase tracking-widest mt-4" style={{ color: 'rgba(255,255,255,0.4)' }}>Western Dental Academy</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-white mt-1" style={{ fontFamily: 'var(--font-montserrat), sans-serif' }}>{title}</h1>
        </div>
      </div>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-10">{children}</div>
    </main>
  )
}

function Message({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-2xl p-8 bg-white text-sm text-[#2B303A]" style={{ border: '1.5px solid rgba(30,53,96,0.09)' }}>
      {children}
      <p className="mt-6"><Link href="/portal" className="font-bold" style={{ color: '#378ADD' }}>← Back to the portal</Link></p>
    </div>
  )
}

export default async function StudentFormPage({ params }: { params: Promise<{ type: string; enrollmentId: string }> }) {
  const { type, enrollmentId } = await params
  if (type !== 'extension' && type !== 'withdrawal') notFound()
  const formType = type as StudentFormType
  const title = formType === 'withdrawal' ? 'Professional Development Course Withdrawal Request' : 'Course Extension Request'

  const user = await currentUser()
  const emails = verifiedEmails(user)
  const course = await getLearnerCourse(enrollmentId, emails)
  if (!course) {
    return (
      <Shell title={title}>
        <Message>
          <p>We couldn&apos;t find this course on your account. Please make sure you&apos;re signed in with the email address you registered with, or call us at 587-269-1644.</p>
        </Message>
      </Shell>
    )
  }

  const blocker = await formBlocker(course, formType)
  if (blocker) {
    return (
      <Shell title={title}>
        <Message><p>{blocker}</p></Message>
      </Shell>
    )
  }

  const { nameOnFile, learnerId, extensionDays } = learnerSummary(course)
  const previous = formType === 'extension' ? (await extensionHistory(course._id)).length : 0

  return (
    <Shell title={title}>
      <StudentFormClient
        formType={formType}
        formTitle={FORM_TITLES[formType]}
        enrollmentId={course._id}
        courseName={course.courseName}
        fullName={nameOnFile}
        learnerId={learnerId}
        email={course.email}
        phone={course.phone ?? ''}
        enrolledAt={fmtDay(course.enrolledAt)}
        expiresAt={fmtDay(course.accessExpiresAt)}
        extensionDays={extensionDays}
        requestedEndDate={fmtDay(extensionEndDate(course.accessExpiresAt, extensionDays).toISOString())}
        previousExtensions={previous}
        today={todayInAlberta()}
      />
    </Shell>
  )
}
