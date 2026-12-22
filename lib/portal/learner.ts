// Student portal data beyond courses: events, certificates, receipts,
// announcements and profile. Everything is looked up by the learner's
// verified email addresses.
import { formsClient as client } from '@/lib/studentForms/server'
import { stripe } from '@/lib/stripe/client'
import { OFFERING_METADATA } from '@/lib/workshops/offerings'

// ── Events (workshop and event registrations) ──────────────────────────────

export interface MyEvent {
  _id: string
  workshop: string
  date?: string
  hours: number
  deliveryMethod?: 'in-person' | 'virtual'
  checkedIn?: boolean
  certificateSent?: boolean
  // Finished (start time plus its length is in the past)
  past: boolean
}

export async function getMyEvents(emails: string[]): Promise<MyEvent[]> {
  if (!emails.length) return []
  const rows = await client.fetch<Array<Omit<MyEvent, 'past' | 'hours'> & { offeringHours?: number; preferredDate?: string }>>(
    `*[_type == "workshopRegistration" && !(_id in path("drafts.**")) && lower(email) in $emails && stripePaymentStatus == "paid"]{
      _id, workshop, deliveryMethod, checkedIn, certificateSent, preferredDate,
      "date": *[_type == "workshopDate" && _id == ^.workshopDateId][0].date,
      "offeringHours": *[_type == "workshopDate" && _id == ^.workshopDateId][0].offering->hours
    }`,
    { emails },
  )
  const now = Date.now()
  return rows
    .map(r => ({
      _id: r._id,
      workshop: r.workshop,
      date: r.date ?? (r.preferredDate && /^\d{4}-\d{2}-\d{2}/.test(r.preferredDate) ? r.preferredDate : undefined),
      hours: r.offeringHours ?? OFFERING_METADATA[r.workshop]?.hours ?? 2,
      deliveryMethod: r.deliveryMethod,
      checkedIn: r.checkedIn,
      certificateSent: r.certificateSent,
      past: false,
    }))
    .map(e => ({ ...e, past: !!e.date && new Date(e.date).getTime() + e.hours * 3_600_000 < now }))
    .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
}

export async function getMyEvent(id: string, emails: string[]): Promise<(MyEvent & { firstName?: string; lastName?: string }) | null> {
  if (!emails.length) return null
  const all = await getMyEvents(emails)
  const ev = all.find(e => e._id === id)
  if (!ev) return null
  const names = await client.fetch<{ firstName?: string; lastName?: string } | null>(
    `*[_id == $id][0]{ firstName, lastName }`,
    { id },
  )
  return { ...ev, ...(names ?? {}) }
}

// ── Certificates ───────────────────────────────────────────────────────────

export interface MyCertificate {
  kind: 'course' | 'workshop'
  id: string
  title: string
  date?: string
}

export async function getMyCertificates(emails: string[], events: MyEvent[]): Promise<MyCertificate[]> {
  if (!emails.length) return []
  const courses = await client.fetch<Array<{ _id: string; courseName: string; completedAt?: string }>>(
    `*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && lower(student.email) in $emails
       && status == "completed" && defined(completedAt) && certificateHeld != true] | order(completedAt desc){ _id, courseName, completedAt }`,
    { emails },
  )
  return [
    ...courses.map(c => ({ kind: 'course' as const, id: c._id, title: c.courseName, date: c.completedAt })),
    ...events
      .filter(e => e.checkedIn)
      .map(e => ({ kind: 'workshop' as const, id: e._id, title: e.workshop, date: e.date })),
  ]
}

// ── Receipts ───────────────────────────────────────────────────────────────

export interface MyReceipt {
  id: string
  date: string
  description: string
  amountCents: number
  // Stripe hosts its own receipt; Clover purchases use our printable page
  receiptUrl?: string
  provider: 'clover' | 'stripe'
}

