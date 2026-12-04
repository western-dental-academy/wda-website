import Link from 'next/link'
import type { MyCertificate, MyEvent, MyProfile, MyReceipt, PortalAnnouncement } from '@/lib/portal/learner'
import { fmtDay, fmtMoney } from '@/lib/studentForms/shared'
import PhoneForm from './PhoneForm'

const CARD = 'rounded-2xl p-6 sm:p-8 bg-white'
const CARD_BORDER = '1.5px solid rgba(30,53,96,0.09)'
const H2 = 'text-lg font-bold text-[#1E3560]'
const MUTED = { color: 'rgba(43,48,58,0.6)' }
const montserrat = { fontFamily: 'var(--font-montserrat), sans-serif' }

function fmtEventDate(iso?: string): string {
  if (!iso) return 'Date to be confirmed'
  if (!iso.includes('T')) return fmtDay(iso)
  return new Date(iso).toLocaleString('en-CA', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit',
    timeZone: 'America/Regina',
  }) + ' (Alberta time)'
}

// ── Announcements ──────────────────────────────────────────────────────────

const ANNOUNCEMENT_STYLE: Record<string, { bg: string; border: string; color: string; label: string }> = {
  info: { bg: 'rgba(55,138,221,0.06)', border: '#378ADD', color: '#1E3560', label: 'Info' },
  important: { bg: 'rgba(220,38,38,0.06)', border: '#dc2626', color: '#dc2626', label: 'Important' },
  reminder: { bg: 'rgba(230,126,34,0.06)', border: '#E67E22', color: '#E67E22', label: 'Reminder' },
  success: { bg: 'rgba(34,197,94,0.06)', border: '#22c55e', color: '#16a34a', label: 'Good News' },
}

export function Announcements({ items }: { items: PortalAnnouncement[] }) {
  if (!items.length) return null
  return (
    <div className="flex flex-col gap-3">
      {items.map(a => {
        const st = ANNOUNCEMENT_STYLE[a.type] ?? ANNOUNCEMENT_STYLE.info
        return (
          <div key={a._id} className="rounded-2xl p-5" style={{ backgroundColor: st.bg, borderLeft: `4px solid ${st.border}` }}>
            <p className="text-xs font-bold uppercase tracking-widest mb-1" style={{ color: st.color }}>{st.label}</p>
            <p className="text-sm font-semibold text-[#1E3560] mb-1">{a.title}</p>
            <p className="text-sm whitespace-pre-line" style={{ color: 'rgba(43,48,58,0.75)' }}>{a.message}</p>
          </div>
        )
      })}
    </div>
  )
}

// ── My Events ──────────────────────────────────────────────────────────────

