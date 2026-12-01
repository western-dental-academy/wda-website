import Link from 'next/link'
import Wes from '@/components/Wes'
import { unlockCourses, sweepCompletions } from '@/lib/courses/unlock'

export const dynamic = 'force-dynamic'

// Linked from the last section of each staged certificate course in Moodle
// (URL activity with URL variable uid = the user's Moodle id). Opens the next
// course right away instead of waiting for the daily check.
export default async function UnlockPage({
  searchParams,
}: {
  searchParams: Promise<{ uid?: string }>
}) {
  const { uid } = await searchParams
  const moodleUserId = Number(uid)
  const MOODLE = process.env.MOODLE_URL ?? 'https://learn.westerndentalacademy.com'

  const valid = Number.isInteger(moodleUserId) && moodleUserId > 0
  // Record the course they just finished (sends its certificate), then unlock
  if (valid) await sweepCompletions({ moodleUserId }).catch(() => [])
  const results = valid ? await unlockCourses({ moodleUserId }).catch(() => []) : []

  const unlocked = results.filter(r => r.outcome === 'unlocked')
  const waiting  = results.filter(r => r.outcome === 'waiting')

  let heading = 'Nothing to unlock right now'
  let body = 'You have no locked courses waiting. If you think this is wrong, email info@westerndentalacademy.com.'
  if (unlocked.length > 0) {
    heading = 'Your next course is unlocked!'
    body = `${unlocked.map(r => r.courseName).join(' and ')} is now open in Moodle. We've also sent you an email.`
  } else if (waiting.length > 0) {
    heading = 'Almost there'
    body = `Complete ${waiting[0].waitingOn ?? 'your current course'} first. If you just finished, give Moodle a minute to record your completion and try again.`
  }

  const goTo = unlocked[0]?.moodleCourseId
    ? `${MOODLE}/course/view.php?id=${unlocked[0].moodleCourseId}`
    : `${MOODLE}/my/courses.php`

  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-16" style={{ backgroundColor: '#F4F7F9' }}>
      <div className="max-w-lg w-full">
        <div className="rounded-2xl bg-white p-8 text-center" style={{ boxShadow: '0 4px 24px rgba(13,59,110,0.08)' }}>
          <Wes pose="thumbs-up" size={140} className="mx-auto mb-3 -mt-2" />
          <h1
            className="text-2xl font-bold mb-2"
            style={{ color: '#0D3B6E', fontFamily: 'var(--font-montserrat), sans-serif' }}
          >
            {heading}
          </h1>
          <p className="text-sm mb-6" style={{ color: 'rgba(43,48,58,0.65)' }}>{body}</p>
          <Link
            href={goTo}
            className="inline-block rounded-lg px-6 py-3 text-sm font-bold text-white"
            style={{ backgroundColor: '#E67E22' }}
          >
            Go to Moodle
          </Link>
        </div>
      </div>
    </main>
  )
}
