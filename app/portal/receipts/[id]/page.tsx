import Link from 'next/link'
import { notFound } from 'next/navigation'
import { currentUser } from '@clerk/nextjs/server'
import { verifiedEmails } from '@/lib/studentForms/server'
import { getCloverReceipt } from '@/lib/portal/learner'
import { fmtDateTime, fmtMoney } from '@/lib/studentForms/shared'
import { PD_REFUND_POLICY_PARAGRAPHS, PD_REFUND_POLICY_TITLE } from '@/lib/courses/refundPolicy'
import PrintButton from '@/components/portal/PrintButton'

const FLOW_LABELS: Record<string, string> = {
  workshops: 'Workshop or event registration',
  'workshop-legacy': 'Workshop or event registration',
  course: 'Online course',
  'course-extension': 'Course access extension',
  'course-instalment': 'Online course (Pay in 3 payment)',
  'gift-certificate': 'Gift certificate',
  invigilation: 'Exam invigilation',
  tuition: 'Tuition',
  tutoring: 'Tutoring / coaching',
}

export const metadata = { title: 'Receipt | Western Dental Academy', robots: { index: false } }

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const emails = verifiedEmails(await currentUser())
  const r = await getCloverReceipt(id, emails)
  if (!r) notFound()

  // Code used at checkout (stored with the order)
  let meta: Record<string, string> = {}
  try { meta = JSON.parse(r.metadataJson ?? '{}') } catch { /* no discount shown */ }
  const discount: [string, string] | null = meta.groupCodeId
    ? ['Discount', `Group code ${meta.groupCode} (${meta.groupPercentOff}% off): −${fmtMoney(Number(meta.groupDiscountDollars ?? 0))}`]
    : meta.referralCertId
      ? ['Discount', `Referral code: −${fmtMoney(Number(meta.referralDiscountDollars ?? 0))}`]
      : meta.giftCertId || meta.giftCode
        ? ['Discount', `${meta.giftCode ? `Code ${meta.giftCode}` : 'Gift certificate'}: −${fmtMoney(Number(meta.giftDiscountDollars ?? 0))}`]
        : null

  const rows: Array<[string, string]> = [
    ['Date paid', fmtDateTime(r.paidAt)],
    ['Purchase', FLOW_LABELS[r.flow ?? ''] ?? 'Purchase'],
    ['Items', r.description || '—'],
    ...(discount ? [discount] : []),
    ['Paid by', r.customerEmail ?? '—'],
    ['Payment reference', r.cloverPaymentId ?? r._id],
  ]

  return (
    <main className="min-h-screen py-10 px-6 print:py-0" style={{ backgroundColor: '#F4F7F9' }}>
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center justify-between gap-3 mb-6 print:hidden">
          <Link href="/portal?tab=receipts" className="text-sm font-semibold underline" style={{ color: '#378ADD' }}>
            ← Back to the portal
          </Link>
          <PrintButton />
        </div>

        <div className="rounded-2xl bg-white p-8" style={{ border: '1.5px solid rgba(30,53,96,0.09)' }}>
          <p className="text-xs font-bold uppercase tracking-widest mb-1" style={{ color: '#378ADD' }}>Receipt</p>
          <h1 className="text-2xl font-bold text-[#1E3560] mb-1" style={{ fontFamily: 'var(--font-montserrat), sans-serif' }}>
            Western Dental Academy
          </h1>
          <p className="text-sm mb-6" style={{ color: 'rgba(43,48,58,0.6)' }}>
            westerndentalacademy.com · 587-269-1644 · info@westerndentalacademy.com
          </p>

          <dl className="divide-y divide-[rgba(30,53,96,0.08)] mb-6">
            {rows.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-6 py-2.5 text-sm">
                <dt style={{ color: 'rgba(43,48,58,0.6)' }}>{k}</dt>
                <dd className="text-right font-medium text-[#1E3560]">{v}</dd>
              </div>
            ))}
          </dl>

          <div className="flex justify-between items-baseline rounded-xl px-4 py-3" style={{ backgroundColor: '#F4F7F9' }}>
            <span className="text-sm font-semibold text-[#1E3560]">Total paid (CAD)</span>
            <span className="text-xl font-bold text-[#1E3560]">{fmtMoney((r.amountTotalCents ?? 0) / 100)}</span>
          </div>

          {(r.flow === 'course' || r.flow === 'course-extension' || r.flow === 'course-instalment') && (
            <div className="mt-6 text-xs" style={{ color: 'rgba(43,48,58,0.65)' }}>
              <p className="font-bold uppercase tracking-widest mb-1">{PD_REFUND_POLICY_TITLE}</p>
              {PD_REFUND_POLICY_PARAGRAPHS.map((p, i) => <p key={i} className="mb-1">{p}</p>)}
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
