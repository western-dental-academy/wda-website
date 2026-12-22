// Pay in 3: the link in payment reminder emails and the student portal.
// GET /api/courses/instalment?e=<enrollmentId>&n=<payment number>&t=<token>
// Makes a fresh checkout for that payment and sends the learner to it
// (Clover checkout links only last 15 minutes, so emails can't hold one).
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@sanity/client'
import { createCheckout } from '@/lib/payments/checkout'
import { verifyInstalmentToken, type PaymentPlan } from '@/lib/courses/paymentPlan'

export const dynamic = 'force-dynamic'

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
  dataset:   process.env.NEXT_PUBLIC_SANITY_DATASET!,
  token:     process.env.SANITY_API_TOKEN!,
  apiVersion: '2024-01-01',
  useCdn: false,
})

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin
  const done = (state: string) => NextResponse.redirect(`${origin}/courses/instalment/success?state=${state}`)

  const enrollmentId = req.nextUrl.searchParams.get('e') ?? ''
  const number = parseInt(req.nextUrl.searchParams.get('n') ?? '0', 10)
  const token = req.nextUrl.searchParams.get('t') ?? ''
  if (!enrollmentId || !number || !verifyInstalmentToken(enrollmentId, number, token)) return done('invalid')

  const enrollment = await client.fetch<{
    _id: string
    courseName?: string
    student?: { firstName?: string; lastName?: string; email?: string; phone?: string }
    paymentPlan?: PaymentPlan
  } | null>(
    `*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && _id == $id
       && stripePaymentStatus == "paid"][0]{ _id, courseName, student, paymentPlan }`,
    { id: enrollmentId },
  )
  const instalments = enrollment?.paymentPlan?.instalments ?? []
  const requested = instalments.find(i => i.number === number)
  if (!enrollment || !requested) return done('invalid')
  if (requested.status === 'paid') return done('already-paid')

  // Payments go in order: if an earlier one is still unpaid, take that one first.
  // (Payment 1 was made at registration, or there would be no paid enrolment.)
  const inst = instalments.find(i => i.status !== 'paid' && i.number > 1 && i.number < number) ?? requested
  const total = instalments.length
  const courseName = enrollment.courseName ?? 'Online course'

  let url: string
  try {
    const session = await createCheckout({
      flow: 'course-instalment',
      lineItems: [{
        name: `${courseName} — Payment ${inst.number} of ${total}`,
        description: `Pay in 3: payment ${inst.number} of ${total}`,
        amountCents: inst.amountCents,
      }],
      customer: {
        firstName: enrollment.student?.firstName,
        lastName:  enrollment.student?.lastName,
        phone:     enrollment.student?.phone,
      },
      customerEmail: enrollment.student?.email,
      metadata: {
        type:         'course_instalment',
        enrollmentId: enrollment._id,
        instalment:   String(inst.number),
        courseName,
        studentEmail: enrollment.student?.email ?? '',
      },
      successUrl: `${origin}/courses/instalment/success?session_id={SESSION}`,
      cancelUrl:  `${origin}/portal`,
    })
    url = session.url
  } catch (err) {
    console.error('Instalment checkout error:', enrollment._id, inst.number, err)
    return done('try-again')
  }

  return NextResponse.redirect(url)
}
