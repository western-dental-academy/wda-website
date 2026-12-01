import { NextRequest } from 'next/server'
import { processCourseCompletion } from '@/lib/courses/completion'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  // Simple shared-secret auth for Moodle webhook
  const secret = req.headers.get('x-moodle-secret')
  if (!secret || secret !== process.env.MOODLE_WEBHOOK_SECRET) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: unknown
  try { body = await req.json() } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const { moodleUserId, moodleCourseId } = body as {
    moodleUserId?: number
    moodleCourseId?: number
  }

  if (!moodleUserId || !moodleCourseId) {
    return Response.json({ error: 'moodleUserId and moodleCourseId are required.' }, { status: 400 })
  }

  const result = await processCourseCompletion(moodleUserId, moodleCourseId)
  if (result.outcome === 'notFound') {
    return Response.json({ error: 'Enrollment not found.' }, { status: 404 })
  }
  return Response.json({ success: true, enrollmentId: result.enrollmentId, alreadyProcessed: result.outcome === 'alreadyProcessed' })
}
