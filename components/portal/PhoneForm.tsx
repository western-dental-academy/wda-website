'use client'

import { useState } from 'react'

export default function PhoneForm({ initialPhone }: { initialPhone: string }) {
  const [phone, setPhone] = useState(initialPhone)
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [error, setError] = useState('')

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setState('saving')
    setError('')
    try {
      const res = await fetch('/api/portal/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.')
      setState('saved')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
      setState('error')
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-2">
      <label htmlFor="portal-phone" className="text-sm font-semibold text-[#1E3560]">Phone number</label>
      <div className="flex gap-2 flex-wrap">
        <input
          id="portal-phone"
          type="tel"
          autoComplete="tel"
          value={phone}
          onChange={e => { setPhone(e.target.value); setState('idle') }}
          placeholder="587-555-0123"
          className="flex-1 min-w-[12rem] rounded-lg px-3 py-2 text-sm"
          style={{ border: '1.5px solid rgba(30,53,96,0.15)' }}
        />
        <button
          type="submit"
          disabled={state === 'saving' || !phone.trim() || (phone.trim() === initialPhone.trim() && state === 'idle')}
          className="rounded-lg px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
          style={{ backgroundColor: '#1E3560' }}
        >
          {state === 'saving' ? 'Saving…' : 'Save'}
        </button>
      </div>
      {state === 'saved' && <p className="text-xs font-semibold" style={{ color: '#16a34a' }}>Saved. Thanks for keeping your details up to date.</p>}
      {state === 'error' && <p className="text-xs font-semibold" style={{ color: '#dc2626' }}>{error}</p>}
    </form>
  )
}
