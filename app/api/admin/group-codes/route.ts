// WDA Hub: list, create and switch on/off office group codes.
import { NextRequest } from 'next/server'
import { auth, currentUser } from '@clerk/nextjs/server'
import { createClient } from '@sanity/client'
import { GROUP_CODE_DEFAULT_EXPIRY, GROUP_CODE_PATTERN, normaliseGroupCode } from '@/lib/groupCodes'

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
  dataset: process.env.NEXT_PUBLIC_SANITY_DATASET!,
  token: process.env.SANITY_API_TOKEN!,
  apiVersion: '2024-01-01',
  useCdn: false,
})

async function staff(): Promise<{ email: string; name: string } | Response> {
  const { userId } = await auth()
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 })
  const user = await currentUser()
  const email = user?.emailAddresses[0]?.emailAddress ?? ''
  if (!ADMIN_EMAILS.includes(email)) return Response.json({ error: 'Forbidden' }, { status: 403 })
  return { email, name: `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || email }
}

export async function GET() {
  const who = await staff()
  if (who instanceof Response) return who
  const [codes, offices, courses] = await Promise.all([
    client.fetch(
      `*[_type == "groupCode" && !(_id in path("drafts.**"))] | order(_createdAt desc){
        _id, code, percentOff, maxUses, "usesCount": coalesce(usesCount, 0), expiresAt, active, notes,
        createdBy, createdAt, "officeName": office->name, "officeCity": office->city,
        "courseTitles": allowedCourses[]->title,
        redemptions[]{ redeemedAt, redeemedBy, courseName, discountDollars }
      }`
    ),
    client.fetch(
      `*[_type == "dentalOffice" && !(_id in path("drafts.**"))] | order(name asc){ _id, name, city }`
    ),
    client.fetch(
      `*[_type == "onlineCourse" && !(_id in path("drafts.**")) && active == true] | order(title asc){ _id, title, price }`
    ),
  ])
  return Response.json({ codes, offices, courses })
}

export async function POST(req: NextRequest) {
  const who = await staff()
  if (who instanceof Response) return who

  let body: unknown
  try { body = await req.json() } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 })
  }
  const { code, percentOff, maxUses, expiresDate, officeId, courseIds, notes } = body as {
    code?: string; percentOff?: number; maxUses?: number; expiresDate?: string
    officeId?: string; courseIds?: string[]; notes?: string
  }

  const c = normaliseGroupCode(code ?? '')
  if (!GROUP_CODE_PATTERN.test(c)) {
    return Response.json({ error: 'Code must be 4–24 letters and numbers, no spaces or dashes (e.g. PARKDENTAL15).' }, { status: 400 })
  }
  const pct = Number(percentOff)
  if (!Number.isInteger(pct) || pct < 1 || pct > 50) return Response.json({ error: 'Percent off must be a whole number from 1 to 50.' }, { status: 400 })
  const uses = Number(maxUses)
  if (!Number.isInteger(uses) || uses < 1 || uses > 100) return Response.json({ error: 'Max uses must be a whole number from 1 to 100.' }, { status: 400 })

  // Expiry: end of the chosen day, Alberta time (UTC-6 year-round)
  let expiresAt = GROUP_CODE_DEFAULT_EXPIRY
  if (expiresDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expiresDate)) return Response.json({ error: 'Invalid expiry date.' }, { status: 400 })
    expiresAt = `${expiresDate}T23:59:59.000-06:00`
    if (new Date(expiresAt) < new Date()) return Response.json({ error: 'The expiry date is in the past.' }, { status: 400 })
  }

  // The code must not clash with another group code or a gift/referral code
  const clash = await client.fetch<number>(
    `count(*[(_type == "groupCode" && upper(code) == $code) || (_type == "giftCertificate" && code == $code)])`,
    { code: c }
  )
  if (clash > 0) return Response.json({ error: `The code ${c} is already in use. Pick another.` }, { status: 400 })

  const validOffice = officeId
    ? await client.fetch<string | null>(`*[_type == "dentalOffice" && !(_id in path("drafts.**")) && _id == $id][0]._id`, { id: officeId })
    : null
  const ids = Array.isArray(courseIds) ? courseIds.filter(x => typeof x === 'string') : []
  const validCourses = ids.length
    ? await client.fetch<string[]>(`*[_type == "onlineCourse" && !(_id in path("drafts.**")) && _id in $ids]._id`, { ids })
    : []

  const doc = await client.create({
    _type: 'groupCode',
    code: c,
    percentOff: pct,
    maxUses: uses,
    usesCount: 0,
    expiresAt,
    active: true,
    ...(validOffice ? { office: { _type: 'reference', _ref: validOffice } } : {}),
    allowedCourses: validCourses.map((id, i) => ({ _type: 'reference', _ref: id, _key: `course${i}` })),
    notes: notes?.trim().slice(0, 500) || undefined,
    createdBy: who.name,
    createdAt: new Date().toISOString(),
    redemptions: [],
  })
  return Response.json({ ok: true, _id: doc._id, code: c, expiresAt })
}

// Switch a code on or off
export async function PATCH(req: NextRequest) {
  const who = await staff()
  if (who instanceof Response) return who
  let body: unknown
  try { body = await req.json() } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 })
  }
  const { id, active } = body as { id?: string; active?: boolean }
  if (!id || typeof active !== 'boolean') return Response.json({ error: 'id and active are required' }, { status: 400 })
  const exists = await client.fetch<string | null>(`*[_type == "groupCode" && _id == $id][0]._id`, { id })
  if (!exists) return Response.json({ error: 'Not found' }, { status: 404 })
  await client.patch(id).set({ active }).commit()
  return Response.json({ ok: true })
}
