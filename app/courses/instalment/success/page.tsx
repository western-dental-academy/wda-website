import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { getCheckoutSession, runFulfilmentOnce, type CheckoutSession } from '@/lib/payments/checkout'
import { fulfilCourseInstalment } from '@/lib/courses/instalmentFulfil'
import { fmtCents, nextUnpaid, fmtPlanDate } from '@/lib/courses/paymentPlan'
import PaymentPending from '@/components/PaymentPending'

export const dynamic = 'force-dynamic'

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-16" style={{ backgroundColor: '#F4F7F9' }}>
      <div className="max-w-lg w-full">
        <div className="rounded-2xl bg-white p-8 text-center" style={{ boxShadow: '0 4px 24px rgba(13,59,110,0.08)' }}>
          <h1
            className="text-2xl font-bold mb-3"
            style={{ color: '#0D3B6E', fontFamily: 'var(--font-montserrat), sans-serif' }}
          >
            {title}
          </h1>
          {children}
          <div className="mt-6">
            <Link href="/portal" className="text-sm" style={{ color: '#378ADD' }}>
              ← Go to Student Portal
            </Link>
          </div>
        </div>
      </div>
    </main>
  )
}

async function InstalmentSuccessContent({ sessionId }: { sessionId: string }) {
  let session: CheckoutSession | null = null
  try {
    session = await getCheckoutSession(sessionId)
  } catch {
    notFound()
  }
  if (!session) notFound()

  if (!session.paid) {
    if (session.provider === 'clover') return <PaymentPending />
    notFound()
  }

  const s = session
  const result = await runFulfilmentOnce(s, () => fulfilCourseInstalment(s))
  if (!result) notFound()

  if (result.duplicate) {
    return (
      <Shell title="Payment Made Twice">
        <p className="text-sm" style={{ color: 'rgba(43,48,58,0.65)' }}>
          Payment {result.number} for <strong>{result.courseName}</strong> had already been made, so this was an extra charge.
          We&apos;ve let our team know and they will contact you about it. You can also reach us at{' '}
          <a href="mailto:info@westerndentalacademy.com" style={{ color: '#378ADD' }}>info@westerndentalacademy.com</a> or 587-269-1644.
        </p>
      </Shell>
    )
  }

  const total = result.plan.instalments.length
  const next = nextUnpaid(result.plan)

  return (
    <Shell title="Payment Received">
      <p className="text-sm mb-6" style={{ color: 'rgba(43,48,58,0.65)' }}>
        Thank you! Payment {result.number} of {total} ({fmtCents(result.amountCents)}) for <strong>{result.courseName}</strong> is complete.
      </p>
      <div className="rounded-xl p-5 text-left text-sm" style={{ backgroundColor: '#F4F7F9', color: '#2B303A' }}>
        {next ? (
          <p>
            Your next payment of <strong>{fmtCents(next.amountCents)}</strong> is due <strong>{fmtPlanDate(next.dueDate)}</strong>.
            We&apos;ll email you a link a few days before.
          </p>
        ) : (
          <p>
            Your course is paid in full. We&apos;ll contact you to book your in-person practical, and your
            Certificate of Completion is emailed to you when you finish.
          </p>
        )}
      </div>
    </Shell>
  )
}

async function InstalmentSuccessInner({ searchParams }: { searchParams: Promise<{ session_id?: string; state?: string }> }) {
  const { session_id, state } = await searchParams
  if (state === 'already-paid') {
    return (
      <Shell title="Already Paid">
        <p className="text-sm" style={{ color: 'rgba(43,48,58,0.65)' }}>
          This payment has already been made. Thank you! Check your email for your receipt.
        </p>
      </Shell>
    )
  }
  if (state === 'try-again') {
    return (
      <Shell title="Payment Page Not Available">
        <p className="text-sm" style={{ color: 'rgba(43,48,58,0.65)' }}>
          We couldn&apos;t open the payment page and you have not been charged. Please try your link again in a few minutes, or contact us at{' '}
          <a href="mailto:info@westerndentalacademy.com" style={{ color: '#378ADD' }}>info@westerndentalacademy.com</a> or 587-269-1644.
        </p>
      </Shell>
    )
  }
  if (state === 'invalid' || !session_id) {
    return (
      <Shell title="Link Not Valid">
        <p className="text-sm" style={{ color: 'rgba(43,48,58,0.65)' }}>
          We couldn&apos;t find this payment. Please use the link in your most recent payment email, or contact us at{' '}
          <a href="mailto:info@westerndentalacademy.com" style={{ color: '#378ADD' }}>info@westerndentalacademy.com</a>.
        </p>
      </Shell>
    )
  }
  return <InstalmentSuccessContent sessionId={session_id} />
}

export default function InstalmentSuccessPage({ searchParams }: { searchParams: Promise<{ session_id?: string; state?: string }> }) {
  return (
    <Suspense fallback={
      <main className="min-h-screen flex items-center justify-center" style={{ backgroundColor: '#F4F7F9' }}>
        <p className="text-sm" style={{ color: 'rgba(43,48,58,0.5)' }}>Loading…</p>
      </main>
    }>
      <InstalmentSuccessInner searchParams={searchParams} />
    </Suspense>
  )
}
