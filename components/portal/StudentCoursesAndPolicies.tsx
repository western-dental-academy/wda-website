import Link from 'next/link'
import PolicyAckButton from './PolicyAckButton'
import type { LearnerCourse } from '@/lib/studentForms/server'
import type { PolicyWithStatus } from '@/lib/studentForms/policies'
import type { CourseProgress } from '@/lib/moodle/progress'
import { DEFAULT_ACK_TEXT } from '@/lib/studentForms/policies'
import {
  FORM_TITLES,
  OPEN_STATUSES as OPEN,
  STATUS_LABELS,
  extensionDaysFor,
  extensionFee,
  fmtDay,
  fmtMoney,
  type StudentFormStatus,
  type StudentFormType,
} from '@/lib/studentForms/shared'

export interface PortalFormSummary {
  _id: string
  formType: StudentFormType
  status: StudentFormStatus
  submittedAt: string
  enrollmentId: string
  approvedEndDate?: string
  payToken?: string
  feeAmount?: number
}

const CARD = 'rounded-2xl p-6 sm:p-8 bg-white'
const CARD_BORDER = '1.5px solid rgba(30,53,96,0.09)'
const H2 = 'text-lg font-bold text-[#1E3560]'
const montserrat = { fontFamily: 'var(--font-montserrat), sans-serif' }

const COURSE_STATUS: Record<string, { label: string; color: string }> = {
  active: { label: 'Active', color: '#16a34a' },
  extended: { label: 'Active', color: '#16a34a' },
  locked: { label: 'Starts after an earlier subject', color: '#378ADD' },
  expired: { label: 'Expired', color: '#dc2626' },
  suspended: { label: 'Access removed', color: '#888888' },
  completed: { label: 'Completed', color: '#16a34a' },
}

function isExpired(c: LearnerCourse) {
  return c.status === 'expired' || (!!c.accessExpiresAt && new Date(c.accessExpiresAt) <= new Date() && c.status !== 'completed')
}

export function PolicyNotice({ policies }: { policies: PolicyWithStatus[] }) {
  const due = policies.filter(p => p.requiresAcknowledgement && !p.acknowledgedAt)
  if (!due.length) return null
  return (
    <div className="max-w-4xl mx-auto px-6 pt-8">
      {due.map(p => (
        <div
          key={p._id}
          className="rounded-2xl p-5 sm:p-6 mb-3"
          style={{ backgroundColor: p.overdue ? 'rgba(220,38,38,0.06)' : 'rgba(230,126,34,0.08)', border: `1.5px solid ${p.overdue ? '#dc2626' : '#E67E22'}` }}
        >
          <p className="text-xs font-bold uppercase tracking-widest mb-1" style={{ color: p.overdue ? '#dc2626' : '#E67E22' }}>
            {p.overdue ? 'Overdue' : 'Action needed'}
          </p>
          <p className="text-sm font-semibold text-[#1E3560] mb-1">Please read and acknowledge the {p.title}.</p>
          <p className="text-sm mb-4" style={{ color: 'rgba(43,48,58,0.65)' }}>
            {p.overdue ? 'This was due' : 'Due by'} {fmtDay(p.dueAt)}.{' '}
            <Link href={`/portal/policies/${p.slug}`} className="font-semibold underline" style={{ color: '#378ADD' }}>
              Read the policy
            </Link>
          </p>
          <PolicyAckButton policyId={p._id} label={p.acknowledgementText?.trim() || DEFAULT_ACK_TEXT} />
        </div>
      ))}
    </div>
  )
}

