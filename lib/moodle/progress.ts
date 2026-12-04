// Course progress, "continue where you left off" and grades for the student
// portal, from Moodle. Uses these web service functions on "WDA SIS":
//   core_completion_get_activities_completion_status (progress)
//   core_course_get_contents (activity names and links)
//   gradereport_user_get_grade_items (quiz and test scores)
// Each one fails on its own without breaking the page. Progress needs
// completion tracking on in the course (Moodle only reports activities that
// have a completion condition).
import { getMoodleCourseContents, getMoodleGrades, getMoodleProgress } from './client'

export interface CourseProgress {
  completed: number
  total: number
  pct: number
}

export interface NextActivity {
  name: string
  url: string
}

export interface CourseGrade {
  name: string
  grade: string
  pct?: number
}

export interface CourseDetails {
  progress?: CourseProgress
  next?: NextActivity
  grades?: CourseGrade[]
}

interface CompletionStatus {
  cmid: number
  state: number
  tracking?: number
}

const MOODLE_URL = (process.env.MOODLE_URL ?? 'https://learn.westerndentalacademy.com').replace(/\/$/, '')

// state: 0 incomplete, 1 complete, 2 complete (pass), 3 complete (fail)
const isDone = (s: CompletionStatus) => s.state === 1 || s.state === 2
const isTracked = (s: CompletionStatus) => s.tracking === undefined || s.tracking > 0

export function summariseCompletion(statuses: CompletionStatus[] | null | undefined): CourseProgress | null {
  const tracked = (statuses ?? []).filter(isTracked)
  if (!tracked.length) return null
  const completed = tracked.filter(isDone).length
  return { completed, total: tracked.length, pct: Math.round((completed / tracked.length) * 100) }
}

async function safe<T>(label: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn()
  } catch (error) {
    console.error(`Moodle ${label} error:`, error)
    return null
  }
}

interface ContentsModule { id: number; name: string; url?: string; modname?: string; uservisible?: boolean }
interface GradeItemRaw {
  itemname?: string | null
  itemtype?: string
  gradeformatted?: string | null
  percentageformatted?: string | null
  graderaw?: number | null
  grademax?: number
}

export async function getCourseDetails(moodleUserId?: number, moodleCourseId?: number): Promise<CourseDetails> {
  if (!moodleUserId || !moodleCourseId) return {}
  const [completion, contents, grades] = await Promise.all([
    safe('progress', () => getMoodleProgress(moodleUserId, moodleCourseId)),
    safe('contents', () => getMoodleCourseContents(moodleCourseId)),
    safe('grades', () => getMoodleGrades(moodleUserId, moodleCourseId)),
  ])

  const out: CourseDetails = {}
  const statuses: CompletionStatus[] = completion?.statuses ?? []
  const progress = summariseCompletion(statuses)
  if (progress) out.progress = progress

  // First tracked activity, in course order, that isn't complete yet
  if (Array.isArray(contents) && statuses.length) {
    const state = new Map(statuses.filter(isTracked).map(s => [s.cmid, s]))
    for (const section of contents as Array<{ modules?: ContentsModule[] }>) {
      const mod = (section.modules ?? []).find(m => {
        const s = state.get(m.id)
        return s && !isDone(s) && m.uservisible !== false
      })
      if (mod) {
        out.next = { name: mod.name, url: mod.url || `${MOODLE_URL}/mod/${mod.modname}/view.php?id=${mod.id}` }
        break
      }
    }
  }

  // Graded activities (quizzes, assignments), not the course total row
  const items: GradeItemRaw[] = grades?.usergrades?.[0]?.gradeitems ?? []
  const graded: CourseGrade[] = items
    .filter(i => i.itemtype === 'mod' && i.itemname)
    .map(i => {
      const has = i.graderaw !== null && i.graderaw !== undefined
      const pct = has && i.grademax ? Math.round(((i.graderaw as number) / i.grademax) * 100) : undefined
      const shown = i.percentageformatted && i.percentageformatted !== '-' ? i.percentageformatted : i.gradeformatted ?? ''
      return { name: i.itemname as string, grade: has ? shown : 'Not attempted yet', pct }
    })
  if (graded.length) out.grades = graded

  return out
}

// Details for every course and certificate subject, keyed by enrolment id.
// A certificate's own entry gets combined progress: the average of its
// subjects, where a subject that hasn't started (locked, not in Moodle yet)
// counts as 0% and a completed one as 100%.
export async function getDetailsForEnrollments(
  courses: Array<{
    _id: string
    status?: string
    moodleUserId?: number
    moodleCourseId?: number
    children: Array<{ _id: string; status?: string; moodleUserId?: number; moodleCourseId?: number }>
  }>,
): Promise<Record<string, CourseDetails>> {
  const skip = (status?: string) => status === 'locked' || status === 'suspended'
  const jobs: Array<{ id: string; userId?: number; courseId?: number }> = []
  for (const c of courses) {
    if (c.children.length) {
      for (const ch of c.children.filter(ch => !skip(ch.status))) {
        jobs.push({ id: ch._id, userId: ch.moodleUserId ?? c.moodleUserId, courseId: ch.moodleCourseId })
      }
    } else if (!skip(c.status)) {
      jobs.push({ id: c._id, userId: c.moodleUserId, courseId: c.moodleCourseId })
    }
  }

  const results = await Promise.all(jobs.map(j => getCourseDetails(j.userId, j.courseId)))
  const out: Record<string, CourseDetails> = {}
  jobs.forEach((j, i) => { out[j.id] = results[i] })

  for (const c of courses) {
    if (!c.children.length) continue
    if (!c.children.some(ch => out[ch._id]?.progress || ch.status === 'completed')) continue
    const pcts = c.children.map(ch => (ch.status === 'completed' ? 100 : out[ch._id]?.progress?.pct ?? 0))
    const completed = c.children.reduce((n, ch) => n + (out[ch._id]?.progress?.completed ?? 0), 0)
    const total = c.children.reduce((n, ch) => n + (out[ch._id]?.progress?.total ?? 0), 0)
    // The certificate's next step is the first unfinished subject's next activity
    const nextChild = c.children.find(ch => ch.status !== 'completed' && out[ch._id]?.next)
    out[c._id] = {
      progress: { completed, total, pct: Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) },
      ...(nextChild ? { next: out[nextChild._id].next } : {}),
    }
  }
  return out
}
