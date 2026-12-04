import { currentUser } from '@clerk/nextjs/server'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import type { Metadata } from 'next'
import { PortableText, type PortableTextComponents } from '@portabletext/react'
import PolicyAckButton from '@/components/portal/PolicyAckButton'
import { verifiedEmails, getLearnerCourses, learnerGroups, FORMS_ADMIN_EMAILS } from '@/lib/studentForms/server'
import { DEFAULT_ACK_TEXT, getStudentPolicyBySlug, policiesForLearner, policyApplies } from '@/lib/studentForms/policies'
import { fmtDay } from '@/lib/studentForms/shared'
import { formsClient } from '@/lib/studentForms/server'

export const metadata: Metadata = { title: 'Student Policy', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

const heading = { color: '#0D3B6E', fontFamily: 'var(--font-montserrat), sans-serif' }
const components: PortableTextComponents = {
  block: {
    normal: ({ children }) => <p className="mb-4 leading-relaxed">{children}</p>,
    h1: ({ children }) => <h2 className="text-xl font-bold mt-8 mb-3" style={heading}>{children}</h2>,
    h2: ({ children }) => <h2 className="text-lg font-bold mt-8 mb-3" style={heading}>{children}</h2>,
    h3: ({ children }) => <h3 className="text-base font-semibold mt-6 mb-2" style={heading}>{children}</h3>,
    h4: ({ children }) => <h4 className="font-semibold mt-4 mb-2" style={{ color: '#0D3B6E' }}>{children}</h4>,
    blockquote: ({ children }) => <blockquote className="border-l-4 pl-4 my-4" style={{ borderColor: '#378ADD' }}>{children}</blockquote>,
  },
  list: {
    bullet: ({ children }) => <ul className="list-disc pl-6 mb-4 space-y-1.5">{children}</ul>,
    number: ({ children }) => <ol className="list-decimal pl-6 mb-4 space-y-1.5">{children}</ol>,
  },
  marks: { strong: ({ children }) => <strong className="font-semibold">{children}</strong> },
}

export default async function StudentPolicyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const policy = await getStudentPolicyBySlug(slug)
  if (!policy) notFound()

  const user = await currentUser()
  const emails = verifiedEmails(user)
  const isStaff = emails.some(e => FORMS_ADMIN_EMAILS.includes(e))
  let status: { acknowledgedAt?: string; dueAt?: string; overdue?: boolean } = {}
  if (policy.requiresAcknowledgement || policy.appliesTo !== 'all') {
    const [courses, student] = await Promise.all([
      getLearnerCourses(emails),
      formsClient.fetch<{ registeredAt?: string } | null>(
        `*[_type == "student" && !(_id in path("drafts.**")) && lower(email) in $emails][0]{ "registeredAt": coalesce(acceptedDate, applicationDate) }`,
        { emails },
      ),
    ])
    // Policies for one group (e.g. Professional Development) are only for those learners; staff can see all
    const groups = learnerGroups(courses)
    if (!isStaff && !policyApplies(policy, groups)) notFound()
    if (policy.requiresAcknowledgement) {
      const registeredAt = [student?.registeredAt, ...courses.map(c => c.enrolledAt)].filter((d): d is string => !!d).sort()[0]
      status = (await policiesForLearner(emails, registeredAt, groups)).find(p => p._id === policy._id) ?? {}
    }
  }

  return (
    <main className="min-h-screen" style={{ backgroundColor: '#F4F7F9' }}>
      <div style={{ backgroundColor: '#1E3560' }} className="px-6 py-10">
        <div className="max-w-3xl mx-auto">
          <Link href="/portal" className="text-xs font-semibold" style={{ color: 'rgba(255,255,255,0.6)' }}>← Student Portal</Link>
          <h1 className="text-2xl sm:text-3xl font-bold text-white mt-3" style={{ fontFamily: 'var(--font-montserrat), sans-serif' }}>{policy.title}</h1>
          {policy.effectiveDate && <p className="text-sm mt-1" style={{ color: 'rgba(255,255,255,0.55)' }}>Effective {fmtDay(policy.effectiveDate)}</p>}
        </div>
      </div>
      <div className="max-w-3xl mx-auto px-6 py-10">
        <article className="rounded-2xl p-6 sm:p-10 bg-white text-[15px] text-[#2B303A]" style={{ border: '1.5px solid rgba(30,53,96,0.09)' }}>
          {policy.body?.length ? <PortableText value={policy.body as never} components={components} /> : null}
          {policy.pdfUrl && (
            <p className="mt-2">
              <a href={policy.pdfUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-bold underline" style={{ color: '#378ADD' }}>
                Open the PDF copy
              </a>
            </p>
          )}
          {/* End of the policy: the acknowledgement button turns on once this is on screen */}
          <div id="policy-end" aria-hidden="true" className="h-px" />
        </article>

        {policy.requiresAcknowledgement && (
          <div className="rounded-2xl p-6 sm:p-8 bg-white mt-6" style={{ border: '1.5px solid rgba(30,53,96,0.09)' }}>
            <h2 className="text-lg font-bold mb-2" style={heading}>Learner Acknowledgement</h2>
            {status.acknowledgedAt ? (
              <p className="text-sm font-semibold" style={{ color: '#16a34a' }}>
                ✓ You acknowledged this policy on {fmtDay(status.acknowledgedAt)}.
              </p>
            ) : (
              <>
                {status.dueAt && (
                  <p className="text-sm mb-4" style={{ color: status.overdue ? '#dc2626' : 'rgba(43,48,58,0.65)' }}>
                    {status.overdue ? 'This was due' : 'Please complete this by'} {fmtDay(status.dueAt)}.
                  </p>
                )}
                <PolicyAckButton policyId={policy._id} label={policy.acknowledgementText?.trim() || DEFAULT_ACK_TEXT} />
              </>
            )}
          </div>
        )}
      </div>
    </main>
  )
}