function ProgressBar({ pct, label, small }: { pct: number; label?: string; small?: boolean }) {
  const done = pct >= 100
  return (
    <div className={small ? '' : 'mt-4'}>
      <div className="flex items-center justify-between gap-3 mb-1.5">
        <span className={`${small ? 'text-xs' : 'text-xs font-semibold'}`} style={{ color: small ? 'rgba(43,48,58,0.7)' : '#1E3560' }}>
          {label ?? 'Progress'}
        </span>
        <span className="text-xs font-bold" style={{ color: done ? '#16a34a' : '#1E3560' }}>{pct}%</span>
      </div>
      <div
        className={`w-full rounded-full ${small ? 'h-1.5' : 'h-2.5'}`}
        style={{ backgroundColor: 'rgba(30,53,96,0.1)' }}
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label ?? 'Course progress'}
      >
        <div
          className={`${small ? 'h-1.5' : 'h-2.5'} rounded-full transition-all duration-500`}
          style={{ width: `${Math.min(100, Math.max(0, pct))}%`, backgroundColor: done ? '#22c55e' : '#378ADD' }}
        />
      </div>
    </div>
  )
}

function progressFor(id: string, status: string, progress: Record<string, CourseProgress>): number | null {
  if (status === 'completed') return 100
  return progress[id]?.pct ?? null
}

