import { NextRequest } from 'next/server'
import { auth, currentUser } from '@clerk/nextjs/server'
import { verifiedEmails } from '@/lib/studentForms/server'
import { getMyEvent } from '@/lib/portal/learner'

const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/[,;]/g, m => '\\' + m).replace(/\n/g, '\\n')

// GET ?id=<registration id> — add one of your events to your calendar
export async function GET(req: NextRequest) {
  const { userId } = await auth()
  if (!userId) return new Response('Please sign in again.', { status: 401 })
  const emails = verifiedEmails(await currentUser())
  const ev = await getMyEvent(req.nextUrl.searchParams.get('id') ?? '', emails)
  if (!ev?.date || !ev.date.includes('T')) return new Response('Not found', { status: 404 })

  const start = new Date(ev.date)
  const end = new Date(start.getTime() + ev.hours * 3_600_000)
  const where = ev.deliveryMethod === 'virtual'
    ? 'Online (Microsoft Teams). Your join link comes in a separate email from Microsoft Teams.'
    : 'Western Dental Academy'
  const body = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Western Dental Academy//Student Portal//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${ev._id}@westerndentalacademy.com`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${esc(ev.workshop)}`,
    `LOCATION:${esc(where)}`,
    `DESCRIPTION:${esc('Questions? 587-269-1644 or info@westerndentalacademy.com')}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n')

  return new Response(body, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="wda-event.ics"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
