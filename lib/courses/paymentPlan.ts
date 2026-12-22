// Pay in 3 for online courses: the first payment at registration, the second
// 30 days later and the third 60 days later. Online access opens with the first
// payment; the in-person practical and the Certificate of Completion wait until
// the last one. Courses offer it when `paymentPlanAvailable` is on in Sanity.
//
// The plan lives on the courseEnrollment that carries the payment (the
// certificate bundle's parent enrolment, or the single course enrolment) as
// `paymentPlan.instalments[]`, keyed i1, i2, i3.
//
// Clover checkout links expire after 15 minutes, so emails link to
// /api/courses/instalment, which makes a fresh checkout each time it is opened.
// The link carries an HMAC token so it can't be guessed from an enrolment id.
import crypto from 'crypto'
import { createClient } from '@sanity/client'
import {
  PLAN_INTERVAL_DAYS, splitInstalments, albertaToday, addDays, fmtPlanDate, fmtCents,
} from './paymentPlanShared'

export * from './paymentPlanShared'

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
  dataset:   process.env.NEXT_PUBLIC_SANITY_DATASET!,
  token:     process.env.SANITY_API_TOKEN!,
  apiVersion: '2024-01-01',
  useCdn: false,
})

export interface PlanInstalment {
  _key: string
  number: number
  amountCents: number
  dueDate: string          // YYYY-MM-DD (Alberta)
  status: 'due' | 'paid'
  paidAt?: string
  checkoutId?: string
  reminderSentAt?: string
  overdueNoticeSentAt?: string   // the most recent one
  overdueNoticeCount?: number
}

export interface PaymentPlan {
  totalCents: number
  instalments: PlanInstalment[]
  complete?: boolean
  completedAt?: string
  // Checkouts that paid an instalment that was already paid (staff are emailed to refund them)
  duplicateCheckoutIds?: string[]
}

export function buildPaymentPlan(totalCents: number, start = albertaToday()): PaymentPlan {
  const amounts = splitInstalments(totalCents)
  return {
    totalCents,
    instalments: amounts.map((amountCents, i) => ({
      _key: `i${i + 1}`,
      number: i + 1,
      amountCents,
      dueDate: addDays(start, i * PLAN_INTERVAL_DAYS),
      status: 'due' as const,
    })),
    complete: false,
  }
}

function planSecret(): string {
  const s = process.env.PAYMENT_PLAN_SECRET || process.env.CRON_SECRET
  if (!s) throw new Error('PAYMENT_PLAN_SECRET (or CRON_SECRET) is not set')
  return s
}

export function instalmentToken(enrollmentId: string, number: number): string {
  return crypto.createHmac('sha256', planSecret()).update(`${enrollmentId}:${number}`).digest('hex').slice(0, 32)
}

export function verifyInstalmentToken(enrollmentId: string, number: number, token: string): boolean {
  if (!token) return false
  const expected = Buffer.from(instalmentToken(enrollmentId, number))
  const given = Buffer.from(token.toLowerCase())
  return expected.length === given.length && crypto.timingSafeEqual(expected, given)
}

export function instalmentPayUrl(enrollmentId: string, number: number, origin?: string): string {
  const site = origin ?? process.env.NEXT_PUBLIC_SITE_URL ?? 'https://westerndentalacademy.com'
  const q = new URLSearchParams({ e: enrollmentId, n: String(number), t: instalmentToken(enrollmentId, number) })
  return `${site}/api/courses/instalment?${q.toString()}`
}

export function nextUnpaid(plan?: PaymentPlan | null): PlanInstalment | null {
  return plan?.instalments?.find(i => i.status !== 'paid') ?? null
}

export function balanceOwingCents(plan?: PaymentPlan | null): number {
  if (!plan || plan.complete) return 0
  return (plan.instalments ?? []).filter(i => i.status !== 'paid').reduce((s, i) => s + (i.amountCents ?? 0), 0)
}

// The plan that governs an enrolment: its own, or its certificate bundle's.
export async function getGoverningPlan(enrollmentId: string): Promise<{ ownerId: string; plan: PaymentPlan } | null> {
  const r = await client.fetch<{ _id: string; paymentPlan?: PaymentPlan; parentId?: string; parentPlan?: PaymentPlan } | null>(
    `*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && _id == $id][0]{
      _id, paymentPlan, "parentId": parentEnrollment._ref, "parentPlan": parentEnrollment->paymentPlan
    }`,
    { id: enrollmentId },
  )
  if (!r) return null
  if (r.paymentPlan?.instalments?.length) return { ownerId: r._id, plan: r.paymentPlan }
  if (r.parentId && r.parentPlan?.instalments?.length) return { ownerId: r.parentId, plan: r.parentPlan }
  return null
}

// True while any payment of the governing plan is still unpaid. Certificates
// are held while this is true.
export async function hasBalanceOwing(enrollmentId: string): Promise<boolean> {
  const g = await getGoverningPlan(enrollmentId)
  return !!g && balanceOwingCents(g.plan) > 0
}

// Marks one instalment paid on the enrolment that owns the plan. Returns the
// updated plan. Safe to call more than once for the same payment.
export async function markInstalmentPaid(ownerId: string, number: number, checkoutId: string): Promise<PaymentPlan | null> {
  const key = `i${number}`
  const current = await client.fetch<PaymentPlan | null>(`*[_id == $id][0].paymentPlan`, { id: ownerId })
  const inst = current?.instalments?.find(i => i._key === key)
  if (!current || !inst) return null

  if (inst.status !== 'paid') {
    await client.patch(ownerId).set({
      [`paymentPlan.instalments[_key=="${key}"].status`]: 'paid',
      [`paymentPlan.instalments[_key=="${key}"].paidAt`]: new Date().toISOString(),
      [`paymentPlan.instalments[_key=="${key}"].checkoutId`]: checkoutId,
    }).commit()
  }

  const updated = await client.fetch<PaymentPlan | null>(`*[_id == $id][0].paymentPlan`, { id: ownerId })
  if (updated && !updated.complete && balanceOwingCents(updated) === 0) {
    const completedAt = new Date().toISOString()
    await client.patch(ownerId).set({ 'paymentPlan.complete': true, 'paymentPlan.completedAt': completedAt }).commit()
    return { ...updated, complete: true, completedAt }
  }
  return updated
}

// Plain-text schedule lines, e.g. "Payment 2 of 3: $498.33 due January 21, 2027"
export function scheduleLines(plan: PaymentPlan): string[] {
  return plan.instalments.map(i =>
    `Payment ${i.number} of ${plan.instalments.length}: ${fmtCents(i.amountCents)} ${i.status === 'paid' ? 'paid' : `due ${fmtPlanDate(i.dueDate)}`}`)
}

// The schedule block used in student emails
export function scheduleEmailHtml(plan: PaymentPlan): string {
  return `
    <div style="background:#F4F7F9;border-radius:8px;padding:20px 24px;margin:0 0 20px;">
      <p style="margin:0 0 8px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;color:rgba(13,59,110,0.5);">Your Payment Plan</p>
      <ul style="margin:0;padding-left:18px;color:#374151;font-size:14px;line-height:1.8;">
        ${scheduleLines(plan).map(l => `<li>${l}</li>`).join('')}
      </ul>
      <p style="margin:8px 0 0;color:#6b7280;font-size:13px;line-height:1.6;">We'll email you a link a few days before each payment is due. Your online course is open now. The in-person practical and your Certificate of Completion are available once all payments are made.</p>
    </div>`
}
