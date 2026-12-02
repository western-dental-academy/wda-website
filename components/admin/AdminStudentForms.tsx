'use client'

import { useMemo, useState } from 'react'
import {
  MAX_EXTENSIONS,
  STATUS_LABELS,
  WITHDRAWAL_OFFICE_STEPS,
  extensionFee,
  fmtDateTime,
  fmtDay,
  fmtMoney,
  type StudentFormStatus,
  type StudentFormType,
} from '@/lib/studentForms/shared'

export interface StudentFormEntry {
  _id: string
  formType: StudentFormType
  status: StudentFormStatus
  submittedAt: string
  enrollmentId: string
  courseName: string
  fullName: string
  nameOnFile?: string
  learnerId?: string
  email: string
  phone?: string
  enrolledAt?: string
  originalExpiresAt?: string
  courseStatusAtSubmission?: string
  coursePrice?: number
  extensionDays?: number
  requestedEndDate?: string
  reason?: string
  supportingDocs?: string
  documentList?: string
  files?: Array<{ _key: string; fileId: string; filename: string; size: number }>
  requestedWithdrawalDate?: string
  reasons?: string[]
  reasonOther?: string
  comments?: string
  acknowledgements?: string[]
  signedName: string
  signedAt: string
  ipAddress?: string
  reviewedBy?: string
  receivedBy?: string
  adminNotes?: string
  learnerNotifiedAt?: string
  notificationMethod?: string
  notificationComments?: string
  decision?: string
  approvedDays?: number
  approvedEndDate?: string
  extensionNumber?: number
  feeStatus?: string
  feeAmount?: number
  conditions?: string
  approvedBy?: string
  approverPosition?: string
  decidedAt?: string
  paidAt?: string
  officeChecklist?: Record<string, boolean>
  effectiveWithdrawalDate?: string
  refundAmount?: number
  processedBy?: string
  completedAt?: string
  // live, from the enrolment
  currentStatus?: string
  currentExpiresAt?: string
  extensionsApplied?: Array<{ decidedAt?: string; approvedEndDate?: string; formId: string }>
  hasInstantExtension?: boolean
}

export interface PolicyAckReportEntry {
  policyId: string
  title: string
  version: string
  rows: Array<{ email: string; name: string; registeredAt?: string; acknowledgedAt?: string; dueAt: string; overdue: boolean }>
}

const STATUS_STYLE: Record<StudentFormStatus, { bg: string; color: string }> = {
  submitted: { bg: 'rgba(230,126,34,0.12)', color: '#c2660f' },
  'payment-requested': { bg: 'rgba(30,53,96,0.1)', color: '#1E3560' },
  approved: { bg: 'rgba(22,163,74,0.1)', color: '#16a34a' },
  denied: { bg: 'rgba(220,38,38,0.08)', color: '#dc2626' },
  'in-progress': { bg: 'rgba(55,138,221,0.12)', color: '#378ADD' },
  completed: { bg: 'rgba(22,163,74,0.1)', color: '#16a34a' },
  cancelled: { bg: 'rgba(107,114,128,0.1)', color: '#6b7280' },
}

const OPEN: StudentFormStatus[] = ['submitted', 'payment-requested', 'in-progress']
const SUB = 'text-xs font-bold uppercase tracking-[0.15em] text-[#4A9FD4] mb-3'
const LBL = 'block text-xs font-semibold text-[#1E3560]'
const BTN_OUTLINE = 'rounded-lg px-4 py-2 text-xs font-bold border-[1.5px] border-[#1E3560] text-[#1E3560] hover:bg-[#1E3560] hover:text-white transition-colors disabled:opacity-50'
const BTN = 'rounded-lg px-4 py-2 text-xs font-bold text-white bg-[#1E3560] hover:bg-[#0D3B6E] transition-colors disabled:opacity-50'

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[150px_1fr] gap-2">
      <dt className="text-[#2B303A]/50">{k}</dt>
      <dd className="text-[#1E3560] whitespace-pre-wrap break-words">{v || '—'}</dd>
    </div>
  )
}

