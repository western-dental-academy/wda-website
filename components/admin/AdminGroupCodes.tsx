'use client'

// WDA Hub → Gift Certificates tab: office group codes (percent off online
// courses for a set number of paid enrolments). Loads its own data.
import { useCallback, useEffect, useState } from 'react'

interface GroupCodeRow {
  _id: string
  code: string
  percentOff: number
  maxUses: number
  usesCount: number
  expiresAt: string
  active?: boolean
  notes?: string
  createdBy?: string
  officeName?: string
  officeCity?: string
  courseTitles?: string[]
  redemptions?: Array<{ redeemedAt?: string; redeemedBy?: string; courseName?: string; discountDollars?: number }>
}

interface Option { _id: string; name?: string; city?: string; title?: string; price?: number }

// IPC in Dentistry (WDA102PD) and the IPC + Dental Office Foundations certificate
const DEFAULT_COURSE_IDS = ['course-wda102pd', 'course-ipc-office-foundations-certificate']
const DEFAULT_EXPIRY_DATE = '2027-01-31'

function formatDate(iso?: string) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Regina' })
}

const inputStyle = { borderColor: 'rgba(30,53,96,0.2)', backgroundColor: '#ffffff', color: '#2B303A' }

export default function AdminGroupCodes() {
  const [codes, setCodes] = useState<GroupCodeRow[]>([])
  const [offices, setOffices] = useState<Option[]>([])
  const [courses, setCourses] = useState<Option[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [created, setCreated] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)

  const [code, setCode] = useState('')
  const [percentOff, setPercentOff] = useState('10')
  const [maxUses, setMaxUses] = useState('2')
  const [expiresDate, setExpiresDate] = useState(DEFAULT_EXPIRY_DATE)
  const [officeId, setOfficeId] = useState('')
  const [courseIds, setCourseIds] = useState<string[]>(DEFAULT_COURSE_IDS)
  const [notes, setNotes] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/group-codes')
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not load group codes.')
      setLoadError(null)
      setCodes(data.codes ?? [])
      setOffices(data.offices ?? [])
      setCourses(data.courses ?? [])
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load group codes.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // Initial load; state is set only after the request resolves
    fetch('/api/admin/group-codes')
      .then(async res => {
        const data = await res.json()
        if (!res.ok) throw new Error(data.error ?? 'Could not load group codes.')
        setCodes(data.codes ?? [])
        setOffices(data.offices ?? [])
        setCourses(data.courses ?? [])
      })
      .catch(err => setLoadError(err instanceof Error ? err.message : 'Could not load group codes.'))
      .finally(() => setLoading(false))
  }, [])

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setFormError(null)
    setCreated(null)
    try {
      const res = await fetch('/api/admin/group-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code, percentOff: Number(percentOff), maxUses: Number(maxUses), expiresDate,
          officeId: officeId || undefined, courseIds, notes: notes.trim() || undefined,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error ?? 'Could not create the code.')
      setCreated(data.code)
      setCode('')
      setNotes('')
      setOfficeId('')
      await load()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setSaving(false)
    }
  }

  async function toggleActive(row: GroupCodeRow) {
    const next = row.active === false
    setCodes(cs => cs.map(c => c._id === row._id ? { ...c, active: next } : c))
    const res = await fetch('/api/admin/group-codes', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: row._id, active: next }),
    })
    if (!res.ok) setCodes(cs => cs.map(c => c._id === row._id ? { ...c, active: row.active } : c))
  }

  function statusOf(row: GroupCodeRow): { label: string; bg: string; color: string } {
    if (row.active === false) return { label: 'Inactive', bg: 'rgba(107,114,128,0.1)', color: '#6b7280' }
    if (new Date(row.expiresAt) < new Date()) return { label: 'Expired', bg: 'rgba(107,114,128,0.1)', color: '#6b7280' }
    if (row.usesCount >= row.maxUses) return { label: 'Used up', bg: 'rgba(55,138,221,0.12)', color: '#378ADD' }
    return { label: 'Active', bg: 'rgba(22,163,74,0.1)', color: '#16a34a' }
  }

  return (
    <div className="rounded-2xl bg-white overflow-hidden mb-8" style={{ border: '1.5px solid rgba(30,53,96,0.09)' }}>
      <div className="px-6 py-4 border-b flex items-center justify-between gap-4" style={{ borderColor: 'rgba(30,53,96,0.08)' }}>
        <div>
          <h2 className="text-sm font-bold" style={{ color: '#1E3560', fontFamily: 'var(--font-montserrat), sans-serif' }}>
            Office Group Codes
          </h2>
          <p className="text-xs mt-0.5" style={{ color: 'rgba(43,48,58,0.5)' }}>
            Percent off online courses for staff at one office. Entered in the Redeem Code box; a use counts when payment completes.
          </p>
        </div>
        <button
          onClick={() => { setShowForm(v => !v); setFormError(null); setCreated(null) }}
          className="rounded-lg px-4 py-2 text-sm font-bold text-white transition-opacity hover:opacity-90 shrink-0"
          style={{ backgroundColor: '#1E3560' }}
        >
          Create Group Code
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="px-6 py-5 border-b" style={{ borderColor: 'rgba(30,53,96,0.08)', backgroundColor: 'rgba(30,53,96,0.03)' }}>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-4">
            <div>
              <label className="block text-xs font-semibold mb-1.5" style={{ color: '#1E3560' }}>Code <span style={{ color: '#378ADD' }}>*</span></label>
              <input value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="e.g. PARKDENTAL15" maxLength={24}
                className="w-full rounded-lg px-3 py-2.5 text-sm border focus:outline-none font-mono" style={inputStyle} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5" style={{ color: '#1E3560' }}>Percent Off</label>
              <select value={percentOff} onChange={e => setPercentOff(e.target.value)}
                className="w-full rounded-lg px-3 py-2.5 text-sm border focus:outline-none" style={inputStyle}>
                <option value="10">10%</option>
                <option value="15">15%</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5" style={{ color: '#1E3560' }}>Max Uses</label>
              <input type="number" min={1} max={100} value={maxUses} onChange={e => setMaxUses(e.target.value)}
                className="w-full rounded-lg px-3 py-2.5 text-sm border focus:outline-none" style={inputStyle} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5" style={{ color: '#1E3560' }}>Expires (end of day)</label>
              <input type="date" value={expiresDate} onChange={e => setExpiresDate(e.target.value)}
                className="w-full rounded-lg px-3 py-2.5 text-sm border focus:outline-none" style={inputStyle} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div>
              <label className="block text-xs font-semibold mb-1.5" style={{ color: '#1E3560' }}>
                Dental Office <span className="font-normal" style={{ color: 'rgba(43,48,58,0.4)' }}>(optional, credits the Office Outreach leaderboard)</span>
              </label>
              <select value={officeId} onChange={e => setOfficeId(e.target.value)}
                className="w-full rounded-lg px-3 py-2.5 text-sm border focus:outline-none" style={inputStyle}>
                <option value="">No office</option>
                {offices.map(o => <option key={o._id} value={o._id}>{o.name}{o.city ? ` (${o.city})` : ''}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5" style={{ color: '#1E3560' }}>Notes <span className="font-normal" style={{ color: 'rgba(43,48,58,0.4)' }}>(optional)</span></label>
              <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="e.g. Office manager: Jane"
                className="w-full rounded-lg px-3 py-2.5 text-sm border focus:outline-none" style={inputStyle} />
            </div>
          </div>
          <fieldset className="mb-4">
            <legend className="block text-xs font-semibold mb-1.5" style={{ color: '#1E3560' }}>
              Courses <span className="font-normal" style={{ color: 'rgba(43,48,58,0.4)' }}>(none ticked = any online course)</span>
            </legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {courses.map(c => (
                <label key={c._id} className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: '#2B303A' }}>
                  <input type="checkbox" checked={courseIds.includes(c._id)}
                    onChange={e => setCourseIds(ids => e.target.checked ? [...ids, c._id] : ids.filter(x => x !== c._id))} />
                  {c.title}{c.price != null ? ` ($${c.price})` : ''}
                </label>
              ))}
            </div>
          </fieldset>
          {formError && <p className="mb-3 text-xs" style={{ color: '#dc2626' }}>{formError}</p>}
          {created && (
            <div className="mb-3 rounded-lg px-3 py-2.5 text-xs" style={{ backgroundColor: 'rgba(22,163,74,0.07)', border: '1px solid rgba(22,163,74,0.25)', color: '#15803d' }}>
              Code <code className="font-bold" style={{ color: '#1E3560' }}>{created}</code> created. Send it to the office; staff enter it in the Redeem Code box when they register.
            </div>
          )}
          <div className="flex gap-3">
            <button type="submit" disabled={saving}
              className="rounded-lg px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60" style={{ backgroundColor: '#1E3560' }}>
              {saving ? 'Creating…' : 'Create Code'}
            </button>
            <button type="button" onClick={() => setShowForm(false)}
              className="rounded-lg px-4 py-2.5 text-sm font-semibold border"
              style={{ borderColor: 'rgba(30,53,96,0.2)', color: 'rgba(30,53,96,0.55)' }}>
              Close
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="px-6 py-8 text-center text-sm" style={{ color: 'rgba(43,48,58,0.45)' }}>Loading…</div>
      ) : loadError ? (
        <div className="px-6 py-8 text-center text-sm" style={{ color: '#dc2626' }}>{loadError}</div>
      ) : codes.length === 0 ? (
        <div className="px-6 py-8 text-center text-sm" style={{ color: 'rgba(43,48,58,0.45)' }}>No group codes yet.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr style={{ borderBottom: '1px solid rgba(30,53,96,0.07)' }}>
                {['Code', 'Office', '% Off', 'Uses', 'Courses', 'Expires', 'Status', ''].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-[10px] font-bold uppercase tracking-wider" style={{ color: 'rgba(43,48,58,0.4)', whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {codes.map(row => {
                const st = statusOf(row)
                const open = expanded === row._id
                return (
                  <tr key={row._id} style={{ borderBottom: '1px solid rgba(30,53,96,0.05)', verticalAlign: 'top' }}>
                    <td className="px-4 py-3">
                      <code className="text-xs font-bold" style={{ color: '#1E3560' }}>{row.code}</code>
                      {row.createdBy && <span className="block text-[11px]" style={{ color: 'rgba(43,48,58,0.45)' }}>by {row.createdBy}</span>}
                      {row.notes && <span className="block text-[11px]" style={{ color: 'rgba(43,48,58,0.55)' }}>{row.notes}</span>}
                    </td>
                    <td className="px-4 py-3 text-xs" style={{ color: '#1E3560' }}>
                      {row.officeName ?? <span style={{ color: 'rgba(43,48,58,0.35)' }}>—</span>}
                      {row.officeCity && <span className="block text-[11px]" style={{ color: 'rgba(43,48,58,0.5)' }}>{row.officeCity}</span>}
                    </td>
                    <td className="px-4 py-3 font-bold" style={{ color: '#E67E22' }}>{row.percentOff}%</td>
                    <td className="px-4 py-3 text-xs" style={{ whiteSpace: 'nowrap' }}>
                      <button type="button" onClick={() => setExpanded(open ? null : row._id)} className="font-semibold" style={{ color: '#378ADD' }}
                        disabled={!row.redemptions?.length}>
                        {row.usesCount} / {row.maxUses}
                      </button>
                      {open && row.redemptions?.map((r, i) => (
                        <span key={i} className="block text-[11px] mt-1" style={{ color: 'rgba(43,48,58,0.6)' }}>
                          {r.redeemedBy} · {r.courseName} · −${(r.discountDollars ?? 0).toFixed(2)} · {formatDate(r.redeemedAt)}
                        </span>
                      ))}
                    </td>
                    <td className="px-4 py-3 text-[11px] max-w-[220px]" style={{ color: 'rgba(43,48,58,0.65)' }}>
                      {row.courseTitles?.length ? row.courseTitles.join('; ') : 'Any online course'}
                    </td>
                    <td className="px-4 py-3 text-xs" style={{ color: 'rgba(43,48,58,0.6)', whiteSpace: 'nowrap' }}>{formatDate(row.expiresAt)}</td>
                    <td className="px-4 py-3">
                      <span className="text-[11px] font-bold px-2.5 py-1 rounded-full" style={{ backgroundColor: st.bg, color: st.color, whiteSpace: 'nowrap' }}>{st.label}</span>
                    </td>
                    <td className="px-4 py-3">
                      <button type="button" onClick={() => toggleActive(row)} className="text-[11px] font-semibold" style={{ color: '#378ADD', whiteSpace: 'nowrap' }}>
                        {row.active === false ? 'Turn on' : 'Turn off'}
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