export function MyEvents({ events }: { events: MyEvent[] }) {
  const upcoming = events.filter(e => !e.past)
  const past = events.filter(e => e.past).reverse()

  return (
    <>
      <div className={CARD} style={{ border: CARD_BORDER }}>
        <h2 className={`${H2} mb-1`} style={montserrat}>Upcoming Events</h2>
        <p className="text-sm mb-5" style={MUTED}>Workshops and events you&apos;re registered for.</p>
        {upcoming.length === 0 ? (
          <p className="text-sm" style={MUTED}>
            You have no upcoming events.{' '}
            <Link href="/professional-development" className="font-semibold underline" style={{ color: '#378ADD' }}>See what&apos;s coming up</Link>
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {upcoming.map(e => (
              <div key={e._id} className="rounded-xl p-5" style={{ backgroundColor: '#F4F7F9' }}>
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#1E3560]">{e.workshop}</p>
                    <p className="text-xs mt-1" style={MUTED}>{fmtEventDate(e.date)}</p>
                  </div>
                  <span className="text-xs font-bold uppercase tracking-wider" style={{ color: e.deliveryMethod === 'virtual' ? '#8b5cf6' : '#16a34a' }}>
                    {e.deliveryMethod === 'virtual' ? 'Virtual' : 'In person'}
                  </span>
                </div>
                {e.deliveryMethod === 'virtual' && (
                  <p className="text-xs mt-3" style={{ color: 'rgba(43,48,58,0.7)' }}>
                    Your personal join link comes in an email from <strong>Microsoft Teams</strong>. Can&apos;t find it? Check your junk folder, or contact us and we&apos;ll send it again.
                  </p>
                )}
                {e.date?.includes('T') && (
                  <div className="mt-3">
                    <a
                      href={`/api/portal/event-ics?id=${encodeURIComponent(e._id)}`}
                      className="inline-block text-xs font-bold px-3 py-2 rounded-lg"
                      style={{ color: '#1E3560', border: CARD_BORDER, backgroundColor: '#fff' }}
                    >
                      Add to my calendar
                    </a>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {past.length > 0 && (
        <div className={CARD} style={{ border: CARD_BORDER }}>
          <h2 className={`${H2} mb-4`} style={montserrat}>Past Events</h2>
          <ul className="flex flex-col divide-y divide-[rgba(30,53,96,0.08)]">
            {past.map(e => (
              <li key={e._id} className="py-3 flex items-center justify-between gap-3 flex-wrap">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#1E3560]">{e.workshop}</p>
                  <p className="text-xs" style={MUTED}>{fmtDay(e.date)}</p>
                </div>
                {e.checkedIn ? (
                  <a href={`/api/portal/certificate?kind=workshop&id=${encodeURIComponent(e._id)}`} className="text-xs font-bold underline" style={{ color: '#378ADD' }}>
                    Download certificate
                  </a>
                ) : (
                  <span className="text-xs" style={MUTED}>No attendance recorded</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}

// ── Certificates ───────────────────────────────────────────────────────────

export function Certificates({ items }: { items: MyCertificate[] }) {
  return (
    <div className={CARD} style={{ border: CARD_BORDER }}>
      <h2 className={`${H2} mb-1`} style={montserrat}>My Certificates</h2>
      <p className="text-sm mb-5" style={MUTED}>
        Certificates of completion for your courses and certificates of attendance for events. Download them any time.
      </p>
      {items.length === 0 ? (
        <p className="text-sm" style={MUTED}>
          Your certificates will show here when you complete a course or attend an event.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-[rgba(30,53,96,0.08)]">
          {items.map(c => (
            <li key={`${c.kind}-${c.id}`} className="py-3 flex items-center justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#1E3560]">{c.title}</p>
                <p className="text-xs" style={MUTED}>
                  {c.kind === 'course' ? 'Certificate of Completion' : 'Certificate of Attendance'} · {fmtDay(c.date)}
                </p>
              </div>
              <a
                href={`/api/portal/certificate?kind=${c.kind}&id=${encodeURIComponent(c.id)}`}
                className="text-xs font-bold px-3 py-2 rounded-lg text-white"
                style={{ backgroundColor: '#0D3B6E' }}
              >
                Download PDF
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ── Receipts ───────────────────────────────────────────────────────────────

export function Receipts({ items }: { items: MyReceipt[] }) {
  return (
    <div className={CARD} style={{ border: CARD_BORDER }}>
      <h2 className={`${H2} mb-1`} style={montserrat}>Receipts</h2>
      <p className="text-sm mb-5" style={MUTED}>Your online purchases from Western Dental Academy.</p>
      {items.length === 0 ? (
        <p className="text-sm" style={MUTED}>No online purchases found for your email address.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-[rgba(30,53,96,0.08)]">
          {items.map(r => (
            <li key={r.id} className="py-3 flex items-center justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#1E3560]">{r.description}</p>
                <p className="text-xs" style={MUTED}>{fmtDay(r.date)} · {fmtMoney(r.amountCents / 100)}</p>
              </div>
              {r.receiptUrl && (
                <a
                  href={r.receiptUrl}
                  target={r.provider === 'stripe' ? '_blank' : undefined}
                  rel={r.provider === 'stripe' ? 'noopener noreferrer' : undefined}
                  className="text-xs font-bold underline"
                  style={{ color: '#378ADD' }}
                >
                  View receipt
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs mt-5" style={MUTED}>
        Paid in person or missing a purchase? Contact us at 587-269-1644 or info@westerndentalacademy.com.
      </p>
    </div>
  )
}

// ── Profile ────────────────────────────────────────────────────────────────

export function Profile({ profile }: { profile: MyProfile }) {
  const rows: Array<[string, string]> = [
    ['Name', [profile.firstName, profile.lastName].filter(Boolean).join(' ') || '—'],
    ['Email', profile.email],
    ['Learner ID', profile.learnerId ?? 'Not assigned yet'],
  ]
  return (
    <div className={CARD} style={{ border: CARD_BORDER }}>
      <h2 className={`${H2} mb-5`} style={montserrat}>My Profile</h2>
      <dl className="divide-y divide-[rgba(30,53,96,0.08)] mb-6">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-6 py-2.5 text-sm">
            <dt style={MUTED}>{k}</dt>
            <dd className="text-right font-medium text-[#1E3560] break-all">{v}</dd>
          </div>
        ))}
      </dl>
      <PhoneForm initialPhone={profile.phone ?? ''} />
      <p className="text-xs mt-5" style={MUTED}>
        Need to change your name or email? Your name prints on your certificates, so please contact us at 587-269-1644 or info@westerndentalacademy.com and we&apos;ll update it for you.
      </p>
    </div>
  )
}
