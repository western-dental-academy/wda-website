// Pay in 3, daily (vercel.json): emails each learner a payment link a few days
// before payments 2 and 3 are due, tells them and staff when a payment is a few
// days late (weekly, up to three times), and emails any certificate still held once a plan is paid off.
// Nothing is suspended automatically: staff decide in the WDA Hub.
import { createClient } from '@sanity/client'
import {
  PLAN_OVERDUE_DAYS, PLAN_OVERDUE_MAX_NOTICES, PLAN_OVERDUE_REPEAT_DAYS, PLAN_REMINDER_DAYS_BEFORE,
  addDays, albertaToday, balanceOwingCents, fmtCents, fmtPlanDate, instalmentPayUrl, markInstalmentPaid, type PaymentPlan, type PlanInstalment,
} from '@/lib/courses/paymentPlan'
import { planStaffEmail, sendOrThrow } from '@/lib/courses/planEmails'
import { releaseHeldCertificates } from '@/lib/courses/instalmentFulfil'

export const maxDuration = 60

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
  dataset:   process.env.NEXT_PUBLIC_SANITY_DATASET!,
  token:     process.env.SANITY_API_TOKEN!,
  apiVersion: '2024-01-01',
  useCdn: false,
})

interface PlanEnrollment {
  _id: string
  courseName?: string
  status?: string
  stripeSessionId?: string
  student?: { firstName?: string; lastName?: string; email?: string }
  paymentPlan: PaymentPlan
}

// Due once a payment is a few days late, then weekly up to the maximum
function overdueNoticeDue(i: PlanInstalment, today: string, overdueBy: string): boolean {
  if (i.dueDate > overdueBy || (i.overdueNoticeCount ?? 0) >= PLAN_OVERDUE_MAX_NOTICES) return false
  if (!i.overdueNoticeSentAt) return true
  return albertaToday(new Date(i.overdueNoticeSentAt)) <= addDays(today, -PLAN_OVERDUE_REPEAT_DAYS)
}

function studentEmailHtml(e: PlanEnrollment, inst: PlanInstalment, overdue: boolean): string {
  const total = e.paymentPlan.instalments.length
  const url = instalmentPayUrl(e._id, inst.number)
  const courseName = e.courseName ?? 'your course'
  // The link always takes the earliest unpaid payment first
  const first = e.paymentPlan.instalments.find(i => i.number > 1 && i.status !== 'paid') ?? inst
  const earlierNote = first.number < inst.number
    ? ` Payment ${first.number} (${fmtCents(first.amountCents)}) is still unpaid, so the button below takes that one first.`
    : ''
  const accessNote = e.status === 'suspended'
    ? 'Your course access is paused. Please contact us once you have paid so we can reopen it.'
    : 'Please make it as soon as you can so your course access stays open.'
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
        ? `Payment ${inst.number} of ${total} (<strong>${fmtCents(inst.amountCents)}</strong>) for <strong>${courseName}</strong> was due on ${fmtPlanDate(inst.dueDate)}. ${accessNote}${earlierNote}`
        : `Payment ${inst.number} of ${total} (<strong>${fmtCents(inst.amountCents)}</strong>) for <strong>${courseName}</strong> is due on <strong>${fmtPlanDate(inst.dueDate)}</strong>.${earlierNote}`}
    </p>
    <div style="text-align:center;margin:0 0 24px;">
      <a href="${url}" style="background-color:#E67E22;color:#ffffff;padding:14px 32px;border-radius:8px;text-decoration:none;font-weight:bold;font-size:15px;display:inline-block;">
        Pay ${fmtCents(first.amountCents)}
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
        _id, courseName, status, stripeSessionId, student, paymentPlan
      }`,
    )

    for (const e of plans) {
      try {
        // The first payment is made at registration. If recording it failed then, fix it now.
        if (e.paymentPlan.instalments.some(i => i.number === 1 && i.status !== 'paid')) {
          await markInstalmentPaid(e._id, 1, e.stripeSessionId ?? '')
        }
        if (!e.student?.email) continue

        const owing = e.paymentPlan.instalments.filter(i => i.number > 1 && i.status !== 'paid')
        // One email per plan per day. An overdue payment comes first; the next
        // payment's reminder then goes out on a following day.
        const late = owing.find(i => overdueNoticeDue(i, today, overdueBy))
        const upcoming = owing.find(i => !i.reminderSentAt && i.dueDate <= remindBy && i.dueDate >= today)

        if (late) {
          const total = e.paymentPlan.instalments.length
          const name = `${e.student.firstName ?? ''} ${e.student.lastName ?? ''}`.trim()
          const count = (late.overdueNoticeCount ?? 0) + 1
          await sendOrThrow({
            to: planStaffEmail(),
            subject: `Pay in 3 payment overdue: ${name} (${e.courseName ?? 'course'})`,
            html: `<p>${name} (${e.student.email}) has not made payment ${late.number} of ${total} (${fmtCents(late.amountCents)}), due ${fmtPlanDate(late.dueDate)}. They are being emailed reminder ${count} of ${PLAN_OVERDUE_MAX_NOTICES} today.${count === PLAN_OVERDUE_MAX_NOTICES ? ' This is the last automatic reminder for this payment.' : ''}</p>`
              + `<p>Balance owing: ${fmtCents(balanceOwingCents(e.paymentPlan))}. `
              + (e.status === 'suspended'
                ? 'Their online access is suspended. Use Reactivate in the WDA Hub (Courses tab) once they pay.</p>'
                : 'If you decide to pause their online access, use Suspend on this enrolment in the WDA Hub (Courses tab), and Reactivate once they pay. For a certificate, that covers all of its courses.</p>'),
          })
          await sendOrThrow({
            to: e.student.email,
            subject: `Payment reminder — ${e.courseName ?? 'your course'}`,
            html: studentEmailHtml(e, late, true),
          })
          await client.patch(e._id).set({
            [`paymentPlan.instalments[_key=="${late._key}"].overdueNoticeSentAt`]: new Date().toISOString(),
            [`paymentPlan.instalments[_key=="${late._key}"].overdueNoticeCount`]: count,
          }).commit()
          overdue++
        } else if (upcoming) {
          await sendOrThrow({
            to: e.student.email,
            subject: `Payment ${upcoming.number} of ${e.paymentPlan.instalments.length} due ${fmtPlanDate(upcoming.dueDate)} — ${e.courseName ?? 'your course'}`,
            html: studentEmailHtml(e, upcoming, false),
          })
          await client.patch(e._id).set({ [`paymentPlan.instalments[_key=="${upcoming._key}"].reminderSentAt`]: new Date().toISOString() }).commit()
          reminders++
        }
      } catch (err) {
        // Nothing is marked as sent, so the next daily run tries again
        failed++
        console.error('Payment plan cron error:', e._id, err)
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
