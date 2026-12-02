import { NextRequest } from 'next/server'
import { auth, currentUser } from '@clerk/nextjs/server'
import { formsClient, FORMS_ADMIN_EMAILS } from '@/lib/studentForms/server'

// GET ?id=studentFormFile.… — streams a private supporting document to staff
export async function GET(req: NextRequest) {
  const { userId } = await auth()
  if (!userId) return new Response('Unauthorized', { status: 401 })
  const user = await currentUser()
  if (!FORMS_ADMIN_EMAILS.includes(user?.emailAddresses[0]?.emailAddress ?? '')) return new Response('Forbidden', { status: 403 })

  const id = req.nextUrl.searchParams.get('id') ?? ''
  if (!id.startsWith('studentFormFile.')) return new Response('Not found', { status: 404 })
  const file = await formsClient.fetch<{ filename: string; contentType: string; data: string } | null>(
    `*[_type == "studentFormFile" && _id == $id][0]{ filename, contentType, data }`,
    { id },
  )
  if (!file?.data) return new Response('Not found', { status: 404 })

  const buf = Buffer.from(file.data, 'base64')
  const inline = /^(application\/pdf|image\/(jpeg|png))$/.test(file.contentType)
  return new Response(new Uint8Array(buf), {
    headers: {
      'Content-Type': file.contentType,
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${file.filename.replace(/"/g, '')}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
