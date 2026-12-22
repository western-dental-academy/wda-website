// Pay in 3 helpers with no server dependencies, so the registration form and
// the public course cards can use them too. See lib/courses/paymentPlan.ts.

export const PLAN_INSTALMENTS = 3
export const PLAN_INTERVAL_DAYS = 30
// The reminder email goes out this many days before a payment is due
export const PLAN_REMINDER_DAYS_BEFORE = 5
// Staff hear about a payment this many days after it was due
export const PLAN_OVERDUE_DAYS = 3
// While it stays unpaid, the overdue notice repeats weekly, up to this many times
export const PLAN_OVERDUE_REPEAT_DAYS = 7
export const PLAN_OVERDUE_MAX_NOTICES = 3

// Splits a total into three payments; the last one takes the odd cents.
export function splitInstalments(totalCents: number, count = PLAN_INSTALMENTS): number[] {
  const base = Math.floor(totalCents / count)
  return Array.from({ length: count }, (_, i) => (i === count - 1 ? totalCents - base * (count - 1) : base))
}

// Today's date in Alberta (fixed UTC-6; see CLAUDE.md on America/Regina)
export function albertaToday(now = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'America/Regina' })
}

export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + days))
  return t.toISOString().slice(0, 10)
}

export function fmtPlanDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-CA', {
    timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric',
  })
}

export function fmtCents(cents: number): string {
  return `$${(cents / 100).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
