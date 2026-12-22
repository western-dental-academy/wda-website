import { NextRequest } from 'next/server'
import { createClient } from '@sanity/client'
import { createCheckout } from '@/lib/payments/checkout'
import { cleanReferrerEmail } from '@/lib/referrals'
import { referralDiscountCents } from '@/lib/giftCertificates'
import { fulfilCourseCheckout } from '@/lib/courses/fulfil'
import { findGroupCode, groupCodeProblem, groupDiscountCents } from '@/lib/groupCodes'
import { buildPaymentPlan, PLAN_INSTALMENTS } from '@/lib/courses/paymentPlan'

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
  dataset:   process.env.NEXT_PUBLIC_SANITY_DATASET!,
  token:     process.env.SANITY_API_TOKEN!,
  apiVersion: '2024-01-01',
  useCdn: false,
})

export async function POST(req: NextRequest) {
  let body: unknown
  try { body = await req.json() } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const { courseId, firstName, lastName, email, phone, officeId, officeOther, referredByFirstName, referredByLastName, referredByEmail, giftCode, paymentPlan } = body as {
    courseId?: string
    firstName?: string
    lastName?: string
    email?: string
    phone?: string
    officeId?: string
    officeOther?: string
    referredByFirstName?: string
    referredByLastName?: string
    referredByEmail?: string
    giftCode?: string
    paymentPlan?: boolean
  }

  if (!courseId || !firstName?.trim() || !lastName?.trim() || !email?.trim()) {
    return Response.json({ error: 'courseId, firstName, lastName, and email are required.' }, { status: 400 })
  }

  // Fetch course from Sanity
  const course = await client.fetch<{
    _id: string
    title: string
    price: number
    moodleCourseId: number
    accessDurationDays: number
    hours: number
    isBundle: boolean
    paymentPlanAvailable?: boolean
  } | null>(
    `*[_type == "onlineCourse" && !(_id in path("drafts.**")) && _id == $id && active == true][0]{
      _id, title, price, moodleCourseId, accessDurationDays, hours,
      "isBundle": count(includedCourses) > 0,
      paymentPlanAvailable
    }`,
    { id: courseId }
  )

  if (!course) {
    return Response.json({ error: 'Course not found or not active.' }, { status: 404 })
  }

  const priceCents = Math.round(course.price * 100)

  // Redeem code (one per checkout): a referral code (% off, single use), a dollar
  // gift certificate (its balance comes off the price; any leftover stays on the
  // certificate), or an office group code (% off the course price, limited uses).
  // The textbook fee (priceNote) is not charged here, so nothing else is discounted.
  let group: { _id: string; code: string; percentOff: number; officeId?: string } | null = null
  let referral: { _id: string; code: string; percentOff: number } | null = null
  let gift: { _id: string; code: string; balanceCents: number } | null = null
  if (giftCode?.trim()) {
    const code = giftCode.trim().toUpperCase()
    const cert = await client.fetch<{ _id: string; status: string; amount: number; remainingBalance?: number; expiresAt: string; percentOff?: number } | null>(
      `*[_type == "giftCertificate" && !(_id in path("drafts.**")) && code == $code][0]{ _id, status, amount, remainingBalance, expiresAt, percentOff }`,
      { code }
    )
    if (!cert) {
      const g = await findGroupCode(code)
      if (!g) return Response.json({ error: 'Code not found. Please check the code and try again.' }, { status: 400 })
      const problem = groupCodeProblem(g, course._id)
      if (problem) return Response.json({ error: problem }, { status: 400 })
      group = { _id: g._id, code: g.code.toUpperCase(), percentOff: g.percentOff, officeId: g.officeId }
    } else {
      if (new Date(cert.expiresAt) < new Date() || cert.status === 'expired') return Response.json({ error: 'This code has expired.' }, { status: 400 })
      if (cert.percentOff) {
        if (cert.status !== 'active') return Response.json({ error: 'This referral code has already been used.' }, { status: 400 })
        referral = { _id: cert._id, code, percentOff: cert.percentOff }
      } else {
        if (cert.status === 'redeemed') return Response.json({ error: 'This gift certificate has already been redeemed.' }, { status: 400 })
        if (cert.status !== 'active' && cert.status !== 'admin') return Response.json({ error: 'This gift certificate is not valid.' }, { status: 400 })
        const balanceCents = Math.round((cert.remainingBalance ?? cert.amount) * 100)
        if (balanceCents <= 0) return Response.json({ error: 'This gift certificate has no remaining balance.' }, { status: 400 })
        gift = { _id: cert._id, code, balanceCents }
      }
    }
  }
  const discountCents = group
    ? groupDiscountCents(priceCents, group.percentOff)
    : referral
    ? referralDiscountCents(priceCents, referral.percentOff)
    : gift ? Math.min(gift.balanceCents, priceCents) : 0

  // Pay in 3: split what is left after any code into three payments
  const chargeCents = priceCents - discountCents
  const wantsPlan = paymentPlan === true && chargeCents > 0
  if (wantsPlan && !course.paymentPlanAvailable) {
    return Response.json({ error: 'Pay in 3 is not available for this course.' }, { status: 400 })
  }
  const plan = wantsPlan ? buildPaymentPlan(chargeCents) : null

  // Only keep an office id that exists (picked from the outreach office list)
  const validOfficeId = officeId
    ? await client.fetch<string | null>(
        `*[_type == "dentalOffice" && !(_id in path("drafts.**")) && _id == $id][0]._id`,
        { id: officeId }
      )
    : null

  // Create a pending enrollment in Sanity (status = 'active' set after payment)
  const enrollment = await client.create({
    _type: 'courseEnrollment',
    student: {
      firstName: firstName.trim(),
      lastName:  lastName.trim(),
      email:     email.trim().toLowerCase(),
      phone:     phone?.trim() || undefined,
    },
    course:     { _type: 'reference', _ref: course._id },
    courseName: course.title,
    // A group code tied to an office credits that office (Office Outreach leaderboard)
    ...(group?.officeId
      ? { office: { _type: 'reference', _ref: group.officeId }, officeSource: 'group-code' }
      : validOfficeId
      ? { office: { _type: 'reference', _ref: validOfficeId }, officeSource: 'self-reported' }
      : {}),
    officeOther: officeOther?.trim().slice(0, 200) || undefined,
    referredByFirstName: referredByFirstName?.trim().slice(0, 100) || undefined,
    referredByLastName: referredByLastName?.trim().slice(0, 100) || undefined,
    referredByEmail: cleanReferrerEmail(referredByEmail),
    ...(group ? {
      groupCode: { _type: 'reference', _ref: group._id },
      groupCodeText: group.code,
      groupCodePercent: group.percentOff,
    } : {}),
    ...(discountCents > 0 ? { discountDollars: discountCents / 100 } : {}),
    ...(plan ? { paymentPlan: plan } : {}),
    stripePaymentStatus: 'pending',
    enrolledAt: new Date().toISOString(),
  })

  const origin = req.headers.get('origin') ?? 'https://westerndentalacademy.com'

  const metadata: Record<string, string> = {
    enrollmentId:       enrollment._id,
    courseId:           course._id,
    courseName:         course.title,
    moodleCourseId:     String(course.moodleCourseId),
    accessDurationDays: String(course.accessDurationDays ?? 365),
    courseHours:        String(course.hours ?? 0),
    studentEmail:       email.trim().toLowerCase(),
    studentFirstName:   firstName.trim(),
    studentLastName:    lastName.trim(),
    studentPhone:       phone?.trim() || '',
    ...(group ? {
      groupCodeId: group._id,
      groupCode: group.code,
      groupPercentOff: String(group.percentOff),
      groupDiscountDollars: String(discountCents / 100),
    } : {}),
    ...(referral ? { referralCertId: referral._id, referralDiscountDollars: String(discountCents / 100) } : {}),
    ...(gift ? {
      giftCertId: gift._id,
      giftDiscountDollars: String(discountCents / 100),
      giftNewRemainingBalance: String(Math.max(0, gift.balanceCents - discountCents) / 100),
    } : {}),
    ...(plan ? { paymentPlan: '1', instalment: '1' } : {}),
  }

  // Gift certificate covers the whole price: enrol now, no card payment
  if (gift && discountCents >= priceCents) {
    await fulfilCourseCheckout({
      id: `gift-${enrollment._id}`,
      provider: 'clover',
      paid: true,
      flow: 'course',
      metadata,
      amountTotalCents: 0,
      customerEmail: email.trim().toLowerCase(),
    })
    return Response.json({ free: true, successUrl: `${origin}/courses/success?enrollment=${enrollment._id}` })
  }

  const session = await createCheckout({
    flow: 'course',
    lineItems: [
      {
        name: course.title,
        description: `${course.isBundle ? 'Online certificate' : 'Online refresher course'} — ${course.accessDurationDays ?? 365} days access`
          + (group ? ` (group code ${group.code}: ${group.percentOff}% off, -$${(discountCents / 100).toFixed(2)} CAD)` : '')
          + (referral ? ` (referral code ${referral.code}: ${referral.percentOff}% off)` : '')
          + (gift ? ` (gift certificate ${gift.code}: -$${discountCents / 100} CAD)` : '')
          + (plan ? ` · Pay in 3: payment 1 of ${PLAN_INSTALMENTS}` : ''),
        amountCents: plan ? plan.instalments[0].amountCents : chargeCents,
      },
    ],
    customer: { firstName: firstName.trim(), lastName: lastName.trim(), phone: phone?.trim() },
    metadata,
    customerEmail: email.trim().toLowerCase(),
    successUrl: `${origin}/courses/success?session_id={SESSION}`,
    cancelUrl:  `${origin}/register`,
  })

  return Response.json({ url: session.url })
}
