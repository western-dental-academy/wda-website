// Pay in 3, daily (vercel.json): emails each learner a payment link a few days
// before payments 2 and 3 are due, tells them and staff when a payment is a few
// days late, and emails any certificate still held once a plan is paid off.
// Nothing is suspended automatically: staff decide in the WDA Hub.
import { createClient } from '@sanity/client'
import { Resend } from 'resend'
import {
  PLAN_OVERDUE_DAYS, PLAN_REMINDER_DAYS_BEFORE, addDays, albertaToday, balanceOwingCents,
  fmtCents, fmtPlanDate, instalmentPayUrl, type PaymentPlan, type PlanInstalment,
} from '@/lib/courses/paymentPlan'
import { planStaffEmail, releaseHeldCertificates } from '@/lib/courses/instalmentFulfil'

export const maxDuration = 60

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
  dataset:   process.env.NEXT_PUBLIC_SANITY_DATASET!,
  token:     process.env.SANITY_API_TOKEN!,
  apiVersion: '2024-01-01',
  useCdn: false,
})

const resend = new Resend(process.env.RESEND_API_KEY)

interface PlanEnrollment {
  _id: string
  courseName?: string
  status?: string
  student?: { firstName?: string; lastName?: string; email?: string }
  paymentPlan: PaymentPlan
}

function studentEmailHtml(e: PlanEnrollment, inst: PlanInstalment, overdue: boolean): string {
  const total = e.paymentPlan.instalments.length
  const url = instalmentPayUrl(e._id, inst.number)
  const courseName = e.courseName ?? 'your course'
  return `
<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
  <div style="background-color:#0D3B6E;padding:28px 32px;">
    <h1 style="color:#ffffff;margin:0;font-size:20px;font-weight:700;">${overdue ? 'Payment Reminder' : 'Your Next Payment'}</h1>
    <p style="color:rgba(255,255,255,0.5);margin:8px 0 0;font-size:13px;">Western Dental Academy</p>
  </div>
  <div style="padding:32px;background:#ffffff;border:1px solid #e5e7eb;">
    <p style="color:#0D3B6E;font-size:15px;margin:0 0 16px;">Hi ${e.student?.firstName || 'there'},</p>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 20px;">
      ${overdue
        ? `Payment ${inst.number} of ${total} (<strong>${fmtCents(inst.amountCents)}</strong>) for <strong>${courseName}</strong> was due on ${fmtPlanDate(inst.dueDate)}. Please make it as soon as you can so your course access stays open.`
        : `Payment ${inst.number} of ${total} (<strong>${fmtCents(inst.amountCents)}</strong>) for <strong>${courseName}</strong> is due on <strong>${fmtPlanDate(inst.dueDate)}</strong>.`}
    </p>
    <div style="text-align:center;margin:0 0 24px;">
      <a href="${url}" style="background-color:#E67E22;color:#ffffff;padding:14px 32px;border-radius:8px;text-decoration:none;font-weight:bold;font-size:15px;display:inline-block;">
        Pay ${fmtCents(inst.amountCents)}
      </a>
    </div>
    <p style="color:#6b7280;font-size:13px;line-height:1.6;margin:0;">
      Need to talk about your payments? Contact us at <a href="mailto:info@westerndentalacademy.com" style="color:#378ADD;">info@westerndentalacademy.com</a> or 587-269-1644.
    </p>
  </div>
  <div style="padding:16px 32px;background:#F4F7F9;text-align:center;">
    <p style="color:#9ca3af;font-size:11px;margin:0;">Western Dental Academy — westerndentalacademy.com</p>
  </div>
</div>`
}

export async function GET(req: Request) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const today = albertaToday()
  const remindBy = addDays(today, PLAN_REMINDER_DAYS_BEFORE)
  const overdueBy = addDays(today, -PLAN_OVERDUE_DAYS)
  let reminders = 0, overdue = 0, released = 0, failed = 0

  try {
    // Plans whose first payment went through and that still owe something
    const plans = await client.fetch<PlanEnrollment[]>(
      `*[_type == "courseEnrollment" && !(_id in path("drafts.**"))
         && defined(paymentPlan.instalments) && paymentPlan.complete != true
         && stripePaymentStatus == "paid"]{
        _id, courseName, status, student, paymentPlan
      }`,
    )

    for (const e of plans) {
      if (!e.student?.email) continue
      for (const inst of e.paymentPlan.instalments ?? []) {
        if (inst.status === 'paid' || inst.number === 1) continue
        const key = inst._key
        try {
          if (!inst.reminderSentAt && inst.dueDate <= remindBy && inst.dueDate >= today) {
            await resend.emails.send({
              from: 'Western Dental Academy <info@westerndentalacademy.com>',
              to: e.student.email,
              subject: `Payment ${inst.number} of ${e.paymentPlan.instalments.length} due ${fmtPlanDate(inst.dueDate)} — ${e.courseName ?? 'your course'}`,
              html: studentEmailHtml(e, inst, false),
            })
            await client.patch(e._id).set({ [`paymentPlan.instalments[_key=="${key}"].reminderSentAt`]: new Date().toISOString() }).commit()
            reminders++
          } else if (!inst.overdueNoticeSentAt && inst.dueDate <= overdueBy) {
            await resend.emails.send({
              from: 'Western Dental Academy <info@westerndentalacademy.com>',
              to: e.student.email,
              subject: `Payment reminder — ${e.courseName ?? 'your course'}`,
              html: studentEmailHtml(e, inst, true),
            })
            const name = `${e.student.firstName ?? ''} ${e.student.lastName ?? ''}`.trim()
            await resend.emails.send({
              from: 'Western Dental Academy <info@westerndentalacademy.com>',
              to: planStaffEmail(),
              subject: `Pay in 3 payment overdue: ${name} (${e.courseName ?? 'course'})`,
              html: `<p>${name} (${e.student.email}) has not made payment ${inst.number} of ${e.paymentPlan.instalments.length} (${fmtCents(inst.amountCents)}), due ${fmtPlanDate(inst.dueDate)}. They were emailed a reminder today.</p>`
                + `<p>Balance owing: ${fmtCents(balanceOwingCents(e.paymentPlan))}. Their online access is still open. If you decide to pause it, use Suspend on their enrolment in the WDA Hub (Courses tab), and Reactivate once they pay.</p>`,
            })
            await client.patch(e._id).set({ [`paymentPlan.instalments[_key=="${key}"].overdueNoticeSentAt`]: new Date().toISOString() }).commit()
            overdue++
          }
        } catch (err) {
          failed++
          console.error('Payment plan cron error:', e._id, inst.number, err)
        }
        break // one email per plan per day, for its earliest unpaid payment
      }
    }

    // Certificates held while a plan was owing, now that it is paid off
    const held = await client.fetch<Array<{ owner?: string }>>(
      `*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && certificateHeld == true]{
        "owner": select(defined(paymentPlan.instalments) => _id, parentEnrollment._ref)
      }`,
    )
    const owners = [...new Set(held.map(h => h.owner).filter((o): o is string => !!o))]
    for (const owner of owners) {
      const plan = await client.fetch<PaymentPlan | null>(`*[_id == $id][0].paymentPlan`, { id: owner })
      if (plan && balanceOwingCents(plan) === 0) {
        try {
          released += await releaseHeldCertificates(owner)
        } catch (err) {
          failed++
          console.error('Held certificate release error:', owner, err)
        }
      }
    }

    return Response.json({ success: true, reminders, overdue, released, failed })
  } catch (error) {
    console.error('Payment plan cron error:', error)
    return Response.json({ error: String(error) }, { status: 500 })
  }
}
