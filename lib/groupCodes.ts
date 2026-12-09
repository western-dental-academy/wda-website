// Office group codes (Sanity type `groupCode`): percent off online courses,
// a set number of uses, counted when payment completes.
import { createClient } from '@sanity/client'

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
  dataset:   process.env.NEXT_PUBLIC_SANITY_DATASET!,
  token:     process.env.SANITY_API_TOKEN!,
  apiVersion: '2024-01-01',
  useCdn: false,
})

// End of day Jan 31, 2027, Alberta time (UTC-6 year-round)
export const GROUP_CODE_DEFAULT_EXPIRY = '2027-01-31T23:59:59.000-06:00'
// IPC in Dentistry (WDA102PD) and the IPC + Dental Office Foundations certificate
export const GROUP_CODE_DEFAULT_COURSES = ['course-wda102pd', 'course-ipc-office-foundations-certificate']
export const GROUP_CODE_PATTERN = /^[A-Z0-9]{4,24}$/

export function normaliseGroupCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, '')
}

export interface GroupCodeDoc {
  _id: string
  code: string
  percentOff: number
  maxUses: number
  usesCount?: number
  expiresAt: string
  active?: boolean
  officeId?: string
  officeName?: string
  allowedCourseIds?: string[]
  allowedCourseTitles?: string[]
}

export async function findGroupCode(code: string): Promise<GroupCodeDoc | null> {
  const c = normaliseGroupCode(code)
  if (!GROUP_CODE_PATTERN.test(c)) return null
  return client.fetch<GroupCodeDoc | null>(
    `*[_type == "groupCode" && !(_id in path("drafts.**")) && upper(code) == $code][0]{
      _id, code, percentOff, maxUses, usesCount, expiresAt, active,
      "officeId": office._ref, "officeName": office->name,
      "allowedCourseIds": allowedCourses[]._ref,
      "allowedCourseTitles": allowedCourses[]->title
    }`,
    { code: c }
  )
}

/** Why a group code can't be used for this course, or null when it can. */
export function groupCodeProblem(g: GroupCodeDoc, courseId?: string): string | null {
  if (g.active === false) return 'This group code is no longer active.'
  if (new Date(g.expiresAt) < new Date()) return 'This group code has expired.'
  if ((g.usesCount ?? 0) >= g.maxUses) return 'This group code has already been used the maximum number of times.'
  const allowed = g.allowedCourseIds?.filter(Boolean) ?? []
  if (courseId && allowed.length > 0 && !allowed.includes(courseId)) {
    const titles = g.allowedCourseTitles?.filter(Boolean) ?? []
    return titles.length
      ? `This group code is only for: ${titles.join('; ')}.`
      : 'This group code can’t be used for this course.'
  }
  return null
}

/** Group discount in cents: percentOff of the course price, no cap. */
export function groupDiscountCents(amountCents: number, percentOff: number): number {
  return Math.min(amountCents, Math.round(amountCents * percentOff / 100))
}

/** Count one use after payment completes. Safe to call once per enrolment. */
export async function redeemGroupCode(opts: {
  groupCodeId: string
  enrollmentId: string
  email: string
  courseName: string
  discountDollars: number
}): Promise<void> {
  const now = new Date().toISOString()
  // Skip if this enrolment was already counted (webhook + success page both fulfil)
  const already = await client.fetch<number>(
    `count(*[_id == $id][0].redemptions[enrollmentId == $enrollmentId])`,
    { id: opts.groupCodeId, enrollmentId: opts.enrollmentId }
  )
  if (already > 0) return
  await client.patch(opts.groupCodeId)
    .setIfMissing({ usesCount: 0, redemptions: [] })
    .inc({ usesCount: 1 })
    .append('redemptions', [{
      _key: `enr-${Date.now()}`,
      redeemedAt: now,
      redeemedBy: opts.email,
      courseName: opts.courseName,
      discountDollars: opts.discountDollars,
      enrollmentId: opts.enrollmentId,
    }])
    .commit()
}
