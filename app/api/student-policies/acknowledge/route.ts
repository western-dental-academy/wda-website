import { NextRequest } from 'next/server'
import { auth, currentUser } from '@clerk/nextjs/server'
import { formsClient, verifiedEmails } from '@/lib/studentForms/server'
import { DEFAULT_ACK_TEXT, policyAckId } from '@/lib/studentForms/policies'

// POST { policyId } — the signed-in learner agrees to the current version of a student policy
export async function POST(req: NextRequest) {
  const { userId } = await auth()
  if (!userId) return Response.json({ error: 'Please sign in again.' }, { status: 401 })
  const user = await currentUser()
  const email = verifiedEmails(user)[0]
  if (!email) return Response.json({ error: 'Please verify your email address first.' }, { status: 403 })

  const body = await req.json().catch(() => ({}))
  const policy = await formsClient.fetch<{ _id: string; title: string; version?: string; acknowledgementText?: string } | null>(
    `*[_type == "studentPolicy" && !(_id in path("drafts.**")) && _id == $id && active == true && requiresAcknowledgement == true][0]{
      _id, title, version, acknowledgementText
    }`,
    { id: String(body?.policyId ?? '') },
  )
  if (!policy) return Response.json({ error: 'This policy is no longer available.' }, { status: 404 })

  const version = policy.version ?? '1.0'
  const _id = policyAckId(policy._id, version, email)
  const existing = await formsClient.fetch<{ acknowledgedAt: string } | null>(`*[_id == $id][0]{ acknowledgedAt }`, { id: _id })
  if (existing) return Response.json({ ok: true, acknowledgedAt: existing.acknowledgedAt })

  // Name from the learner's registration, falling back to their account
  const reg = await formsClient.fetch<{ name?: string } | null>(
    `coalesce(
      *[_type == "student" && !(_id in path("drafts.**")) && lower(email) == $email][0]{ "name": firstName + " " + lastName },
      *[_type == "courseEnrollment" && !(_id in path("drafts.**")) && lower(student.email) == $email][0]{ "name": student.firstName + " " + student.lastName }
    )`,
    { email },
  )
  const acknowledgedAt = new Date().toISOString()
  await formsClient.create({
    _id,
    _type: 'studentPolicyAck',
    policyId: policy._id,
    policyTitle: policy.title,
    policyVersion: version,
    email,
    learnerName: reg?.name?.trim() || [user?.firstName, user?.lastName].filter(Boolean).join(' ') || email,
    statement: policy.acknowledgementText?.trim() || DEFAULT_ACK_TEXT,
    acknowledgedAt,
    ipAddress: (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || '',
    userAgent: (req.headers.get('user-agent') ?? '').slice(0, 300),
  })
  return Response.json({ ok: true, acknowledgedAt })
}