export function MyCourses({
  courses,
  forms,
  extensionNotice,
  progress = {},
}: {
  courses: LearnerCourse[]
  forms: PortalFormSummary[]
  extensionNotice?: boolean
  progress?: Record<string, CourseProgress>
}) {
  if (!courses.length) return null
  return (
    <div className={CARD} style={{ border: CARD_BORDER }}>
      <h2 className={`${H2} mb-1`} style={montserrat}>My Courses</h2>
      <p className="text-sm mb-5" style={{ color: 'rgba(43,48,58,0.6)' }}>
        Your online courses. Coursework is done in Moodle.
      </p>
      {extensionNotice && (
        <p className="text-sm mb-5 rounded-lg px-4 py-3" style={{ backgroundColor: 'rgba(230,126,34,0.08)', color: '#9a4d0b' }}>
          Your course access has expired, so it can&apos;t be extended instantly. Please choose <strong>Request extension</strong> below and our team will review it.
        </p>
      )}
      <div className="flex flex-col gap-4">
        {courses.map(c => {
          const expired = isExpired(c)
          const status = expired ? COURSE_STATUS.expired : COURSE_STATUS[c.status] ?? { label: c.status, color: '#888' }
          const mine = forms.filter(f => f.enrollmentId === c._id)
          const done = c.status === 'completed' || c.status === 'suspended'
          const openExt = mine.some(f => f.formType === 'extension' && OPEN.includes(f.status))
          const openWd = mine.some(f => f.formType === 'withdrawal' && OPEN.includes(f.status))
          const overallPct = progressFor(c._id, c.status, progress)
          return (
            <div key={c._id} className="rounded-xl p-5" style={{ backgroundColor: '#F4F7F9' }}>
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0">
                  <p className="font-semibold text-[#1E3560]">{c.courseName}</p>
                  <p className="text-xs mt-1" style={{ color: 'rgba(43,48,58,0.6)' }}>
                    Registered {fmtDay(c.enrolledAt)}
                    {c.accessExpiresAt && c.status !== 'completed' && <> · Access {expired ? 'ended' : 'until'} {fmtDay(c.accessExpiresAt)}</>}
                    {c.completedAt && <> · Completed {fmtDay(c.completedAt)}</>}
                  </p>
                </div>
                <span className="text-xs font-bold uppercase tracking-wider" style={{ color: status.color }}>{status.label}</span>
              </div>

              {overallPct !== null && (
                <ProgressBar pct={overallPct} label={c.children.length ? 'Overall progress' : 'Course progress'} />
              )}
              {overallPct !== null && !!progress[c._id]?.total && !c.children.length && (
                <p className="text-xs mt-1" style={{ color: 'rgba(43,48,58,0.55)' }}>
                  {progress[c._id].completed} of {progress[c._id].total} activities complete
                </p>
              )}

              {c.children.length > 0 && (
                <ul className="mt-4 text-xs space-y-3" style={{ color: 'rgba(43,48,58,0.7)' }}>
                  {c.children.map(ch => {
                    const chPct = progressFor(ch._id, ch.status, progress)
                    const chLabel = ch.status === 'completed' ? 'Completed' : (COURSE_STATUS[ch.status]?.label ?? ch.status)
                    return (
                      <li key={ch._id}>
                        {chPct !== null && ch.status !== 'locked'
                          ? <ProgressBar small pct={chPct} label={ch.courseName} />
                          : <>{ch.courseName}: {chLabel}</>}
                      </li>
                    )
                  })}
                </ul>
              )}

              {mine.length > 0 && (
                <div className="mt-3 flex flex-col gap-2">
                  {mine.map(f => (
                    <div key={f._id} className="text-xs rounded-lg px-3 py-2 bg-white" style={{ border: CARD_BORDER }}>
                      <strong className="text-[#1E3560]">{FORM_TITLES[f.formType]}</strong> sent {fmtDay(f.submittedAt)}: {STATUS_LABELS[f.status]}
                      {f.status === 'approved' && f.approvedEndDate && <> (access until {fmtDay(f.approvedEndDate)})</>}
                      {f.status === 'payment-requested' && f.payToken && (
                        <>
                          {' '}
                          <Link href={`/forms/pay/${f._id.replace('studentForm.', '')}?t=${f.payToken}`} className="font-bold underline" style={{ color: '#E67E22' }}>
                            Pay {fmtMoney(f.feeAmount)}
                          </Link>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                {!done && !expired && c.status !== 'locked' && (
                  <a
                    href="https://learn.westerndentalacademy.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-bold px-3 py-2 rounded-lg text-white"
                    style={{ backgroundColor: '#0D3B6E' }}
                  >
                    Open in Moodle →
                  </a>
                )}
                {!done && c.isCertificate && (
                  <p className="text-xs w-full" style={{ color: 'rgba(43,48,58,0.65)' }}>
                    Need more time or want to withdraw? Contact us at 587-269-1644 or{' '}
                    <a href="mailto:info@westerndentalacademy.com" className="underline">info@westerndentalacademy.com</a>.
                  </p>
                )}
                {!done && !c.isCertificate && !openExt && (
                  <Link
                    href={`/portal/forms/extension/${c._id}`}
                    className="text-xs font-bold px-3 py-2 rounded-lg text-white"
                    style={{ backgroundColor: '#E67E22' }}
                  >
                    Request extension
                  </Link>
                )}
                {!done && !c.isCertificate && !expired && !openExt && extensionFee(c.coursePrice) > 0 ? (
                  <a
                    href={`/api/courses/extend-redirect?enrollmentId=${c._id}`}
                    className="text-xs font-bold px-3 py-2 rounded-lg"
                    style={{ color: '#E67E22', border: '1.5px solid #E67E22' }}
                  >
                    Buy {extensionDaysFor(c.accessDurationDays)} more days now ({fmtMoney(extensionFee(c.coursePrice))})
                  </a>
                ) : null}
                {!done && !c.isCertificate && !openWd && (
                  <Link
                    href={`/portal/forms/withdrawal/${c._id}`}
                    className="text-xs font-semibold px-3 py-2 rounded-lg"
                    style={{ color: 'rgba(43,48,58,0.65)', border: CARD_BORDER, backgroundColor: '#fff' }}
                  >
                    Withdraw from course
                  </Link>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function PoliciesList({ policies, showEmpty }: { policies: PolicyWithStatus[]; showEmpty?: boolean }) {
  if (!policies.length && !showEmpty) return null
  if (!policies.length) {
    return (
      <div className={CARD} style={{ border: CARD_BORDER }}>
        <h2 className={`${H2} mb-1`} style={montserrat}>Policies</h2>
        <p className="text-sm" style={{ color: 'rgba(43,48,58,0.6)' }}>
          There are no policies to show yet. Questions? Contact us at 587-269-1644 or{' '}
          <a href="mailto:info@westerndentalacademy.com" className="underline">info@westerndentalacademy.com</a>.
        </p>
      </div>
    )
  }
  return (
    <div className={CARD} style={{ border: CARD_BORDER }}>
      <h2 className={`${H2} mb-1`} style={montserrat}>Policies</h2>
      <p className="text-sm mb-5" style={{ color: 'rgba(43,48,58,0.6)' }}>
        Western Dental Academy policies for learners. You can come back to these at any time.
      </p>
      <ul className="flex flex-col divide-y divide-[rgba(30,53,96,0.08)]">
        {policies.map(p => (
          <li key={p._id} className="py-3 flex items-center justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <Link href={`/portal/policies/${p.slug}`} className="text-sm font-semibold underline-offset-2 hover:underline" style={{ color: '#1E3560' }}>
                {p.title}
              </Link>
              {p.summary && <p className="text-xs mt-0.5" style={{ color: 'rgba(43,48,58,0.6)' }}>{p.summary}</p>}
            </div>
            {p.requiresAcknowledgement && (
              <span className="text-xs font-bold" style={{ color: p.acknowledgedAt ? '#16a34a' : p.overdue ? '#dc2626' : '#E67E22' }}>
                {p.acknowledgedAt ? `Acknowledged ${fmtDay(p.acknowledgedAt)}` : p.overdue ? 'Overdue' : `Due ${fmtDay(p.dueAt)}`}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function FormsHelp({ hasPd = true, hasCertificate = false }: { hasPd?: boolean; hasCertificate?: boolean }) {
  return (
    <div className={CARD} style={{ border: CARD_BORDER }}>
      <h2 className={`${H2} mb-1`} style={montserrat}>Forms</h2>
      {hasCertificate && (
        <p className="text-sm mb-2" style={{ color: 'rgba(43,48,58,0.65)' }}>
          For an extension or withdrawal from a certificate, please contact us at 587-269-1644 or info@westerndentalacademy.com.
        </p>
      )}
      {hasPd && (
      <p className="text-sm" style={{ color: 'rgba(43,48,58,0.65)' }}>
        <strong>Professional Development courses:</strong> to ask for more time or to withdraw, use the <strong>Request extension</strong> or <strong>Withdraw from course</strong> button on the course above.
        Extensions are 30 days for courses of three months or less, and 60 days for longer courses, with a maximum of two per course.
        The extension fee is 15% of the course cost. While your course is still active you can buy an extension straight away; once it has expired, send a request and our team will review it.
      </p>
      )}
    </div>
  )
}

export function HelpCard() {
  return (
    <div className={CARD} style={{ border: CARD_BORDER }}>
      <h2 className={`${H2} mb-1`} style={montserrat}>Need help?</h2>
      <p className="text-sm mb-4" style={{ color: 'rgba(43,48,58,0.65)' }}>
        Contact us any time. We usually reply within 1 to 2 business days.
      </p>
      <ul className="text-sm space-y-2" style={{ color: 'rgba(43,48,58,0.8)' }}>
        <li><strong className="text-[#1E3560]">Phone:</strong> <a href="tel:5872691644" className="underline">587-269-1644</a></li>
        <li><strong className="text-[#1E3560]">Email:</strong> <a href="mailto:info@westerndentalacademy.com" className="underline">info@westerndentalacademy.com</a></li>
        <li><strong className="text-[#1E3560]">Moodle:</strong> <a href="https://learn.westerndentalacademy.com" target="_blank" rel="noopener noreferrer" className="underline">learn.westerndentalacademy.com</a></li>
        <li><strong className="text-[#1E3560]">Common questions:</strong> <Link href="/contact" className="underline">see our FAQs</Link></li>
      </ul>
    </div>
  )
}
