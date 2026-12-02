// Course access extension fulfilment. Shared by /courses/extend/success and
// the payment webhooks. Safe to call more than once.
import { createClient } from '@sanity/client'
import type { CheckoutSession } from '@/lib/payments/checkout'
import { applyExtension, fulfilExtensionFee } from '@/lib/studentForms/server'

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
  dataset:   process.env.NEXT_PUBLIC_SANITY_DATASET!,
  token:     process.env.SANITY_API_TOKEN!,
  apiVersion: '2024-01-01',
  useCdn: false,
})

export async function fulfilCourseExtension(session: CheckoutSession): Promise<{ newExpiresAt: string; courseName: string } | null> {
  if (!session.paid) return null

  const m = session.metadata ?? {}

  // Fee for an extension approved through the Course Extension Request form
  if (m.studentFormId) return fulfilExtensionFee(m.studentFormId, session.id)

  const enrollmentId       = m.enrollmentId       ?? ''
  const accessDurationDays = parseInt(m.accessDurationDays ?? '365', 10)
  const courseName         = m.courseName         ?? 'your course'

  if (!enrollmentId) return null

  // Idempotency: skip if already processed
  const existing = await client.fetch<{
    extensionStripeSessionId?: string
    accessExpiresAt?: string
    status?: string
    moodleUserId?: number
    moodleCourseId?: number
  } | null>(
    `*[_id == $id][0]{ extensionStripeSessionId, accessExpiresAt, status, moodleUserId, "moodleCourseId": course->moodleCourseId }`,
    { id: enrollmentId }
  )

  let newExpiresAt: string

  if (existing?.extensionStripeSessionId === session.id && existing.accessExpiresAt) {
    newExpiresAt = existing.accessExpiresAt
  } else {
    // Extends the enrolment (and every unfinished subject of a certificate
    // bundle) in Sanity and Moodle
    newExpiresAt = await applyExtension(enrollmentId, accessDurationDays)
    await client.patch(enrollmentId).set({ extensionStripeSessionId: session.id }).commit()
  }

  return { newExpiresAt, courseName }
}
