import { NextRequest } from 'next/server'
import { auth, currentUser } from '@clerk/nextjs/server'
import { verifiedEmails } from '@/lib/studentForms/server'
import { updateMyPhone } from '@/lib/portal/learner'

// POST { phone } — a learner updates the phone number on their records
export async function POST(req: NextRequest) {
  const { userId } = await auth()
  if (!userId) return Response.json({ error: 'Please sign in again.' }, { status: 401 })
  const emails = verifiedEmails(await currentUser())
  if (!emails.length) return Response.json({ error: 'Please verify your email first.' }, { status: 400 })

  let phone = ''
  try {
    const b = await req.json()
    phone = typeof b?.phone === 'string' ? b.phone.trim().slice(0, 30) : ''
  } catch {
    return Response.json({ error: 'Invalid request' }, { status: 400 })
  }
  const digits = phone.replace(/\D/g, '')
  if (digits.length < 10 || digits.length > 15 || !/^[0-9+().\-\s]+$/.test(phone)) {
    return Response.json({ error: 'Please enter a valid phone number, like 587-555-0123.' }, { status: 400 })
  }

  const updated = await updateMyPhone(emails, phone)
  if (!updated) return Response.json({ error: 'We could not find your records. Please contact info@westerndentalacademy.com.' }, { status: 404 })
  return Response.json({ ok: true })
}