async function post(body: Record<string, unknown>): Promise<StudentFormEntry> {
  const res = await fetch('/api/admin/student-forms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? 'Something went wrong.')
  return data.form
}

function FormCard({ entry, onChange, me }: { entry: StudentFormEntry; onChange: (e: StudentFormEntry) => void; me: string }) {
  const [open, setOpen] = useState(entry.status === 'submitted')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const isExt = entry.formType === 'extension'
  const s = STATUS_STYLE[entry.status] ?? STATUS_STYLE.cancelled

  // office fields
  const [reviewedBy, setReviewedBy] = useState(entry.reviewedBy ?? '')
  const [receivedBy, setReceivedBy] = useState(entry.receivedBy ?? '')
  const [processedBy, setProcessedBy] = useState(entry.processedBy ?? '')
  const [adminNotes, setAdminNotes] = useState(entry.adminNotes ?? '')
  const [notifiedOn, setNotifiedOn] = useState(entry.learnerNotifiedAt?.slice(0, 10) ?? '')
  const [notifyMethod, setNotifyMethod] = useState(entry.notificationMethod ?? '')
  const [notifyComments, setNotifyComments] = useState(entry.notificationComments ?? '')
  const [checklist, setChecklist] = useState<Record<string, boolean>>(entry.officeChecklist ?? {})
  const [effectiveDate, setEffectiveDate] = useState(entry.effectiveWithdrawalDate ?? entry.requestedWithdrawalDate ?? '')
  const [refund, setRefund] = useState(entry.refundAmount != null ? String(entry.refundAmount) : '')
  // decision
  const [decision, setDecision] = useState<'approved' | 'approved-conditions' | 'denied' | ''>('')
  const [days, setDays] = useState(String(entry.extensionDays ?? 30))
  const [fee, setFee] = useState<'charge' | 'waived' | 'not-applicable' | ''>('')
  const [feeAmount, setFeeAmount] = useState(String(extensionFee(entry.coursePrice)))
  const [conditions, setConditions] = useState('')
  const [approvedBy, setApprovedBy] = useState(me)
  const [position, setPosition] = useState('')

  const applied = entry.extensionsApplied ?? []

  async function run(body: Record<string, unknown>, okText: string, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return
    setBusy(true)
    setMsg(null)
    try {
      const updated = await post({ id: entry._id, ...body })
      onChange({ ...entry, ...updated })
      setMsg({ ok: true, text: okText })
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Something went wrong.' })
    } finally {
      setBusy(false)
    }
  }

  function saveOffice() {
    run(
      {
        action: 'save',
        reviewedBy, receivedBy, processedBy, adminNotes,
        learnerNotifiedAt: notifiedOn, notificationMethod: notifyMethod, notificationComments: notifyComments,
        ...(isExt ? {} : { officeChecklist: checklist, effectiveWithdrawalDate: effectiveDate, refundAmount: refund }),
      },
      'Saved.',
    )
  }

  return (
    <div className="rounded-xl bg-white" style={{ border: '1.5px solid rgba(30,53,96,0.09)' }}>
      <button type="button" onClick={() => setOpen(!open)} className="w-full flex flex-wrap items-center gap-3 px-5 py-4 text-left">
        <span className="text-sm font-bold text-[#1E3560]">{entry.fullName}</span>
        <span className="text-xs font-semibold rounded-full px-2.5 py-0.5" style={{ backgroundColor: 'rgba(74,159,212,0.1)', color: '#378ADD' }}>
          {isExt ? 'Extension' : 'Withdrawal'}
        </span>
        <span className="text-xs font-semibold rounded-full px-2.5 py-0.5" style={{ backgroundColor: s.bg, color: s.color }}>
          {STATUS_LABELS[entry.status]}
        </span>
        <span className="text-xs text-[#2B303A]/60 truncate">{entry.courseName}</span>
        <span className="text-xs text-[#2B303A]/50 ml-auto">{fmtDateTime(entry.submittedAt)}</span>
      </button>

      {open && (
        <div className="px-5 pb-5 grid lg:grid-cols-2 gap-6 border-t" style={{ borderColor: 'rgba(30,53,96,0.07)' }}>
          {/* Learner side */}
          <div className="pt-4 space-y-5">
            <div>
              <p className={SUB}>Learner information</p>
              <dl className="text-sm space-y-2">
                <Row k="Full name" v={<>{entry.fullName}{entry.nameOnFile && entry.nameOnFile.toLowerCase() !== entry.fullName.toLowerCase() && <span className="text-[#2B303A]/50"> (registered as {entry.nameOnFile})</span>}</>} />
                <Row k="Learner ID" v={entry.learnerId} />
                <Row k="Email" v={<a href={`mailto:${entry.email}`} className="text-[#378ADD] break-all">{entry.email}</a>} />
                <Row k="Phone" v={entry.phone ? <a href={`tel:${entry.phone}`} className="text-[#378ADD]">{entry.phone}</a> : ''} />
                <Row k="Course" v={entry.courseName} />
                <Row k="Enrolled" v={fmtDay(entry.enrolledAt)} />
              </dl>
            </div>

            {isExt ? (
              <div>
                <p className={SUB}>Request</p>
                <dl className="text-sm space-y-2">
                  <Row k="Expiry when sent" v={fmtDay(entry.originalExpiresAt)} />
                  <Row k="Requested" v={`${entry.extensionDays} days, to ${fmtDay(entry.requestedEndDate)}`} />
                  <Row k="Reason" v={entry.reason} />
                  <Row k="Supporting docs" v={entry.supportingDocs === 'attached' ? 'Attached' : 'Not applicable'} />
                  {entry.documentList && <Row k="Documents listed" v={entry.documentList} />}
                  {(entry.files?.length ?? 0) > 0 && (
                    <Row k="Files" v={
                      <ul className="space-y-1">
                        {entry.files!.map(f => (
                          <li key={f._key}>
                            <a href={`/api/admin/student-forms/file?id=${encodeURIComponent(f.fileId)}`} target="_blank" rel="noopener noreferrer" className="text-[#378ADD] underline">
                              {f.filename}
                            </a>{' '}
                            <span className="text-[#2B303A]/50 text-xs">({Math.ceil(f.size / 1024)} KB)</span>
                          </li>
                        ))}
                      </ul>
                    } />
                  )}
                  {entry.supportingDocs === 'attached' && !(entry.files?.length) && (
                    <Row k="Files" v={<span className="text-[#c2660f]">None uploaded. The learner may email them.</span>} />
                  )}
                </dl>
              </div>
            ) : (
              <div>
                <p className={SUB}>Request</p>
                <dl className="text-sm space-y-2">
                  <Row k="Withdrawal date" v={fmtDay(entry.requestedWithdrawalDate)} />
                  <Row k="Reasons" v={[...(entry.reasons ?? []).filter(r => r !== 'Other'), entry.reasonOther ? `Other: ${entry.reasonOther}` : (entry.reasons?.includes('Other') ? 'Other' : '')].filter(Boolean).join(', ')} />
                  <Row k="Comments" v={entry.comments} />
                </dl>
              </div>
            )}

            <div>
              <p className={SUB}>Signature</p>
              <dl className="text-sm space-y-2">
                <Row k="Signed" v={<span style={{ fontFamily: 'cursive' }} className="text-base">{entry.signedName}</span>} />
                <Row k="Date" v={fmtDateTime(entry.signedAt)} />
              </dl>
              <details className="mt-2 text-xs text-[#2B303A]/70">
                <summary className="cursor-pointer font-semibold text-[#378ADD]">Statements the learner agreed to ({entry.acknowledgements?.length ?? 0})</summary>
                <ul className="list-disc pl-5 mt-2 space-y-1">{entry.acknowledgements?.map(a => <li key={a}>{a}</li>)}</ul>
                {entry.ipAddress && <p className="mt-2">IP address: {entry.ipAddress}</p>}
              </details>
            </div>
          </div>

          {/* Office use */}
          <div className="pt-4 space-y-5">
            <div className="rounded-xl p-4 space-y-3" style={{ backgroundColor: '#F4F7F9' }}>
              <p className={SUB}>Office use: request information</p>
              <dl className="text-sm space-y-2">
                <Row k="Date received" v={fmtDay(entry.submittedAt)} />
                <Row k="Course status now" v={`${entry.currentStatus ?? '—'}${entry.currentExpiresAt ? `, access until ${fmtDay(entry.currentExpiresAt)}` : ''}`} />
                {isExt && (
                  <Row k="Extension history" v={
                    applied.length === 0
                      ? 'No previous extensions'
                      : applied.map((a, i) => `#${i + 1}: approved ${fmtDay(a.decidedAt)}, to ${fmtDay(a.approvedEndDate)}`).join('\n')
                  } />
                )}
                {isExt && entry.hasInstantExtension && <Row k="Note" v="This learner also bought an instant extension online." />}
              </dl>
              <div className="grid sm:grid-cols-2 gap-3">
                <label className={LBL}>{isExt ? 'Reviewed by' : 'Received by'}
                  <input className="wda-input mt-1" value={isExt ? reviewedBy : receivedBy} onChange={e => (isExt ? setReviewedBy : setReceivedBy)(e.target.value)} placeholder={me} />
                </label>
                {!isExt && (
                  <label className={LBL}>Processed by
                    <input className="wda-input mt-1" value={processedBy} onChange={e => setProcessedBy(e.target.value)} placeholder={me} />
                  </label>
                )}
              </div>
              <label className={LBL}>{isExt ? 'Administrative notes' : 'Comments'}
                <textarea className="wda-input mt-1 resize-none" rows={2} value={adminNotes} onChange={e => setAdminNotes(e.target.value)} />
              </label>

              {!isExt && (
                <>
                  <div className="grid sm:grid-cols-2 gap-2 pt-1">
                    {WITHDRAWAL_OFFICE_STEPS.map(step => (
                      <label key={step.key} className="flex items-center gap-2 text-sm text-[#1E3560]">
                        <input type="checkbox" className="accent-[#1E3560]" checked={!!checklist[step.key]} onChange={e => setChecklist({ ...checklist, [step.key]: e.target.checked })} />
                        {step.label}
                      </label>
                    ))}
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <label className={LBL}>Effective withdrawal date
                      <input type="date" className="wda-input mt-1" value={effectiveDate} onChange={e => setEffectiveDate(e.target.value)} />
                    </label>
                    <label className={LBL}>Refund amount (if applicable)
                      <input type="number" min={0} step="0.01" className="wda-input mt-1" value={refund} onChange={e => setRefund(e.target.value)} placeholder="0.00" />
                    </label>
                  </div>
                  <p className="text-xs text-[#2B303A]/60">Refunds are issued in the Clover dashboard (Void the same day, Refund after). Record the amount here.</p>
                </>
              )}

              <button type="button" disabled={busy} onClick={saveOffice} className={BTN_OUTLINE}>Save</button>
            </div>

            {/* Extension decision */}
            {isExt && entry.status === 'submitted' && (
              <div className="rounded-xl p-4 space-y-3" style={{ backgroundColor: '#F4F7F9' }}>
                <p className={SUB}>Request decision</p>
                {applied.length >= MAX_EXTENSIONS && (
                  <p className="text-xs font-semibold text-[#dc2626]">This course already has {MAX_EXTENSIONS} extensions, so it can only be denied.</p>
                )}
                <div className="flex flex-wrap gap-4">
                  {([['approved', 'Approved'], ['approved-conditions', 'Approved with conditions'], ['denied', 'Denied']] as const).map(([v, l]) => (
                    <label key={v} className="flex items-center gap-2 text-sm text-[#1E3560]">
                      <input type="radio" name={`d-${entry._id}`} className="accent-[#1E3560]" checked={decision === v} onChange={() => setDecision(v)} disabled={v !== 'denied' && applied.length >= MAX_EXTENSIONS} />
                      {l}
                    </label>
                  ))}
                </div>

                {decision && decision !== 'denied' && (
                  <>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <label className={LBL}>Extension (days)
                        <input type="number" min={1} max={365} className="wda-input mt-1" value={days} onChange={e => setDays(e.target.value)} />
                      </label>
                      <div className={LBL}>Extension number
                        <div className="mt-2 text-sm font-normal">{applied.length === 0 ? 'First extension' : 'Second extension (final extension)'}</div>
                      </div>
                    </div>
                    <div>
                      <p className={LBL}>Extension fee</p>
                      <div className="flex flex-col gap-1.5 mt-1">
                        <label className="flex items-center gap-2 text-sm text-[#1E3560]">
                          <input type="radio" name={`f-${entry._id}`} className="accent-[#1E3560]" checked={fee === 'charge'} onChange={() => setFee('charge')} />
                          Charge 15% of course cost and email a payment link
                        </label>
                        <label className="flex items-center gap-2 text-sm text-[#1E3560]">
                          <input type="radio" name={`f-${entry._id}`} className="accent-[#1E3560]" checked={fee === 'waived'} onChange={() => setFee('waived')} />
                          Waived (documented medical emergency)
                        </label>
                        <label className="flex items-center gap-2 text-sm text-[#1E3560]">
                          <input type="radio" name={`f-${entry._id}`} className="accent-[#1E3560]" checked={fee === 'not-applicable'} onChange={() => setFee('not-applicable')} />
                          Not applicable
                        </label>
                      </div>
                      {fee === 'charge' && (
                        <label className={`${LBL} mt-3 max-w-[200px]`}>Fee amount ($)
                          <input type="number" min={0} step="0.01" className="wda-input mt-1" value={feeAmount} onChange={e => setFeeAmount(e.target.value)} />
                          <span className="font-normal text-[#2B303A]/60">15% of {fmtMoney(entry.coursePrice)}</span>
                        </label>
                      )}
                    </div>
                  </>
                )}

                {decision && (
                  <>
                    <label className={LBL}>{decision === 'denied' ? 'Reason or comments (included in the email to the learner)' : 'Conditions or comments (included in the email to the learner)'}
                      <textarea className="wda-input mt-1 resize-none" rows={2} value={conditions} onChange={e => setConditions(e.target.value)} />
                    </label>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <label className={LBL}>Approved by
                        <input className="wda-input mt-1" value={approvedBy} onChange={e => setApprovedBy(e.target.value)} />
                      </label>
                      <label className={LBL}>Position
                        <input className="wda-input mt-1" value={position} onChange={e => setPosition(e.target.value)} />
                      </label>
                    </div>
                    <button
                      type="button"
                      disabled={busy || (decision !== 'denied' && !fee)}
                      className={BTN}
                      onClick={() =>
                        run(
                          { action: 'decide', decision, approvedDays: days, fee, feeAmount, conditions, approvedBy, approverPosition: position },
                          decision === 'denied' ? 'Recorded. The learner has been emailed.' : fee === 'charge' ? 'Approved. The payment link has been emailed.' : 'Approved. Access is extended and the learner has been emailed.',
                          decision === 'denied'
                            ? `Deny this extension and email ${entry.fullName}?`
                            : fee === 'charge'
                              ? `Approve ${days} days and email ${entry.fullName} a payment link for $${feeAmount}?`
                              : `Approve ${days} days now? Access is extended in Moodle straight away and ${entry.fullName} is emailed.`,
                        )
                      }
                    >
                      Record decision and email learner
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Extension decision record */}
            {isExt && entry.status !== 'submitted' && entry.decision && (
              <div className="rounded-xl p-4" style={{ backgroundColor: '#F4F7F9' }}>
                <p className={SUB}>Decision</p>
                <dl className="text-sm space-y-2">
                  <Row k="Decision" v={entry.decision === 'approved' ? 'Approved' : entry.decision === 'approved-conditions' ? 'Approved with conditions' : 'Denied'} />
                  {entry.decision !== 'denied' && <Row k="Extension" v={`${entry.approvedDays} days${entry.extensionNumber ? `, extension #${entry.extensionNumber}` : ''}`} />}
                  {entry.approvedEndDate && <Row k="New end date" v={fmtDay(entry.approvedEndDate)} />}
                  {entry.decision !== 'denied' && (
                    <Row k="Fee" v={
                      entry.feeStatus === 'pending' ? `${fmtMoney(entry.feeAmount)}, waiting for payment`
                        : entry.feeStatus === 'paid' ? `${fmtMoney(entry.feeAmount)} paid ${fmtDay(entry.paidAt)}`
                        : entry.feeStatus === 'waived' ? 'Waived (documented medical emergency)'
                        : 'Not applicable'
                    } />
                  )}
                  <Row k="Conditions / comments" v={entry.conditions} />
                  <Row k="Approved by" v={[entry.approvedBy, entry.approverPosition].filter(Boolean).join(', ')} />
                  <Row k="Date" v={fmtDay(entry.decidedAt)} />
                </dl>
              </div>
            )}

            {/* Withdrawal actions */}
            {!isExt && entry.status !== 'completed' && (
              <div className="rounded-xl p-4 space-y-3" style={{ backgroundColor: '#F4F7F9' }}>
                <p className={SUB}>Process withdrawal</p>
                <div className="flex flex-wrap gap-2">
                  {!entry.officeChecklist?.courseAccessRemoved && (
                    <button type="button" disabled={busy} className={BTN_OUTLINE}
                      onClick={() => run({ action: 'remove-access' }, 'Course access removed.', `Remove ${entry.fullName}'s access to ${entry.courseName} in Moodle now?`)}>
                      Remove course access now
                    </button>
                  )}
                  <button type="button" disabled={busy} className={BTN}
                    onClick={() => run({ action: 'complete' }, 'Marked as processed. The learner has been emailed.', `Mark this withdrawal as processed and email ${entry.fullName}? Save any refund amount first so it's included.`)}>
                    Mark processed and email learner
                  </button>
                </div>
              </div>
            )}
            {!isExt && entry.status === 'completed' && (
              <p className="text-sm text-[#16a34a] font-semibold">Processed {fmtDay(entry.completedAt)}{entry.processedBy ? ` by ${entry.processedBy}` : ''}.</p>
            )}

            {/* Notification record */}
            <div className="rounded-xl p-4 space-y-3" style={{ backgroundColor: '#F4F7F9' }}>
              <p className={SUB}>Notification record</p>
              <div className="grid sm:grid-cols-2 gap-3">
                <label className={LBL}>Date learner notified
                  <input type="date" className="wda-input mt-1" value={notifiedOn} onChange={e => setNotifiedOn(e.target.value)} />
                </label>
                <label className={LBL}>Method
                  <select className="wda-input mt-1" value={notifyMethod} onChange={e => setNotifyMethod(e.target.value)}>
                    <option value="">—</option>
                    <option>Email</option>
                    <option>Phone</option>
                    <option>LMS Message</option>
                    <option>Other</option>
                  </select>
                </label>
              </div>
              <label className={LBL}>Additional comments
                <textarea className="wda-input mt-1 resize-none" rows={2} value={notifyComments} onChange={e => setNotifyComments(e.target.value)} />
              </label>
              <p className="text-xs text-[#2B303A]/60">Filled in automatically when the site emails the learner a decision.</p>
              <button type="button" disabled={busy} onClick={saveOffice} className={BTN_OUTLINE}>Save</button>
            </div>

            {msg && (
              <p className="text-sm font-medium px-4 py-3 rounded-lg" style={{ backgroundColor: msg.ok ? 'rgba(22,163,74,0.08)' : 'rgba(220,38,38,0.07)', color: msg.ok ? '#15803d' : '#b91c1c' }}>
                {msg.text}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default function AdminStudentForms({
  initialEntries,
  policyAcks,
  currentUserName,
}: {
  initialEntries: StudentFormEntry[]
  policyAcks: PolicyAckReportEntry[]
  currentUserName: string
}) {
  const [entries, setEntries] = useState(initialEntries)
  const [filter, setFilter] = useState<'open' | 'all' | StudentFormType>('open')

  const shown = useMemo(
    () => entries.filter(e => (filter === 'open' ? OPEN.includes(e.status) : filter === 'all' ? true : e.formType === filter)),
    [entries, filter],
  )
  const openCount = entries.filter(e => OPEN.includes(e.status)).length

  return (
    <div className="flex flex-col gap-8">
      <section>
        <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
          <div>
            <h2 className="text-xl font-bold text-[#1E3560]" style={{ fontFamily: 'var(--font-montserrat), sans-serif' }}>Student Forms</h2>
            <p className="text-sm text-[#2B303A]/60">Course extension and withdrawal requests learners sign in the student portal. New requests also go to info@.</p>
          </div>
          <div className="flex gap-1.5 flex-wrap">
            {([['open', `Open (${openCount})`], ['extension', 'Extensions'], ['withdrawal', 'Withdrawals'], ['all', 'All']] as const).map(([v, l]) => (
              <button
                key={v}
                type="button"
                onClick={() => setFilter(v)}
                className="rounded-full px-3 py-1.5 text-xs font-bold"
                style={filter === v ? { backgroundColor: '#1E3560', color: '#fff' } : { backgroundColor: 'rgba(30,53,96,0.06)', color: '#1E3560' }}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
        {shown.length === 0 ? (
          <p className="text-sm text-[#2B303A]/60 rounded-xl bg-white p-6" style={{ border: '1.5px solid rgba(30,53,96,0.09)' }}>
            {filter === 'open' ? 'No open requests.' : 'No requests yet.'}
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {shown.map(e => (
              <FormCard key={e._id} entry={e} me={currentUserName} onChange={u => setEntries(prev => prev.map(x => (x._id === u._id ? { ...x, ...u } : x)))} />
            ))}
          </div>
        )}
      </section>

      {policyAcks.map(p => {
        const signed = p.rows.filter(r => r.acknowledgedAt).length
        const overdue = p.rows.filter(r => r.overdue).length
        return (
          <section key={p.policyId}>
            <h2 className="text-xl font-bold text-[#1E3560]" style={{ fontFamily: 'var(--font-montserrat), sans-serif' }}>{p.title} (v{p.version})</h2>
            <p className="text-sm text-[#2B303A]/60 mb-4">
              {signed} of {p.rows.length} learners acknowledged{overdue ? `, ${overdue} overdue` : ''}. Learners with a current course are listed.
            </p>
            <div className="rounded-xl bg-white overflow-x-auto" style={{ border: '1.5px solid rgba(30,53,96,0.09)' }}>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wider text-[#2B303A]/50">
                    <th className="px-4 py-3">Learner</th>
                    <th className="px-4 py-3">Registered</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {p.rows.map(r => (
                    <tr key={r.email} className="border-t" style={{ borderColor: 'rgba(30,53,96,0.07)' }}>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-[#1E3560]">{r.name}</div>
                        <div className="text-xs text-[#2B303A]/50 break-all">{r.email}</div>
                      </td>
                      <td className="px-4 py-2.5 text-[#2B303A]/70">{fmtDay(r.registeredAt)}</td>
                      <td className="px-4 py-2.5 font-semibold" style={{ color: r.acknowledgedAt ? '#16a34a' : r.overdue ? '#dc2626' : '#c2660f' }}>
                        {r.acknowledgedAt ? `Acknowledged ${fmtDay(r.acknowledgedAt)}` : r.overdue ? `Overdue (was due ${fmtDay(r.dueAt)})` : `Due ${fmtDay(r.dueAt)}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )
      })}
    </div>
  )
}
