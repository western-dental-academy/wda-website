import { NextRequest } from 'next/server'
import { auth, currentUser } from '@clerk/nextjs/server'
import { getForm, sendSubmissionEmails, verifiedEmails } from '@/lib/studentForms/server'

// POST { id } — called by the form once its documents have uploaded
export async function POST(req: NextRequest) {
  const { userId } = await auth()
  if (!userId) return Response.json({ error: 'Please sign in again.' }, { status: 401 })
  const emails = verifiedEmails(await currentUser())
  const body = await req.json().catch(() => ({}))
  const form = await getForm(String(body?.id ?? ''))
  if (!form || !emails.includes(form.email.toLowerCase())) return Response.json({ error: 'Form not found.' }, { status: 404 })
  await sendSubmissionEmails(form._id)
  return Response.json({ ok: true })
}
