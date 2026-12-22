// Staged course access for certificate / program bundles.
// A bundle purchase creates one courseEnrollment per included course. Courses
// with a prerequisite start as status "locked" (no Moodle enrolment). This
// unlocks them once the prerequisite course is complete in Moodle (or marked
// completed on the website), by enrolling the student in Moodle.
// Called from the daily cron, the Moodle completion webhook and /courses/unlock.
import { createClient } from '@sanity/client'
import { Resend } from 'resend'
import { enrollUserInCourse, isCourseCompleteInMoodle } from '@/lib/moodle'
import type { CompletionOutcome } from '@/lib/courses/completion'

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
  dataset:   process.env.NEXT_PUBLIC_SANITY_DATASET!,
  token:     process.env.SANITY_API_TOKEN!,
  apiVersion: '2024-01-01',
  useCdn: false,
})

const resend = new Resend(process.env.RESEND_API_KEY)

interface LockedEnrollment {
  _id: string
  moodleUserId?: number
  accessExpiresAt?: string
  courseName?: string
  parentId?: string
  studentEmail?: string
  studentFirstName?: string
  moodleCourseId?: number
  prereqId?: string
  prereqTitle?: string
  prereqMoodleCourseId?: number
}

export interface UnlockResult {
  enrollmentId: string
  courseName: string
  moodleCourseId?: number
  outcome: 'unlocked' | 'waiting' | 'expired' | 'error'
  waitingOn?: string
  error?: string
}

export async function unlockCourses(opts: { moodleUserId?: number } = {}): Promise<UnlockResult[]> {
  const byUser = opts.moodleUserId != null
  const locked = await client.fetch<LockedEnrollment[]>(
    `*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && status == "locked"
       && coalesce(parentEnrollment->status, "") != "suspended"
       ${byUser ? '&& moodleUserId == $uid' : ''}]{
      _id, moodleUserId, accessExpiresAt, courseName,
      "parentId": parentEnrollment._ref,
      "studentEmail": student.email,
      "studentFirstName": student.firstName,
      "moodleCourseId": course->moodleCourseId,
      "prereqId": unlockAfterCourse._ref,
      "prereqTitle": unlockAfterCourse->title,
      "prereqMoodleCourseId": unlockAfterCourse->moodleCourseId
    }`,
    byUser ? { uid: opts.moodleUserId } : {}
  )

  const results: UnlockResult[] = []
  const now = new Date()

  for (const e of locked) {
    const base = { enrollmentId: e._id, courseName: e.courseName ?? 'Course', moodleCourseId: e.moodleCourseId }
    try {
      if (e.accessExpiresAt && new Date(e.accessExpiresAt) <= now) {
        await client.patch(e._id).set({ status: 'expired' }).commit()
        results.push({ ...base, outcome: 'expired' })
        continue
      }
      if (!e.moodleUserId || !e.moodleCourseId || !e.prereqId) {
        results.push({ ...base, outcome: 'error', error: 'Missing Moodle user, Moodle course or prerequisite' })
        continue
      }

      // The prerequisite's own enrolment in this certificate. Completed on the
      // website (completion webhook) counts too.
      const prereqStatuses = e.parentId
        ? await client.fetch<string[]>(
            `*[_type == "courseEnrollment" && !(_id in path("drafts.**"))
               && parentEnrollment._ref == $parent && course._ref == $prereq].status`,
            { parent: e.parentId, prereq: e.prereqId }
          )
        : []
      let complete = prereqStatuses.includes('completed')
      if (!complete && e.prereqMoodleCourseId) {
        try {
          complete = await isCourseCompleteInMoodle(e.moodleUserId, e.prereqMoodleCourseId)
        } catch (err) {
          // A prerequisite that is still locked has no Moodle enrolment yet, so
          // Moodle answers "usernotenroled". That's expected: keep waiting. If
          // the prerequisite should be open, it's a real problem, so report it.
          if (!prereqStatuses.includes('locked') || !String(err).includes('usernotenroled')) throw err
        }
      }

      if (!complete) {
        results.push({ ...base, outcome: 'waiting', waitingOn: e.prereqTitle })
        continue
      }

      const expiry = e.accessExpiresAt
        ? new Date(e.accessExpiresAt)
        : new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000)
      await enrollUserInCourse(e.moodleUserId, e.moodleCourseId, expiry)
      await client.patch(e._id).set({
        status: 'active',
        accessGrantedAt: now.toISOString(),
        unlockedAt: now.toISOString(),
        accessExpiresAt: expiry.toISOString(),
      }).commit()
      results.push({ ...base, outcome: 'unlocked' })

      if (e.studentEmail) await sendUnlockedEmail(e, base.courseName).catch(err => console.error('Unlock email error:', err))
    } catch (err) {
      console.error('Course unlock error:', e._id, err)
      results.push({ ...base, outcome: 'error', error: String(err) })
    }
  }

  return results
}

