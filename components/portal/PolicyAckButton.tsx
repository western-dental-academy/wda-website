'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

// The acknowledgement button on a policy page. It stays off until the learner
// has scrolled to the end of the policy (the element with id endMarkerId).
export default function PolicyAckButton({
  policyId,
  label,
  endMarkerId = 'policy-end',
}: {
  policyId: string
  label: string
  endMarkerId?: string
}) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [readToEnd, setReadToEnd] = useState(false)

  useEffect(() => {
    const marker = document.getElementById(endMarkerId)
    if (!marker || typeof IntersectionObserver === 'undefined') {
      // No way to tell where the learner is on the page, so don't block them
      const frame = requestAnimationFrame(() => setReadToEnd(true))
      return () => cancelAnimationFrame(frame)
    }
    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) {
          setReadToEnd(true)
          observer.disconnect()
        }
      },
      { threshold: 1 },
    )
    observer.observe(marker)
    return () => observer.disconnect()
  }, [endMarkerId])

  async function acknowledge() {
    if (!readToEnd) return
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
        disabled={loading || !readToEnd}
        aria-disabled={loading || !readToEnd}
        className="w-full sm:w-auto rounded-lg px-5 py-3 text-sm font-bold text-white text-left disabled:opacity-50 disabled:cursor-not-allowed"
        style={{ backgroundColor: '#0D3B6E' }}
      >
        {loading ? 'Saving…' : `✓ ${label}`}
      </button>
      {!readToEnd && (
        <p className="text-xs mt-2" style={{ color: 'rgba(43,48,58,0.65)' }}>
          Please read the whole policy. This button turns on when you reach the end.
        </p>
      )}
      {error && <p className="text-xs mt-2" style={{ color: '#b91c1c' }} role="alert">{error}</p>}
    </div>
  )
}
