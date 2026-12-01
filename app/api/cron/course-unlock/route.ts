import { NextRequest } from 'next/server'
import { unlockCourses, sweepCompletions } from '@/lib/courses/unlock'

export const dynamic = 'force-dynamic'

// Daily backup for staged certificate courses: opens any locked course whose
// prerequisite is now complete in Moodle.
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get('Authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Finished courses first (certificates, bundle completion), then unlocks
  const completions = await sweepCompletions()
  const results = await unlockCourses()
  return Response.json({
    completed: completions.filter(r => r.outcome === 'completed').map(r => r.enrollmentId),
    completionErrors: completions.filter(r => r.outcome === 'error').map(r => `${r.enrollmentId}: ${r.error}`),
    checked:  results.length,
    unlocked: results.filter(r => r.outcome === 'unlocked').map(r => r.enrollmentId),
    expired:  results.filter(r => r.outcome === 'expired').map(r => r.enrollmentId),
    errors:   results.filter(r => r.outcome === 'error').map(r => `${r.enrollmentId}: ${r.error}`),
  })
}
