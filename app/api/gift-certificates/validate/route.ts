import { NextRequest } from 'next/server'
import { createClient } from '@sanity/client'
import { findGroupCode, groupCodeProblem } from '@/lib/groupCodes'

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
  dataset: process.env.NEXT_PUBLIC_SANITY_DATASET!,
  apiVersion: '2024-01-01',
  useCdn: false,
  token: process.env.SANITY_API_TOKEN,
})

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code')?.trim().toUpperCase()
  if (!code) return Response.json({ error: 'Code is required.' }, { status: 400 })

  const cert = await client.fetch<{
    status: string; amount: number; remainingBalance?: number; expiresAt: string; percentOff?: number
  } | null>(
    `*[_type == "giftCertificate" && !(_id in path("drafts.**")) && code == $code][0]{
      status, amount, remainingBalance, expiresAt, percentOff
    }`,
    { code }
  )

  if (!cert) {
    // Office group code: online courses only (courseId = the course being bought)
    const group = await findGroupCode(code)
    if (!group) return Response.json({ error: 'Code not found. Please check the code and try again.' }, { status: 404 })
    const courseId = req.nextUrl.searchParams.get('courseId')?.trim() || undefined
    if (!courseId) return Response.json({ error: 'Group codes can only be used for online courses.' }, { status: 400 })
    const problem = groupCodeProblem(group, courseId)
    if (problem) return Response.json({ error: problem }, { status: 400 })
    return Response.json({ valid: true, groupPercentOff: group.percentOff, officeName: group.officeName })
  }
  if (cert.status === 'redeemed') return Response.json({ error: 'This gift certificate has already been fully redeemed.' }, { status: 400 })
  if (cert.status === 'expired' || new Date(cert.expiresAt) < new Date()) return Response.json({ error: 'This gift certificate has expired.' }, { status: 400 })
  if (cert.status !== 'active' && cert.status !== 'admin') return Response.json({ error: 'This gift certificate is not valid.' }, { status: 400 })

  if (cert.percentOff) return Response.json({ valid: true, percentOff: cert.percentOff })

  const remainingBalance = cert.remainingBalance ?? cert.amount
  if (remainingBalance <= 0) return Response.json({ error: 'This gift certificate has no remaining balance.' }, { status: 400 })

  return Response.json({ valid: true, amount: cert.amount, remainingBalance })
}
