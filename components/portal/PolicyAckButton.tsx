'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function PolicyAckButton({ policyId, label }: { policyId: string; label: string }) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function acknowledge() {
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/student-policies/acknowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ policyId }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error ?? 'Something went wrong. Please try again.')
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
      setLoading(false)
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={acknowledge}
        disabled={loading}
        className="w-full sm:w-auto rounded-lg px-5 py-3 text-sm font-bold text-white text-left disabled:opacity-60"
        style={{ backgroundColor: '#0D3B6E' }}
      >
        {loading ? 'Saving…' : `✓ ${label}`}
      </button>
      {error && <p className="text-xs mt-2" style={{ color: '#b91c1c' }} role="alert">{error}</p>}
    </div>
  )
}
