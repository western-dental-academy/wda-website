import { NextRequest } from 'next/server'
import { createClient } from '@sanity/client'
import { createCheckout } from '@/lib/payments/checkout'
import { cleanReferrerEmail } from '@/lib/referrals'
import { referralDiscountCents } from '@/lib/giftCertificates'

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

  const { courseId, firstName, lastName, email, phone, officeId, officeOther, referredByFirstName, referredByLastName, referredByEmail, giftCode } = body as {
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
  } | null>(
    `*[_type == "onlineCourse" && !(_id in path("drafts.**")) && _id == $id && active == true][0]{
      _id, title, price, moodleCourseId, accessDurationDays, hours,
      "isBundle": count(includedCourses) > 0
    }`,
    { id: courseId }
  )

  if (!course) {
    return Response.json({ error: 'Course not found or not active.' }, { status: 404 })
  }

  const priceCents = Math.round(course.price * 100)

  // Referral code (% off). Dollar gift certificates are for events only.
  let referral: { _id: string; code: string; percentOff: number } | null = null
  if (giftCode?.trim()) {
    const code = giftCode.trim().toUpperCase()
    const cert = await client.fetch<{ _id: string; status: string; expiresAt: string; percentOff?: number } | null>(
      `*[_type == "giftCertificate" && !(_id in path("drafts.**")) && code == $code][0]{ _id, status, expiresAt, percentOff }`,
      { code }
    )
    if (!cert) return Response.json({ error: 'Code not found. Please check the code and try again.' }, { status: 400 })
    if (!cert.percentOff) return Response.json({ error: 'Gift certificates can be used for events only. Referral codes work for online courses.' }, { status: 400 })
    if (cert.status !== 'active') return Response.json({ error: 'This referral code has already been used.' }, { status: 400 })
    if (new Date(cert.expiresAt) < new Date()) return Response.json({ error: 'This referral code has expired.' }, { status: 400 })
    referral = { _id: cert._id, code, percentOff: cert.percentOff }
  }
  const discountCents = referral ? referralDiscountCents(priceCents, referral.percentOff) : 0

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
    ...(validOfficeId
      ? { office: { _type: 'reference', _ref: validOfficeId }, officeSource: 'self-reported' }
      : {}),
    officeOther: officeOther?.trim().slice(0, 200) || undefined,
    referredByFirstName: referredByFirstName?.trim().slice(0, 100) || undefined,
    referredByLastName: referredByLastName?.trim().slice(0, 100) || undefined,
    referredByEmail: cleanReferrerEmail(referredByEmail),
    stripePaymentStatus: 'pending',
    enrolledAt: new Date().toISOString(),
  })

  const origin = req.headers.get('origin') ?? 'https://westerndentalacademy.com'

  const session = await createCheckout({
    flow: 'course',
    lineItems: [
      {
        name: course.title,
        description: `${course.isBundle ? 'Online certificate' : 'Online refresher course'} — ${course.accessDurationDays ?? 365} days access`
          + (referral ? ` (referral code ${referral.code}: ${referral.percentOff}% off)` : ''),
        amountCents: priceCents - discountCents,
      },
    ],
    customer: { firstName: firstName.trim(), lastName: lastName.trim(), phone: phone?.trim() },
    metadata: {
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
      ...(referral ? { referralCertId: referral._id, referralDiscountDollars: String(discountCents / 100) } : {}),
    },
    customerEmail: email.trim().toLowerCase(),
    successUrl: `${origin}/courses/success?session_id={SESSION}`,
    cancelUrl:  `${origin}/register`,
  })

  return Response.json({ url: session.url })
}
