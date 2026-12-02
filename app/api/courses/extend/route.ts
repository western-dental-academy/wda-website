import { NextRequest } from 'next/server'
import { createClient } from '@sanity/client'
import { createCheckout } from '@/lib/payments/checkout'
import { extensionDaysFor, extensionFee, fmtMoney } from '@/lib/studentForms/shared'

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

  const { enrollmentId } = body as { enrollmentId?: string }
  if (!enrollmentId?.trim()) {
    return Response.json({ error: 'enrollmentId is required.' }, { status: 400 })
  }

  const enrollment = await client.fetch<{
    _id: string
    courseName: string
    status: string
    accessExpiresAt?: string
    student: { email: string; firstName: string }
    course: { _ref: string }
  } | null>(
    `*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && _id == $id][0]{
      _id, courseName, status, accessExpiresAt,
      student{ email, firstName },
      course{ _ref }
    }`,
    { id: enrollmentId }
  )

  if (!enrollment) {
    return Response.json({ error: 'Enrollment not found.' }, { status: 404 })
  }

  // Instant paid extensions are only for courses that haven't expired yet.
  // Once access has run out, learners send a Course Extension Request from
  // the student portal instead, and staff review it.
  const expired = enrollment.status === 'expired' || enrollment.status === 'suspended'
    || (!!enrollment.accessExpiresAt && new Date(enrollment.accessExpiresAt) <= new Date())
  if (expired) {
    return Response.json(
      { error: 'Your access to this course has expired. Please send a Course Extension Request from your student portal.', expired: true },
      { status: 409 },
    )
  }

  // Fetch course price + duration
  const course = await client.fetch<{ price: number; accessDurationDays: number; isCertificate?: boolean } | null>(
    `*[_type == "onlineCourse" && !(_id in path("drafts.**")) && _id == $id][0]{
      price, accessDurationDays, "isCertificate": count(coalesce(includedCourses, [])) > 0
    }`,
    { id: enrollment.course._ref }
  )

  if (!course) {
    return Response.json({ error: 'Course not found.' }, { status: 404 })
  }

  // The extension terms are for Professional Development courses. Certificate
  // learners contact the office until the certificate policy is written.
  if (course.isCertificate) {
    return Response.json(
      { error: 'Please contact us at 587-269-1644 or info@westerndentalacademy.com to extend your certificate.' },
      { status: 409 },
    )
  }

  // Same terms as the Course Extension Request: 15% of the course cost for
  // 30 days (courses of three months or less) or 60 days (longer courses)
  const fee  = extensionFee(course.price)
  const days = extensionDaysFor(course.accessDurationDays)
  if (fee <= 0) {
    return Response.json({ error: 'This course cannot be extended online. Please contact us.' }, { status: 409 })
  }

  const origin = req.headers.get('origin') ?? 'https://westerndentalacademy.com'

  const session = await createCheckout({
    flow: 'course-extension',
    lineItems: [
      {
        name: `${enrollment.courseName} — Access Extension`,
        description: `${days} additional days of access (15% of the course cost, ${fmtMoney(fee)})`,
        amountCents: Math.round(fee * 100),
      },
    ],
    customer: { firstName: enrollment.student.firstName },
    metadata: {
      type:                'course_extension',
      enrollmentId:        enrollment._id,
      accessDurationDays:  String(days),
      courseName:          enrollment.courseName,
    },
    customerEmail: enrollment.student.email,
    successUrl: `${origin}/courses/extend/success?session_id={SESSION}`,
    cancelUrl:  `${origin}/portal`,
  })

  return Response.json({ url: session.url })
}
