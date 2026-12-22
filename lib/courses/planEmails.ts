// Pay in 3 emails shared by the daily cron, payment fulfilment and course
// completion.
import { Resend } from 'resend'
import {
  balanceOwingCents, fmtCents, instalmentPayUrl, nextUnpaid, type PaymentPlan,
} from '@/lib/courses/paymentPlan'

const resend = new Resend(process.env.RESEND_API_KEY)

export const PLAN_EMAIL_FROM = 'Western Dental Academy <info@westerndentalacademy.com>'

export function planStaffEmail(): string {
  return process.env.PAYMENT_PLAN_STAFF_EMAIL?.trim() || 'info@westerndentalacademy.com'
}

// Resend reports a refused email in its result instead of throwing, so check
// for it. Callers can then leave the email unsent and try again later.
export async function sendOrThrow(message: { to: string; subject: string; html: string }): Promise<void> {
  const { error } = await resend.emails.send({ from: PLAN_EMAIL_FROM, ...message })
  if (error) throw new Error(`Email not sent (${error.name}): ${error.message}`)
}

// Tells a learner who finished a course early that their certificate is
// waiting for the rest of their payments.
export async function sendCertificateHeldEmail(opts: {
  ownerId: string
  plan: PaymentPlan
  courseName: string
  firstName?: string
  email: string
}): Promise<void> {
  const next = nextUnpaid(opts.plan)
  if (!next) return
  await sendOrThrow({
    to: opts.email,
    subject: `You've completed ${opts.courseName}`,
    html: `
<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
  <div style="background-color:#0D3B6E;padding:28px 32px;">
    <h1 style="color:#ffffff;margin:0;font-size:20px;font-weight:700;">Course Completed</h1>
    <p style="color:rgba(255,255,255,0.5);margin:8px 0 0;font-size:13px;">Western Dental Academy</p>
  </div>
  <div style="padding:32px;background:#ffffff;border:1px solid #e5e7eb;">
    <p style="color:#0D3B6E;font-size:15px;margin:0 0 16px;">Hi ${opts.firstName || 'there'},</p>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 20px;">
      Congratulations on completing <strong>${opts.courseName}</strong>! Your Certificate of Completion is ready and will be
      emailed to you once your payment plan is paid in full. Your remaining balance is <strong>${fmtCents(balanceOwingCents(opts.plan))}</strong>.
      You can keep to your payment dates, or pay early any time.
    </p>
    <div style="text-align:center;margin:0 0 24px;">
      <a href="${instalmentPayUrl(opts.ownerId, next.number)}" style="background-color:#E67E22;color:#ffffff;padding:14px 32px;border-radius:8px;text-decoration:none;font-weight:bold;font-size:15px;display:inline-block;">
        Pay ${fmtCents(next.amountCents)}
      </a>
    </div>
    <p style="color:#6b7280;font-size:13px;line-height:1.6;margin:0;">
      Questions? Contact us at <a href="mailto:info@westerndentalacademy.com" style="color:#378ADD;">info@westerndentalacademy.com</a> or 587-269-1644.
    </p>
  </div>
  <div style="padding:16px 32px;background:#F4F7F9;text-align:center;">
    <p style="color:#9ca3af;font-size:11px;margin:0;">Western Dental Academy — westerndentalacademy.com</p>
  </div>
</div>`,
  })
}
