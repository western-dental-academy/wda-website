'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import {
  ALLOWED_FILE_TYPES,
  ESIGN_STATEMENT,
  EXTENSION_ACKS,
  EXTENSION_CONSENTS,
  EXTENSION_PRIVACY,
  MAX_FILE_BYTES,
  MAX_FILES,
  WITHDRAWAL_ACKS,
  WITHDRAWAL_CERTIFY,
  WITHDRAWAL_PRIVACY,
  WITHDRAWAL_REASONS,
  type StudentFormType,
} from '@/lib/studentForms/shared'

interface Props {
  formType: StudentFormType
  formTitle: string
  enrollmentId: string
  courseName: string
  fullName: string
  learnerId: string
  email: string
  phone: string
  enrolledAt: string
  expiresAt: string
  extensionDays: number
  requestedEndDate: string
  previousExtensions: number
  today: string
}

const CARD = 'rounded-2xl p-5 sm:p-8 bg-white'
const CARD_BORDER = '1.5px solid rgba(30,53,96,0.09)'
const H2 = 'text-sm font-bold uppercase tracking-widest mb-4'
const h2Style = { color: '#1E3560', fontFamily: 'var(--font-montserrat), sans-serif' }
const LABEL = 'block text-xs font-semibold mb-1.5 text-[#1E3560]'
const INPUT = 'w-full rounded-lg px-3 py-2.5 text-sm text-[#2B303A] bg-white outline-none focus:ring-2 focus:ring-[#4A9FD4]'
const inputStyle = { border: '1.5px solid rgba(30,53,96,0.15)' }
const READ = 'w-full rounded-lg px-3 py-2.5 text-sm text-[#2B303A]'
const readStyle = { backgroundColor: '#F4F7F9' }
const muted = { color: 'rgba(43,48,58,0.65)' }

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <span className={LABEL}>{label}</span>
      {children}
    </div>
  )
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex items-start gap-3 text-sm text-[#2B303A] cursor-pointer leading-relaxed">
      <input
        type="checkbox"
        checked={checked}
        onChange={e => onChange(e.target.checked)}
        className="mt-1 h-4 w-4 shrink-0 accent-[#1E3560]"
      />
      <span>{children}</span>
    </label>
  )
}

