import { auth, currentUser } from '@clerk/nextjs/server'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@sanity/client'
import { reactivateUserEnrollment } from '@/lib/moodle'

const ADMIN_EMAILS = [
  'aiden@westerndentalacademy.com',
  'lance@westerndentalacademy.com',
  'ryan@westerndentalacademy.com',
  'jolene@westerndentalacademy.com',
  'alana@westerndentalacademy.com',
  'collette@westerndentalacademy.com',
  'amber@westerndentalacademy.com',
  'tammy@westerndentalacademy.com',
]

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
  dataset:   process.env.NEXT_PUBLIC_SANITY_DATASET!,
  token:     process.env.SANITY_API_TOKEN!,
  apiVersion: '2024-01-01',
  useCdn: false,
})

export async function POST(req: NextRequest) {
  const { userId } = await auth()
  if (!userId) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  const user  = await currentUser()
  const email = user?.emailAddresses[0]?.emailAddress ?? ''
  if (!ADMIN_EMAILS.includes(email)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  let body: unknown
  try { body = await req.json() } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const { enrollmentId } = body as { enrollmentId?: string }
  if (!enrollmentId) return NextResponse.json({ error: 'enrollmentId required' }, { status: 400 })

  const enrollment = await client.fetch<{
    _id: string
    moodleUserId?: number
    moodleCourseId?: number
    accessExpiresAt?: string
    status: string
    children: Array<{ _id: string; moodleUserId?: number; moodleCourseId?: number; accessExpiresAt?: string }>
  } | null>(
    `*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && _id == $id][0]{
      _id, moodleUserId, accessExpiresAt, status,
      "moodleCourseId": course->moodleCourseId,
      "children": *[_type == "courseEnrollment" && !(_id in path("drafts.**")) && parentEnrollment._ref == ^._id && status == "suspended"]{
        _id, accessExpiresAt, "moodleUserId": coalesce(moodleUserId, ^.moodleUserId), "moodleCourseId": course->moodleCourseId
      }
    }`,
    { id: enrollmentId }
  )

  if (!enrollment) return NextResponse.json({ error: 'Enrollment not found' }, { status: 404 })
  if (enrollment.status === 'active') return NextResponse.json({ error: 'Already active' }, { status: 409 })

  try {
    if (enrollment.moodleUserId && enrollment.moodleCourseId) {
      const expiresAt = enrollment.accessExpiresAt ? new Date(enrollment.accessExpiresAt) : new Date(Date.now() + 21 * 24 * 60 * 60 * 1000)
      await reactivateUserEnrollment(enrollment.moodleUserId, enrollment.moodleCourseId, expiresAt)
    }
    // Certificate: reopen each course that was suspended with it
    for (const child of enrollment.children ?? []) {
      if (child.moodleUserId && child.moodleCourseId) {
        const until = child.accessExpiresAt ?? enrollment.accessExpiresAt
        await reactivateUserEnrollment(child.moodleUserId, child.moodleCourseId, until ? new Date(until) : new Date(Date.now() + 21 * 24 * 60 * 60 * 1000))
      }
      await client.patch(child._id).set({ status: 'active' }).commit()
    }
    await client.patch(enrollment._id).set({ status: 'active' }).commit()
    return NextResponse.json({ ok: true, childIds: (enrollment.children ?? []).map(c => c._id) })
  } catch (err) {
    console.error('Reactivate error:', err)
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
