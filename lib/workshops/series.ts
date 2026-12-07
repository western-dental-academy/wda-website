// Multi-session event series sold per session or as a bundle ("All 3 sessions").
// Keys must match the Sanity workshopOffering title exactly.

export const BEYOND_THE_CLINIC = 'Beyond the Clinic: Financial Foundations for Dental Professionals'

export interface WorkshopSeries {
  /** Price of one session (CAD) */
  sessionPrice: number
  /** Price of the whole series when bought together (CAD) */
  bundlePrice: number
  /** Number of sessions in the series; the bundle is offered only while all of them are still upcoming */
  sessions: number
  /** Label shown in the date picker, e.g. "All 3 sessions" */
  bundleLabel: string
}

export const WORKSHOP_SERIES: Record<string, WorkshopSeries> = {
  [BEYOND_THE_CLINIC]: { sessionPrice: 25, bundlePrice: 60, sessions: 3, bundleLabel: 'All 3 sessions' },
}

/** Value used in the date picker for "register for every session" */
export const ALL_SESSIONS_VALUE = '__all-sessions__'

/**
 * Applies bundle pricing in place. For each person (email) and series, when the
 * cart holds every session of the series, the session prices are lowered so they
 * add up to the bundle price (e.g. $25 + $25 + $10 = $60). Returns the items that
 * were bundled, keyed by "email|series", so callers can show one line per bundle.
 */
export function applySeriesBundles<T extends { email: string; workshopName: string; workshopDateId?: string; price: number }>(
  items: T[],
): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const series = WORKSHOP_SERIES[item.workshopName]
    if (!series) continue
    const key = `${item.email.trim().toLowerCase()}|${item.workshopName}`
    const group = groups.get(key) ?? []
    group.push(item)
    groups.set(key, group)
  }
  const bundled = new Map<string, T[]>()
  for (const [key, group] of groups) {
    const series = WORKSHOP_SERIES[group[0].workshopName]
    const distinctDates = new Set(group.map(i => i.workshopDateId).filter(Boolean))
    if (distinctDates.size < series.sessions) continue
    let remaining = series.bundlePrice
    for (const item of group) {
      item.price = Math.max(0, Math.min(item.price, remaining))
      remaining -= item.price
    }
    bundled.set(key, group)
  }
  return bundled
}
