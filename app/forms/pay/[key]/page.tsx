import type { Metadata } from 'next'
import ExtensionPayButton from '@/components/portal/ExtensionPayButton'
import { fmtDay, fmtMoney } from '@/lib/studentForms/shared'
import { getForm } from '@/lib/studentForms/server'

export const metadata: Metadata = { title: 'Pay Your Extension Fee', robots: { index: false } }
export const dynamic = 'force-dynamic'

function Card({ children }: { children: React.ReactNode }) {
  return (
    <section className="py-24" style={{ backgroundColor: '#F4F7F9' }}>
      <div className="max-w-xl mx-auto px-6">
        <div className="rounded-2xl p-8 sm:p-12 bg-white" style={{ border: '1.5px solid rgba(30,53,96,0.09)', boxShadow: '0 4px 24px rgba(30,53,96,0.06)' }}>
          {children}
        </div>
      </div>
    </section>
  )
}

const heading = 'text-2xl font-bold mb-3 text-[#1E3560]'
const montserrat = { fontFamily: 'var(--font-montserrat), sans-serif' }

// Payment link for an approved Course Extension Request. [key] is the form's
// id without its "studentForm." prefix; ?t= is the token from the email.
export default async function ExtensionPayPage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>
  searchParams: Promise<{ t?: string; cancelled?: string }>
}) {
  const [{ key }, { t, cancelled }] = await Promise.all([params, searchParams])
  const form = await getForm(`studentForm.${key}`)

  if (!form || !form.payToken || t !== form.payToken) {
    return (
      <Card>
        <h1 className={heading} style={montserrat}>Payment link not found</h1>
        <p className="text-sm leading-relaxed text-[#2B303A]/75">
          This link may have expired or been replaced by a newer one. Please check your latest email from us, or call{' '}
          <a href="tel:5872691644" className="font-semibold text-[#4A9FD4]">587-269-1644</a>.
        </p>
      </Card>
    )
  }

  if (form.feeStatus === 'paid' || form.extensionAppliedAt) {
    return (
      <Card>
        <h1 className={heading} style={montserrat}>Already paid</h1>
        <p className="text-sm leading-relaxed text-[#2B303A]/75">
          Thank you. Your extension fee has been paid, and your access to {form.courseName} runs until {fmtDay(form.approvedEndDate)}.
        </p>
      </Card>
    )
  }

  if (form.status !== 'payment-requested' || !form.feeAmount) {
    return (
      <Card>
        <h1 className={heading} style={montserrat}>This link is no longer active</h1>
        <p className="text-sm leading-relaxed text-[#2B303A]/75">
          Please call us at <a href="tel:5872691644" className="font-semibold text-[#4A9FD4]">587-269-1644</a> or email info@westerndentalacademy.com.
        </p>
      </Card>
    )
  }

  return (
    <Card>
      <p className="text-xs font-bold uppercase tracking-widest mb-2 text-[#4A9FD4]">Course Extension</p>
      <h1 className={heading} style={montserrat}>Pay your extension fee</h1>
      {cancelled && (
        <p className="text-sm mb-4 px-4 py-3 rounded-lg" style={{ backgroundColor: 'rgba(230,126,34,0.08)', color: '#9a4d0b' }}>
          Payment was cancelled. You can try again below.
        </p>
      )}
      <div className="rounded-xl p-5 mb-6 text-sm" style={{ backgroundColor: '#F4F7F9' }}>
        <div className="flex justify-between py-1"><span className="text-[#2B303A]/65">Course</span><span className="font-semibold text-[#1E3560] text-right">{form.courseName}</span></div>
        <div className="flex justify-between py-1"><span className="text-[#2B303A]/65">Extension</span><span className="font-semibold text-[#1E3560]">{form.approvedDays} days</span></div>
        <div className="flex justify-between py-1"><span className="text-[#2B303A]/65">Fee (15% of course cost)</span><span className="font-semibold text-[#1E3560]">{fmtMoney(form.feeAmount)}</span></div>
      </div>
      {form.conditions && <p className="text-sm mb-6 text-[#2B303A]/75"><strong>Conditions:</strong> {form.conditions}</p>}
      <ExtensionPayButton id={form._id} token={form.payToken} label={`Pay ${fmtMoney(form.feeAmount)}`} />
      <p className="text-xs mt-4 text-[#2B303A]/55">Your access is extended as soon as the payment goes through.</p>
    </Card>
  )
}