export default function StudentFormClient(p: Props) {
  const isExt = p.formType === 'extension'
  const statements = useMemo(
    () => (isExt ? [...EXTENSION_ACKS, ...EXTENSION_CONSENTS] : [...WITHDRAWAL_ACKS, WITHDRAWAL_CERTIFY]),
    [isExt],
  )

  const [fullName, setFullName] = useState(p.fullName)
  const [phone, setPhone] = useState(p.phone)
  // extension
  const [reason, setReason] = useState('')
  const [supportingDocs, setSupportingDocs] = useState<'' | 'attached' | 'not-applicable'>('')
  const [documentList, setDocumentList] = useState('')
  const [files, setFiles] = useState<File[]>([])
  // withdrawal
  const [withdrawalDate, setWithdrawalDate] = useState(p.today)
  const [reasons, setReasons] = useState<string[]>([])
  const [reasonOther, setReasonOther] = useState('')
  const [comments, setComments] = useState('')
  // sign
  const [agreed, setAgreed] = useState<boolean[]>(() => statements.map(() => false))
  const [esign, setEsign] = useState(false)
  const [signedName, setSignedName] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState<{ fileErrors: string[] } | null>(null)

  const ackCount = isExt ? EXTENSION_ACKS.length : WITHDRAWAL_ACKS.length

  function addFiles(list: FileList | null) {
    if (!list) return
    setError('')
    const next = [...files]
    for (const f of Array.from(list)) {
      if (next.length >= MAX_FILES) {
        setError(`You can attach up to ${MAX_FILES} files.`)
        break
      }
      if (!ALLOWED_FILE_TYPES[f.type]) {
        setError(`${f.name}: please choose a PDF, Word document, or photo (JPG, PNG, HEIC).`)
        continue
      }
      if (f.size > MAX_FILE_BYTES) {
        setError(`${f.name} is larger than 4 MB. Please choose a smaller copy.`)
        continue
      }
      next.push(f)
    }
    setFiles(next)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (!agreed.every(Boolean)) return setError('Please tick every statement in the acknowledgement section.')
    if (!esign) return setError('Please confirm that your typed name is your electronic signature.')
    if (!signedName.trim()) return setError('Please type your full name to sign.')
    if (isExt && supportingDocs === 'attached' && files.length === 0 && !documentList.trim()) {
      return setError('Please attach your documents, or list the documents you will send.')
    }

    setSubmitting(true)
    setProgress('Sending your form…')
    try {
      const res = await fetch('/api/student-forms/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          formType: p.formType,
          enrollmentId: p.enrollmentId,
          fullName,
          phone,
          reason,
          supportingDocs,
          documentList,
          requestedWithdrawalDate: withdrawalDate,
          reasons,
          reasonOther,
          comments,
          agreed,
          esign,
          signedName,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.id) throw new Error(data.error ?? 'Something went wrong. Please try again.')

      const fileErrors: string[] = []
      if (isExt && supportingDocs === 'attached') {
        for (let i = 0; i < files.length; i++) {
          setProgress(`Uploading document ${i + 1} of ${files.length}…`)
          const fd = new FormData()
          fd.append('formId', data.id)
          fd.append('file', files[i])
          const up = await fetch('/api/student-forms/upload', { method: 'POST', body: fd })
          if (!up.ok) {
            const ud = await up.json().catch(() => ({}))
            fileErrors.push(ud.error ?? `${files[i].name} could not be uploaded.`)
          }
        }
        await fetch('/api/student-forms/notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: data.id }),
        }).catch(() => {})
      }
      setDone({ fileErrors })
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setSubmitting(false)
      setProgress('')
    }
  }

  if (done) {
    return (
      <div className={CARD} style={{ border: CARD_BORDER }}>
        <h2 className="text-xl font-bold mb-3" style={h2Style}>Thank you, your form has been sent</h2>
        <p className="text-sm leading-relaxed mb-3 text-[#2B303A]">
          We received your {p.formTitle.toLowerCase()} for <strong>{p.courseName}</strong>, and a confirmation is on its way to {p.email}.
        </p>
        <p className="text-sm leading-relaxed mb-3" style={muted}>
          {isExt
            ? 'Our team will review your request and email you with a decision. You can check its status in your student portal.'
            : 'Our team will process your withdrawal and email you once it is complete.'}
        </p>
        {done.fileErrors.length > 0 && (
          <div className="text-sm rounded-lg px-4 py-3 mb-3" style={{ backgroundColor: 'rgba(220,38,38,0.07)', color: '#b91c1c' }}>
            <p className="font-semibold mb-1">Some documents didn&apos;t upload:</p>
            <ul className="list-disc pl-5">{done.fileErrors.map(e => <li key={e}>{e}</li>)}</ul>
            <p className="mt-2">Please email them to info@westerndentalacademy.com and mention your course.</p>
          </div>
        )}
        <Link href="/portal" className="inline-block mt-3 rounded-lg px-5 py-2.5 text-sm font-bold text-white" style={{ backgroundColor: '#0D3B6E' }}>
          Back to the portal
        </Link>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <div className={CARD} style={{ border: CARD_BORDER }}>
        <p className="text-sm leading-relaxed" style={muted}>
          {isExt
            ? 'Complete all applicable sections and submit this form before the course expiry date. Supporting documentation may be required to assess eligibility for an extension.'
            : 'Use this form to formally withdraw from your professional development course. Fields marked optional can be left blank.'}
        </p>
      </div>

      {/* Learner information */}
      <section className={CARD} style={{ border: CARD_BORDER }}>
        <h2 className={H2} style={h2Style}>Learner Information</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Full Name">
            <input className={INPUT} style={inputStyle} value={fullName} onChange={e => setFullName(e.target.value)} required maxLength={120} autoComplete="name" />
          </Field>
          <Field label="Student / Learner ID">
            <div className={READ} style={readStyle}>{p.learnerId || 'Not assigned'}</div>
          </Field>
          <Field label="Email Address">
            <div className={READ} style={readStyle}>{p.email}</div>
          </Field>
          <Field label="Phone Number">
            <input className={INPUT} style={inputStyle} value={phone} onChange={e => setPhone(e.target.value)} required maxLength={40} type="tel" autoComplete="tel" />
          </Field>
        </div>
      </section>

      {/* Course information */}
      <section className={CARD} style={{ border: CARD_BORDER }}>
        <h2 className={H2} style={h2Style}>Course Information</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label={isExt ? 'Course Title' : 'Course Name'}>
            <div className={READ} style={readStyle}>{p.courseName}</div>
          </Field>
          <Field label="Date of Enrolment">
            <div className={READ} style={readStyle}>{p.enrolledAt}</div>
          </Field>
          {isExt ? (
            <>
              <Field label="Original Course Expiry Date">
                <div className={READ} style={readStyle}>{p.expiresAt}</div>
              </Field>
              <Field label={`Requested Extension: ${p.extensionDays} days`}>
                <div className={READ} style={readStyle}>New end date {p.requestedEndDate}</div>
              </Field>
            </>
          ) : (
            <Field label="Requested Withdrawal Date">
              <input type="date" className={INPUT} style={inputStyle} value={withdrawalDate} onChange={e => setWithdrawalDate(e.target.value)} required />
            </Field>
          )}
        </div>
        {isExt && (
          <p className="text-xs mt-4 leading-relaxed" style={muted}>
            Extensions are <strong>30 days</strong> for courses with a duration of three months or less, and <strong>60 days</strong> for courses with a duration exceeding three months.
            {p.previousExtensions > 0 && <> This would be your second (final) extension for this course.</>}
          </p>
        )}
      </section>

      {isExt ? (
        <>
          <section className={CARD} style={{ border: CARD_BORDER }}>
            <h2 className={H2} style={h2Style}>Reason for Extension Request</h2>
            <label className={LABEL} htmlFor="reason">Please describe the circumstances preventing you from completing the course within the allotted timeframe.</label>
            <textarea id="reason" className={INPUT} style={inputStyle} rows={5} value={reason} onChange={e => setReason(e.target.value)} required minLength={10} maxLength={4000} />
          </section>

          <section className={CARD} style={{ border: CARD_BORDER }}>
            <h2 className={H2} style={h2Style}>Supporting Documentation</h2>
            <div className="flex flex-col gap-2 mb-3">
              <label className="flex items-center gap-3 text-sm cursor-pointer">
                <input type="radio" name="docs" checked={supportingDocs === 'attached'} onChange={() => setSupportingDocs('attached')} className="accent-[#1E3560]" required />
                Attached
              </label>
              <label className="flex items-center gap-3 text-sm cursor-pointer">
                <input type="radio" name="docs" checked={supportingDocs === 'not-applicable'} onChange={() => setSupportingDocs('not-applicable')} className="accent-[#1E3560]" />
                Not applicable
              </label>
            </div>
            <p className="text-xs italic mb-4" style={muted}>
              Examples may include medical documentation, employer correspondence, or other documentation relevant to the request.
            </p>
            {supportingDocs === 'attached' && (
              <div className="flex flex-col gap-4">
                <div>
                  <span className={LABEL}>Upload documents (up to {MAX_FILES}, 4 MB each: PDF, Word, JPG, PNG or HEIC)</span>
                  <input
                    type="file"
                    multiple
                    accept={Object.keys(ALLOWED_FILE_TYPES).join(',')}
                    onChange={e => { addFiles(e.target.files); e.target.value = '' }}
                    className="block w-full text-sm"
                    disabled={files.length >= MAX_FILES}
                  />
                  {files.length > 0 && (
                    <ul className="mt-3 flex flex-col gap-1.5">
                      {files.map((f, i) => (
                        <li key={f.name + i} className="flex items-center justify-between gap-3 text-sm rounded-lg px-3 py-2" style={readStyle}>
                          <span className="truncate">{f.name}</span>
                          <button type="button" className="text-xs font-semibold" style={{ color: '#dc2626' }} onClick={() => setFiles(files.filter((_, j) => j !== i))}>
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="text-xs mt-2" style={muted}>Your documents are stored privately and seen only by authorized staff.</p>
                </div>
                <Field label="List attached documentation">
                  <textarea className={INPUT} style={inputStyle} rows={2} value={documentList} onChange={e => setDocumentList(e.target.value)} maxLength={2000} />
                </Field>
              </div>
            )}
          </section>
        </>
      ) : (
        <section className={CARD} style={{ border: CARD_BORDER }}>
          <h2 className={H2} style={h2Style}>Reason for Withdrawal (Optional)</h2>
          <p className="text-sm mb-3" style={muted}>Please indicate the primary reason for your withdrawal request:</p>
          <div className="grid sm:grid-cols-2 gap-2 mb-4">
            {WITHDRAWAL_REASONS.map(r => (
              <Check key={r} checked={reasons.includes(r)} onChange={v => setReasons(v ? [...reasons, r] : reasons.filter(x => x !== r))}>
                {r}
              </Check>
            ))}
          </div>
          {reasons.includes('Other') && (
            <div className="mb-4">
              <Field label="Other reason">
                <input className={INPUT} style={inputStyle} value={reasonOther} onChange={e => setReasonOther(e.target.value)} maxLength={300} />
              </Field>
            </div>
          )}
          <Field label="Additional comments">
            <textarea className={INPUT} style={inputStyle} rows={3} value={comments} onChange={e => setComments(e.target.value)} maxLength={4000} />
          </Field>
        </section>
      )}

      {/* Acknowledgement */}
      <section className={CARD} style={{ border: CARD_BORDER }}>
        <h2 className={H2} style={h2Style}>Learner Acknowledgement</h2>
        <p className="text-sm mb-4" style={muted}>By signing below, I acknowledge and understand that:</p>
        <div className="flex flex-col gap-3">
          {statements.slice(0, ackCount).map((s, i) => (
            <Check key={s} checked={agreed[i]} onChange={v => setAgreed(agreed.map((a, j) => (j === i ? v : a)))}>{s}</Check>
          ))}
        </div>

        {isExt ? (
          <>
            <h2 className={`${H2} mt-8`} style={h2Style}>Privacy Statement and Consent</h2>
            {EXTENSION_PRIVACY.map(t => <p key={t} className="text-sm leading-relaxed mb-3" style={muted}>{t}</p>)}
            <p className="text-sm mb-4 mt-4" style={muted}>By signing below, I:</p>
            <div className="flex flex-col gap-3">
              {statements.slice(ackCount).map((s, k) => {
                const i = ackCount + k
                return <Check key={s} checked={agreed[i]} onChange={v => setAgreed(agreed.map((a, j) => (j === i ? v : a)))}>{s}</Check>
              })}
            </div>
          </>
        ) : (
          <div className="mt-4">
            <Check checked={agreed[ackCount]} onChange={v => setAgreed(agreed.map((a, j) => (j === ackCount ? v : a)))}>{WITHDRAWAL_CERTIFY}</Check>
            <h2 className={`${H2} mt-8`} style={h2Style}>Privacy Notice</h2>
            <p className="text-sm leading-relaxed" style={muted}>{WITHDRAWAL_PRIVACY}</p>
          </div>
        )}
      </section>

      {/* Signature */}
      <section className={CARD} style={{ border: CARD_BORDER }}>
        <h2 className={H2} style={h2Style}>Learner Declaration</h2>
        <div className="mb-4">
          <Check checked={esign} onChange={setEsign}>{ESIGN_STATEMENT}</Check>
        </div>
        <div className="grid sm:grid-cols-[1fr_auto] gap-4 items-end">
          <Field label="Learner Signature (type your full name)">
            <input
              className={`${INPUT} text-lg`}
              style={{ ...inputStyle, fontFamily: 'cursive' }}
              value={signedName}
              onChange={e => setSignedName(e.target.value)}
              required
              maxLength={120}
              placeholder={fullName}
            />
          </Field>
          <Field label="Date">
            <div className={READ} style={readStyle}>{new Date(p.today + 'T12:00:00Z').toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })}</div>
          </Field>
        </div>

        {error && (
          <p className="text-sm font-medium mt-5 px-4 py-3 rounded-lg" style={{ backgroundColor: 'rgba(220,38,38,0.07)', color: '#b91c1c' }} role="alert">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="mt-6 w-full rounded-lg py-3.5 text-sm font-bold text-white transition-colors bg-[#E67E22] hover:bg-[#cf6d16] disabled:opacity-60"
        >
          {submitting ? progress || 'Sending…' : `Sign and submit ${isExt ? 'extension request' : 'withdrawal request'}`}
        </button>
      </section>
    </form>
  )
}