async function sendUnlockedEmail(e: LockedEnrollment, courseName: string) {
  const MOODLE = process.env.MOODLE_URL ?? 'https://learn.westerndentalacademy.com'
  const courseUrl = `${MOODLE}/course/view.php?id=${e.moodleCourseId}`
  await resend.emails.send({
    from: 'Western Dental Academy <info@westerndentalacademy.com>',
    to: e.studentEmail!,
    subject: `Your next course is unlocked: ${courseName}`,
    html: `
<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
  <div style="background-color:#0D3B6E;padding:28px 32px;">
    <h1 style="color:#ffffff;margin:0;font-size:20px;font-weight:700;">Next Course Unlocked</h1>
    <p style="color:rgba(255,255,255,0.5);margin:8px 0 0;font-size:13px;">Western Dental Academy</p>
  </div>
  <div style="padding:32px;background:#ffffff;border:1px solid #e5e7eb;">
    <p style="color:#0D3B6E;font-size:15px;margin:0 0 16px;">Hi ${e.studentFirstName ?? 'there'},</p>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      Great work completing <strong>${e.prereqTitle ?? 'your previous course'}</strong>!
      <strong>${courseName}</strong> is now open for you in Moodle.
    </p>
    <div style="text-align:center;margin:24px 0;">
      <a href="${courseUrl}"
         style="display:inline-block;background-color:#E67E22;color:#ffffff;padding:12px 24px;border-radius:6px;font-size:14px;font-weight:bold;text-decoration:none;">
        Start ${courseName}
      </a>
    </div>
    <p style="color:#374151;font-size:13px;line-height:1.6;margin:0;">
      Questions? <a href="mailto:info@westerndentalacademy.com" style="color:#378ADD;">info@westerndentalacademy.com</a>
    </p>
  </div>
  <div style="padding:16px 32px;background:#F4F7F9;text-align:center;">
    <p style="color:#9ca3af;font-size:11px;margin:0;">Western Dental Academy — westerndentalacademy.com</p>
  </div>
</div>`,
  })
}

// Moodle has no outgoing completion webhook installed, so look for finished
// courses ourselves: any active course enrolment that Moodle now reports as
// complete is processed (certificate email, bundle completion, next unlock).
export async function sweepCompletions(
  opts: { moodleUserId?: number } = {}
): Promise<Array<{ enrollmentId: string; outcome: CompletionOutcome['outcome'] | 'error'; error?: string }>> {
  const { processCourseCompletion } = await import('@/lib/courses/completion')
  const byUser = opts.moodleUserId != null
  const active = await client.fetch<Array<{ _id: string; moodleUserId?: number; moodleCourseId?: number }>>(
    `*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && status in ["active", "extended"]
       && defined(moodleUserId) && defined(course->moodleCourseId) && !defined(completedAt)
       ${byUser ? '&& moodleUserId == $uid' : ''}]{
      _id, moodleUserId, "moodleCourseId": course->moodleCourseId
    }`,
    byUser ? { uid: opts.moodleUserId } : {}
  )

  const results: Array<{ enrollmentId: string; outcome: CompletionOutcome['outcome'] | 'error'; error?: string }> = []
  for (const e of active) {
    try {
      if (!(await isCourseCompleteInMoodle(e.moodleUserId!, e.moodleCourseId!))) continue
      const r = await processCourseCompletion(e.moodleUserId!, e.moodleCourseId!)
      results.push({ enrollmentId: e._id, outcome: r.outcome })
    } catch (err) {
      results.push({ enrollmentId: e._id, outcome: 'error', error: String(err) })
    }
  }
  return results
}