export async function getMyReceipts(emails: string[]): Promise<MyReceipt[]> {
  if (!emails.length) return []

  // Clover (all online payments since 2026-11-26). A voided or refunded
  // checkout is marked failed or declined, so it's left out.
  const clover = await client.fetch<Array<{ _id: string; description?: string; amountTotalCents?: number; paidAt: string }>>(
    `*[_type == "paymentCheckout" && !(_id in path("drafts.**")) && lower(customerEmail) in $emails
       && defined(paidAt) && !(status in ["failed", "declined"])] | order(paidAt desc)[0...25]{
      _id, description, amountTotalCents, paidAt
    }`,
    { emails },
  )

  // Stripe (earlier purchases): Checkout sessions for each email
  const stripeReceipts: MyReceipt[] = []
  if (process.env.STRIPE_SECRET_KEY) {
    await Promise.all(emails.map(async email => {
      try {
        const sessions = await stripe.checkout.sessions.list({
          customer_details: { email },
          status: 'complete',
          limit: 25,
          expand: ['data.payment_intent.latest_charge', 'data.line_items'],
        })
        for (const s of sessions.data) {
          if (s.payment_status !== 'paid') continue
          const pi = typeof s.payment_intent === 'object' ? s.payment_intent : null
          const charge = pi && typeof pi.latest_charge === 'object' ? pi.latest_charge : null
          if (charge?.refunded) continue
          const items = s.line_items?.data.map(li => li.description).filter(Boolean).join(', ')
          stripeReceipts.push({
            id: s.id,
            date: new Date(s.created * 1000).toISOString(),
            description: items || 'Western Dental Academy purchase',
            amountCents: s.amount_total ?? 0,
            receiptUrl: charge?.receipt_url ?? undefined,
            provider: 'stripe',
          })
        }
      } catch (error) {
        console.error('Stripe receipts error:', error)
      }
    }))
  }

  const all: MyReceipt[] = [
    ...clover.map(c => ({
      id: c._id,
      date: c.paidAt,
      description: c.description || 'Western Dental Academy purchase',
      amountCents: c.amountTotalCents ?? 0,
      receiptUrl: `/portal/receipts/${c._id}`,
      provider: 'clover' as const,
    })),
    ...stripeReceipts,
  ]
  const seen = new Set<string>()
  return all
    .filter(r => (seen.has(r.id) ? false : (seen.add(r.id), true)))
    .sort((a, b) => b.date.localeCompare(a.date))
}

export async function getCloverReceipt(id: string, emails: string[]) {
  if (!emails.length) return null
  return client.fetch<{
    _id: string
    flow?: string
    description?: string
    amountTotalCents?: number
    paidAt: string
    customerEmail?: string
    cloverPaymentId?: string
    metadataJson?: string
  } | null>(
    `*[_type == "paymentCheckout" && !(_id in path("drafts.**")) && _id == $id && lower(customerEmail) in $emails
       && defined(paidAt) && !(status in ["failed", "declined"])][0]{
      _id, flow, description, amountTotalCents, paidAt, customerEmail, cloverPaymentId, metadataJson
    }`,
    { id, emails },
  )
}

// ── Announcements ──────────────────────────────────────────────────────────

export interface PortalAnnouncement {
  _id: string
  title: string
  message: string
  type: string
  publishedAt?: string
}

// For online-course learners: announcements for everyone or for online learners
export async function getOnlineAnnouncements(): Promise<PortalAnnouncement[]> {
  return client.fetch<PortalAnnouncement[]>(
    `*[_type == "announcement" && !(_id in path("drafts.**")) && active == true
       && (!defined(expiresAt) || expiresAt > now()) && !defined(program)
       && coalesce(audience, "all") in ["all", "online"]] | order(publishedAt desc)[0...5]{
      _id, title, message, type, publishedAt
    }`,
  )
}

// ── Profile ────────────────────────────────────────────────────────────────

export interface MyProfile {
  firstName?: string
  lastName?: string
  email: string
  phone?: string
  learnerId?: string
}

export async function getMyProfile(emails: string[]): Promise<MyProfile | null> {
  if (!emails.length) return null
  const row = await client.fetch<{ firstName?: string; lastName?: string; email?: string; phone?: string; moodleUserId?: number } | null>(
    `*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && lower(student.email) in $emails] | order(enrolledAt desc)[0]{
      "firstName": student.firstName, "lastName": student.lastName, "email": lower(student.email), "phone": student.phone,
      "moodleUserId": coalesce(moodleUserId, *[_type == "courseEnrollment" && !(_id in path("drafts.**")) && lower(student.email) in $emails && defined(moodleUserId)][0].moodleUserId)
    }`,
    { emails },
  )
  if (!row) return null
  return {
    firstName: row.firstName,
    lastName: row.lastName,
    email: row.email ?? emails[0],
    phone: row.phone,
    learnerId: row.moodleUserId ? String(row.moodleUserId + 99999) : undefined,
  }
}

// Updates the phone number on every course enrolment and event registration
// under the learner's emails. Names stay with the office, since they go on
// certificates.
export async function updateMyPhone(emails: string[], phone: string): Promise<number> {
  const ids = await client.fetch<{ enrolments: string[]; registrations: string[]; students: string[] }>(
    `{
      "enrolments": *[_type == "courseEnrollment" && !(_id in path("drafts.**")) && lower(student.email) in $emails]._id,
      "registrations": *[_type == "workshopRegistration" && !(_id in path("drafts.**")) && lower(email) in $emails]._id,
      "students": *[_type == "student" && !(_id in path("drafts.**")) && lower(email) in $emails]._id
    }`,
    { emails },
  )
  let tx = client.transaction()
  for (const id of ids.enrolments) tx = tx.patch(id, p => p.set({ 'student.phone': phone }))
  for (const id of [...ids.registrations, ...ids.students]) tx = tx.patch(id, p => p.set({ phone }))
  const count = ids.enrolments.length + ids.registrations.length + ids.students.length
  if (count) await tx.commit()
  return count
}
