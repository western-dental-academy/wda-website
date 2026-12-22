import Link from 'next/link'
import type { LearnerCourse } from '@/lib/studentForms/server'
import type { PolicyWithStatus } from '@/lib/studentForms/policies'
import { albertaToday, fmtCents, fmtPlanDate } from '@/lib/courses/paymentPlanShared'
import type { CourseDetails, CourseGrade } from '@/lib/moodle/progress'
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
            {p.overdue ? 'This was due' : 'Due by'} {fmtDay(p.dueAt)}. Open the policy, read it to the end, then click the acknowledgement button at the bottom.
          </p>
          <Link
            href={`/portal/policies/${p.slug}`}
            className="inline-block rounded-lg px-5 py-3 text-sm font-bold text-white"
            style={{ backgroundColor: '#0D3B6E' }}
          >
            Read and acknowledge →
          </Link>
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

function progressFor(id: string, status: string, details: Record<string, CourseDetails>): number | null {
  if (status === 'completed') return 100
  return details[id]?.progress?.pct ?? null
}

function GradesList({ grades, title }: { grades: CourseGrade[]; title?: string }) {
  return (
    <div className="mt-2">
      {title && <p className="text-xs font-semibold text-[#1E3560] mb-1">{title}</p>}
      <ul className="divide-y divide-[rgba(30,53,96,0.08)] rounded-lg bg-white" style={{ border: CARD_BORDER }}>
        {grades.map((g, i) => (
          <li key={i} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
            <span style={{ color: 'rgba(43,48,58,0.8)' }}>{g.name}</span>
            <span className="font-bold shrink-0" style={{ color: g.pct === undefined ? 'rgba(43,48,58,0.45)' : g.pct >= 70 ? '#16a34a' : '#E67E22' }}>
              {g.grade}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// Pay in 3: what is paid, what is next, and a link to pay it
function PaymentPlanBox({ course }: { course: LearnerCourse }) {
  const instalments = course.paymentPlan?.instalments ?? []
  if (!instalments.length) return null
  const today = albertaToday()
  const owing = instalments.filter(i => i.number > 1 && i.status !== 'paid')
  const balance = owing.reduce((sum, i) => sum + i.amountCents, 0)
  return (
    <div className="mt-4 rounded-lg px-4 py-3 bg-white text-xs" style={{ border: CARD_BORDER, color: 'rgba(43,48,58,0.7)' }}>
      <p className="font-bold text-[#1E3560] mb-1">
        Payment plan: {owing.length ? `${fmtCents(balance)} remaining` : 'paid in full'}
      </p>
      <ul className="space-y-0.5">
        {instalments.map(i => {
          const paid = i.status === 'paid' || i.number === 1
          const late = !paid && i.dueDate < today
          return (
            <li key={i._key} style={late ? { color: '#dc2626', fontWeight: 600 } : undefined}>
              Payment {i.number} of {instalments.length}: {fmtCents(i.amountCents)} {paid ? 'paid' : `${late ? 'was due' : 'due'} ${fmtPlanDate(i.dueDate)}`}
            </li>
          )
        })}
      </ul>
      {owing.length > 0 && (
        <p className="mt-2">
          {course.hasHeldCertificate
            ? 'You have a certificate on hold until your plan is paid in full. We will email it to you then.'
            : 'The in-person practical and your Certificate of Completion are available once all payments are made.'}
        </p>
      )}
      {owing.length > 0 && course.planPayUrl && (
        <a
          href={course.planPayUrl}
          className="inline-block mt-3 text-xs font-bold px-3 py-2 rounded-lg text-white"
          style={{ backgroundColor: '#E67E22' }}
        >
          Pay {fmtCents(owing[0].amountCents)} now
        </a>
      )}
    </div>
  )
}

export function MyCourses({
  courses,
  forms,
  extensionNotice,
  details = {},
}: {
  courses: LearnerCourse[]
  forms: PortalFormSummary[]
  extensionNotice?: boolean
  details?: Record<string, CourseDetails>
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
          const overallPct = progressFor(c._id, c.status, details)
          const d = details[c._id]
          const gradeGroups = c.children.length
            ? c.children.filter(ch => details[ch._id]?.grades?.length).map(ch => ({ title: ch.courseName, grades: details[ch._id].grades! }))
            : d?.grades?.length ? [{ title: undefined, grades: d.grades }] : []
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
              {overallPct !== null && !!d?.progress?.total && !c.children.length && (
                <p className="text-xs mt-1" style={{ color: 'rgba(43,48,58,0.55)' }}>
                  {d.progress.completed} of {d.progress.total} activities complete
                </p>
              )}
              {d?.next && c.status !== 'completed' && !expired && (
                <p className="text-xs mt-1" style={{ color: 'rgba(43,48,58,0.65)' }}>
                  <strong className="text-[#1E3560]">Next up:</strong> {d.next.name}
                </p>
              )}

              {c.children.length > 0 && (
                <ul className="mt-4 text-xs space-y-3" style={{ color: 'rgba(43,48,58,0.7)' }}>
                  {c.children.map(ch => {
                    const chPct = progressFor(ch._id, ch.status, details)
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

              {gradeGroups.length > 0 && (
                <details className="mt-4">
                  <summary className="text-xs font-bold cursor-pointer" style={{ color: '#378ADD' }}>Quiz and test scores</summary>
                  {gradeGroups.map((g, i) => <GradesList key={i} title={g.title} grades={g.grades} />)}
                </details>
              )}

              <PaymentPlanBox course={c} />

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
                    href={d?.next && c.status !== 'completed' ? d.next.url : 'https://learn.westerndentalacademy.com'}
                    title={d?.next ? `Next: ${d.next.name}` : undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-bold px-3 py-2 rounded-lg text-white"
                    style={{ backgroundColor: '#0D3B6E' }}
                  >
                    {d?.next && c.status !== 'completed' ? 'Continue where you left off →' : 'Open in Moodle →'}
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

export function StudySupportCard() {
  return (
    <div className={CARD} style={{ border: CARD_BORDER }}>
      <h2 className={`${H2} mb-4`} style={montserrat}>Study Support</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl p-5" style={{ backgroundColor: '#F4F7F9' }}>
          <p className="font-semibold text-[#1E3560] mb-1">Tutoring and coaching</p>
          <p className="text-sm mb-3" style={{ color: 'rgba(43,48,58,0.65)' }}>
            One-on-one help with your dental assisting studies, or coaching for new grads. $50 per hour.
          </p>
          <Link href="/tutoring" className="text-xs font-bold px-3 py-2 rounded-lg text-white inline-block" style={{ backgroundColor: '#E67E22' }}>
            Book a session
          </Link>
        </div>
        <div className="rounded-xl p-5" style={{ backgroundColor: '#F4F7F9' }}>
          <p className="font-semibold text-[#1E3560] mb-1">Moodle help</p>
          <p className="text-sm mb-3" style={{ color: 'rgba(43,48,58,0.65)' }}>
            Your coursework is in Moodle. Sign in with the login details from your enrolment email.
          </p>
          <div className="flex flex-wrap gap-2">
            <a href="https://learn.westerndentalacademy.com" target="_blank" rel="noopener noreferrer" className="text-xs font-bold px-3 py-2 rounded-lg text-white" style={{ backgroundColor: '#0D3B6E' }}>
              Open Moodle
            </a>
            <a href="https://learn.westerndentalacademy.com/login/forgot_password.php" target="_blank" rel="noopener noreferrer" className="text-xs font-semibold px-3 py-2 rounded-lg bg-white" style={{ color: '#1E3560', border: CARD_BORDER }}>
              Forgot password
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}
