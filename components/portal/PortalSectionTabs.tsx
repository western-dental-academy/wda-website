'use client'

import { useState, type ReactNode } from 'react'

export interface PortalSection {
  id: string
  label: string
  content: ReactNode
  // Small count shown on the tab, e.g. policies waiting for acknowledgement
  badge?: number
}

// Tab bar in the same style as the WDA Hub (admin dashboard)
export default function PortalSectionTabs({ sections, initialTab }: { sections: PortalSection[]; initialTab?: string }) {
  const [active, setActive] = useState(
    () => sections.find(s => s.id === initialTab?.toLowerCase())?.id ?? sections[0]?.id,
  )
  const current = sections.find(s => s.id === active) ?? sections[0]
  if (!current) return null

  return (
    <div className="max-w-4xl mx-auto px-6 py-8">
      <div
        className="flex gap-1.5 overflow-x-auto pb-1 mb-8"
        role="tablist"
        aria-label="Student portal sections"
        style={{ scrollbarWidth: 'none' }}
      >
        {sections.map(s => {
          const on = s.id === current.id
          return (
            <button
              key={s.id}
              role="tab"
              aria-selected={on}
              onClick={() => {
                setActive(s.id)
                const url = new URL(window.location.href)
                url.searchParams.set('tab', s.id)
                window.history.replaceState(null, '', url)
              }}
              className="shrink-0 rounded-lg px-5 py-2.5 text-sm font-bold transition-all duration-150 flex items-center gap-2"
              style={{
                backgroundColor: on ? '#1E3560' : 'rgba(30,53,96,0.06)',
                color: on ? '#ffffff' : 'rgba(30,53,96,0.6)',
              }}
            >
              {s.label}
              {!!s.badge && (
                <span
                  className="rounded-full px-1.5 text-[11px] leading-5 min-w-5 text-center"
                  style={{ backgroundColor: '#E67E22', color: '#fff' }}
                >
                  {s.badge}
                </span>
              )}
            </button>
          )
        })}
      </div>
      <div role="tabpanel" className="flex flex-col gap-6">{current.content}</div>
    </div>
  )
}
