// Course progress for the student portal, from Moodle activity completion.
// Needs core_completion_get_activities_completion_status on the web service,
// and completion tracking turned on in the course (Moodle only reports
// activities that have a completion condition).
import { getMoodleProgress } from './client'

export interface CourseProgress {
  completed: number
  total: number
  pct: number
}

interface CompletionStatus {
  state: number
  tracking?: number
}

// state: 0 incomplete, 1 complete, 2 complete (pass), 3 complete (fail)
export function summariseCompletion(statuses: CompletionStatus[] | null | undefined): CourseProgress | null {
  const tracked = (statuses ?? []).filter(s => s.tracking === undefined || s.tracking > 0)
  if (!tracked.length) return null
  const completed = tracked.filter(s => s.state === 1 || s.state === 2).length
  return { completed, total: tracked.length, pct: Math.round((completed / tracked.length) * 100) }
}

export async function getCourseProgress(moodleUserId?: number, moodleCourseId?: number): Promise<CourseProgress | null> {
  if (!moodleUserId || !moodleCourseId) return null
  try {
    const res = await getMoodleProgress(moodleUserId, moodleCourseId)
    return summariseCompletion(res?.statuses)
  } catch (error) {
    console.error(`Moodle progress error (user ${moodleUserId}, course ${moodleCourseId}):`, error)
    return null
  }
}

// Progress for every course and certificate subject, keyed by enrolment id.
// A certificate's own entry is the combined progress of its subjects.
export async function getProgressForEnrollments(
  courses: Array<{
    _id: string
    moodleUserId?: number
    moodleCourseId?: number
    children: Array<{ _id: string; status?: string; moodleUserId?: number; moodleCourseId?: number }>
  }>,
): Promise<Record<string, CourseProgress>> {
  const jobs: Array<{ id: string; userId?: number; courseId?: number }> = []
  for (const c of courses) {
    if (c.children.length) {
      for (const ch of c.children.filter(ch => ch.status !== 'locked')) jobs.push({ id: ch._id, userId: ch.moodleUserId ?? c.moodleUserId, courseId: ch.moodleCourseId })
    } else {
      jobs.push({ id: c._id, userId: c.moodleUserId, courseId: c.moodleCourseId })
    }
  }

  const results = await Promise.all(jobs.map(j => getCourseProgress(j.userId, j.courseId)))
  const out: Record<string, CourseProgress> = {}
  jobs.forEach((j, i) => {
    const r = results[i]
    if (r) out[j.id] = r
  })

  // Certificate: average of its subjects, so a subject that hasn't started
  // yet (locked, not in Moodle) counts as 0% and a completed one as 100%.
  for (const c of courses) {
    if (!c.children.length) continue
    if (!c.children.some(ch => out[ch._id] || ch.status === 'completed')) continue
    const pcts = c.children.map(ch => (ch.status === 'completed' ? 100 : out[ch._id]?.pct ?? 0))
    const completed = c.children.reduce((n, ch) => n + (out[ch._id]?.completed ?? 0), 0)
    const total = c.children.reduce((n, ch) => n + (out[ch._id]?.total ?? 0), 0)
    out[c._id] = { completed, total, pct: Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) }
  }
  return out
}
