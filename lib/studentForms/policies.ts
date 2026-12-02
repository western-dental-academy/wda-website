// Student policies in the portal, and the "acknowledge within N days" sign-off.
import { formsClient } from './server'

// Who a policy is for. Learners only see "all" policies plus the ones that
// match the kind of course they're registered in.
export type PolicyAudience = 'all' | 'pd' | 'certificate'
export interface LearnerGroups { pd: boolean; certificate: boolean }

export function policyApplies(p: { appliesTo?: PolicyAudience }, groups: LearnerGroups): boolean {
  const a = p.appliesTo ?? 'all'
  return a === 'all' || groups[a]
}

export interface StudentPolicy {
  _id: string
  title: string
  slug: string
  summary?: string
  body?: unknown[]
  pdfUrl?: string
  effectiveDate?: string
  requiresAcknowledgement?: boolean
  acknowledgementText?: string
  dueDays?: number
  version?: string
  appliesTo: PolicyAudience
  _createdAt: string
}

export interface PolicyWithStatus extends StudentPolicy {
  acknowledgedAt?: string
  dueAt?: string
  overdue?: boolean
}

export const DEFAULT_ACK_TEXT = "I acknowledge and agree to WDA's academic integrity policies"

const POLICY_FIELDS = `_id, title, "slug": slug.current, summary, body, "pdfUrl": pdf.asset->url, effectiveDate,
  requiresAcknowledgement, acknowledgementText, dueDays, version, "appliesTo": coalesce(appliesTo, "all"), _createdAt`

export async function getActiveStudentPolicies(): Promise<StudentPolicy[]> {
  return formsClient.fetch<StudentPolicy[]>(
    `*[_type == "studentPolicy" && !(_id in path("drafts.**")) && active == true] | order(coalesce(order, 999) asc, title asc){ ${POLICY_FIELDS} }`,
  )
}

export async function getStudentPolicyBySlug(slug: string): Promise<StudentPolicy | null> {
  return formsClient.fetch<StudentPolicy | null>(
    `*[_type == "studentPolicy" && !(_id in path("drafts.**")) && active == true && slug.current == $slug][0]{ ${POLICY_FIELDS} }`,
    { slug },
  )
}

export function policyAckId(policyId: string, version: string, email: string): string {
  const safe = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '-')
  return `studentPolicyAck.${safe(policyId)}-v${safe(version)}-${safe(email)}`
}

// When the learner's acknowledgement is due: N days after they registered,
// or after the policy went live if they registered before that.
export function ackDueAt(policy: StudentPolicy, registeredAt: string | null | undefined): string {
  const days = policy.dueDays ?? 7
  const start = Math.max(
    registeredAt ? new Date(registeredAt).getTime() : Date.now(),
    new Date(policy._createdAt).getTime(),
  )
  return new Date(start + days * 86_400_000).toISOString()
}

// Policies with this learner's acknowledgement status
export async function policiesForLearner(
  emails: string[],
  registeredAt: string | null | undefined,
  groups: LearnerGroups,
): Promise<PolicyWithStatus[]> {
  const policies = (await getActiveStudentPolicies()).filter(p => policyApplies(p, groups))
  if (!emails.length) return policies
  const acks = await formsClient.fetch<Array<{ policyId: string; policyVersion: string; acknowledgedAt: string }>>(
    `*[_type == "studentPolicyAck" && lower(email) in $emails]{ policyId, policyVersion, acknowledgedAt }`,
    { emails },
  )
  const now = Date.now()
  return policies.map(p => {
    if (!p.requiresAcknowledgement) return p
    const version = p.version ?? '1.0'
    const ack = acks.find(a => a.policyId === p._id && a.policyVersion === version)
    if (ack) return { ...p, acknowledgedAt: ack.acknowledgedAt }
    const dueAt = ackDueAt(p, registeredAt)
    return { ...p, dueAt, overdue: new Date(dueAt).getTime() < now }
  })
}

// ── WDA Hub report ──────────────────────────────────────────────────────────

export interface PolicyAckReportRow {
  email: string
  name: string
  registeredAt?: string
  acknowledgedAt?: string
  dueAt: string
  overdue: boolean
}

export interface PolicyAckReport {
  policyId: string
  title: string
  version: string
  rows: PolicyAckReportRow[]
}

// Every learner with a current course (PD enrolment or DAC student) against
// each policy that needs acknowledging.
export async function getPolicyAckReport(): Promise<PolicyAckReport[]> {
  const policies = (await getActiveStudentPolicies()).filter(p => p.requiresAcknowledgement)
  if (!policies.length) return []

  const [enrolments, students, acks] = await Promise.all([
    formsClient.fetch<Array<{ email: string; name: string; enrolledAt?: string; isCertificate?: boolean }>>(
      `*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && !defined(parentEnrollment)
         && status in ["active", "extended", "locked", "expired"] && defined(student.email)]{
        "email": lower(student.email), "name": student.firstName + " " + student.lastName, enrolledAt,
        "isCertificate": count(coalesce(course->includedCourses, [])) > 0
      }`,
    ),
    formsClient.fetch<Array<{ email: string; name: string; enrolledAt?: string }>>(
      `*[_type == "student" && !(_id in path("drafts.**")) && status in ["accepted", "enrolled"] && defined(email)]{
        "email": lower(email), "name": firstName + " " + lastName, "enrolledAt": coalesce(acceptedDate, applicationDate)
      }`,
    ),
    formsClient.fetch<Array<{ policyId: string; policyVersion: string; email: string; acknowledgedAt: string }>>(
      `*[_type == "studentPolicyAck"]{ policyId, policyVersion, "email": lower(email), acknowledgedAt }`,
    ),
  ])

  // One row per learner, using their earliest registration
  const learners = new Map<string, { email: string; name: string; registeredAt?: string; groups: LearnerGroups }>()
  const rowsIn: Array<{ email: string; name: string; enrolledAt?: string; group?: keyof LearnerGroups }> = [
    ...enrolments.map(r => ({ ...r, group: (r.isCertificate ? 'certificate' : 'pd') as keyof LearnerGroups })),
    ...students,
  ]
  for (const r of rowsIn) {
    if (!r.email) continue
    const prev = learners.get(r.email)
    const groups = { ...(prev?.groups ?? { pd: false, certificate: false }) }
    if (r.group) groups[r.group] = true
    const earlier = !prev || (r.enrolledAt && (!prev.registeredAt || r.enrolledAt < prev.registeredAt))
    learners.set(r.email, earlier
      ? { email: r.email, name: r.name?.trim() || r.email, registeredAt: r.enrolledAt ?? prev?.registeredAt, groups }
      : { ...prev!, groups })
  }

  const now = Date.now()
  return policies.map(p => {
    const version = p.version ?? '1.0'
    const rows: PolicyAckReportRow[] = [...learners.values()].filter(l => policyApplies(p, l.groups)).map(({ email, name, registeredAt }) => {
      const ack = acks.find(a => a.policyId === p._id && a.policyVersion === version && a.email === email)
      const dueAt = ackDueAt(p, registeredAt)
      return {
        email, name, registeredAt,
        acknowledgedAt: ack?.acknowledgedAt,
        dueAt,
        overdue: !ack && new Date(dueAt).getTime() < now,
      }
    })
    rows.sort((a, b) => Number(!!a.acknowledgedAt) - Number(!!b.acknowledgedAt) || a.dueAt.localeCompare(b.dueAt))
    return { policyId: p._id, title: p.title, version, rows }
  })
}
