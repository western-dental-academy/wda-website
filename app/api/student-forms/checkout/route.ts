import { NextRequest } from 'next/server'
import { createCheckout } from '@/lib/payments/checkout'
import { fmtMoney } from '@/lib/studentForms/shared'
import { formsClient, getForm, payUrlFor, siteUrl } from '@/lib/studentForms/server'

const bad = (error: string, status = 400) => Response.json({ error }, { status })

// POST { id, token } — starts checkout for an approved extension's fee,
// from the link staff sent from the WDA Hub
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const form = b?.id ? await getForm(String(b.id)) : null
  if (!form || !form.payToken || form.payToken !== b.token) {
    return bad('This payment link is not valid. Please contact us for a new one.', 404)
  }
  if (form.feeStatus === 'paid' || form.extensionAppliedAt) return bad('This extension fee has already been paid. Thank you!', 409)
  if (form.status !== 'payment-requested' || !form.feeAmount) {
    return bad('This payment link is no longer active. Please contact us.', 409)
  }

  try {
    const base = siteUrl()
    const [firstName, ...rest] = form.fullName.split(' ')
    const { url, sessionId } = await createCheckout({
      flow: 'course-extension',
      lineItems: [{
        name: `${form.courseName}: Course Extension (${form.approvedDays} days)`,
        description: `Extension fee, 15% of the course cost (${fmtMoney(form.feeAmount)})`,
        amountCents: Math.round(form.feeAmount * 100),
      }],
      customerEmail: form.email,
      customer: { firstName, lastName: rest.join(' '), phone: form.phone },
      metadata: { studentFormId: form._id, enrollmentId: form.enrollmentId, courseName: form.courseName },
      successUrl: `${base}/courses/extend/success?session_id={SESSION}`,
      cancelUrl: `${payUrlFor(form._id, form.payToken)}&cancelled=1`,
    })
    await formsClient.patch(form._id).set({ checkoutSessionId: sessionId }).commit()
    return Response.json({ url })
  } catch (err) {
    console.error('Extension fee checkout error:', err)
    return bad('Could not start checkout. Please try again.', 500)
  }
}
