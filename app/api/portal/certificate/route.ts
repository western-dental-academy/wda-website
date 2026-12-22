import { NextRequest } from 'next/server'
import { auth, currentUser } from '@clerk/nextjs/server'
import { formsClient as client, verifiedEmails } from '@/lib/studentForms/server'
import { generateCompletionCertificate } from '@/lib/courses/completionCertificate'
import { generateWorkshopCertificate } from '@/lib/workshops/certificate'
import { getMyEvent } from '@/lib/portal/learner'

// GET ?kind=course|workshop&id=… — a learner downloads their own certificate.
// The PDF is made again from the same details as the emailed one.
export async function GET(req: NextRequest) {
  const { userId } = await auth()
  if (!userId) return new Response('Please sign in again.', { status: 401 })
  const emails = verifiedEmails(await currentUser())
  const kind = req.nextUrl.searchParams.get('kind')
  const id = req.nextUrl.searchParams.get('id') ?? ''
  if (!id || !emails.length) return new Response('Not found', { status: 404 })

  const safeName = (s: string) => s.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const pdfResponse = (pdf: Buffer, name: string) =>
    new Response(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="WDA-Certificate-${safeName(name)}.pdf"`,
        'Cache-Control': 'private, no-store',
      },
    })

  try {
    if (kind === 'course') {
      const e = await client.fetch<{
        courseName: string
        completedAt: string
        firstName?: string
        lastName?: string
        hours?: number
        childHours?: number
        summary?: string
      } | null>(
        `*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && _id == $id && lower(student.email) in $emails
           && status == "completed" && defined(completedAt) && certificateHeld != true][0]{
          courseName, completedAt, "firstName": student.firstName, "lastName": student.lastName,
          "hours": course->hours,
          "summary": course->certificateSummary,
          "childHours": math::sum(*[_type == "courseEnrollment" && !(_id in path("drafts.**")) && parentEnrollment._ref == ^._id].course->hours)
        }`,
        { id, emails },
      )
      if (!e) return new Response('Not found', { status: 404 })
      const pdf = await generateCompletionCertificate({
        firstName: e.firstName ?? '',
        lastName: e.lastName ?? '',
        courseName: e.courseName,
        completedAt: e.completedAt,
        hours: e.hours ?? e.childHours ?? 0,
        summary: e.summary,
      })
      return pdfResponse(pdf, e.courseName)
    }

    if (kind === 'workshop') {
      const ev = await getMyEvent(id, emails)
      if (!ev || !ev.checkedIn) return new Response('Not found', { status: 404 })
      const pdf = await generateWorkshopCertificate({
        firstName: ev.firstName ?? '',
        lastName: ev.lastName ?? '',
        workshop: ev.workshop,
        workshopDate: ev.date ?? '',
      })
      return pdfResponse(pdf, ev.workshop)
    }
  } catch (error) {
    console.error('Portal certificate error:', error)
    return new Response('Sorry, the certificate could not be made. Please contact info@westerndentalacademy.com.', { status: 500 })
  }

  return new Response('Not found', { status: 404 })
}
