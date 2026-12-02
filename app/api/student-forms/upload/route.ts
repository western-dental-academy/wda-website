import { NextRequest } from 'next/server'
import { randomUUID } from 'crypto'
import { auth, currentUser } from '@clerk/nextjs/server'
import { ALLOWED_FILE_TYPES, MAX_FILE_BYTES, MAX_FILES } from '@/lib/studentForms/shared'
import { formsClient, getForm, newFileId, verifiedEmails } from '@/lib/studentForms/server'

const bad = (error: string, status = 400) => Response.json({ error }, { status })

// POST multipart { formId, file } — one supporting document for the learner's
// own extension request, stored privately (see lib/studentForms/server.ts).
export async function POST(req: NextRequest) {
  const { userId } = await auth()
  if (!userId) return bad('Please sign in again.', 401)
  const emails = verifiedEmails(await currentUser())

  let data: FormData
  try {
    data = await req.formData()
  } catch {
    return bad('Upload failed. Please try again.')
  }
  const form = await getForm(String(data.get('formId') ?? ''))
  if (!form || !emails.includes(form.email.toLowerCase())) return bad('Form not found.', 404)
  if (form.formType !== 'extension' || form.status !== 'submitted') return bad('Files can no longer be added to this form.', 409)
  if ((form.files?.length ?? 0) >= MAX_FILES) return bad(`You can attach up to ${MAX_FILES} files.`)
  // Only within the first hour after submitting (the form uploads straight after)
  if (Date.now() - new Date(form.submittedAt).getTime() > 3_600_000) return bad('Files can no longer be added to this form. Please email them to info@westerndentalacademy.com.', 409)

  const file = data.get('file')
  if (!(file instanceof File)) return bad('No file received.')
  if (!ALLOWED_FILE_TYPES[file.type]) return bad(`${file.name}: please upload a PDF, Word document, or photo (JPG, PNG, HEIC).`)
  if (file.size > MAX_FILE_BYTES) return bad(`${file.name} is larger than 4 MB. Please upload a smaller copy.`)

  const buf = Buffer.from(await file.arrayBuffer())
  const fileId = newFileId()
  const filename = file.name.replace(/[^\w.\- ()]/g, '_').slice(0, 120) || 'document'
  await formsClient.create({
    _id: fileId,
    _type: 'studentFormFile',
    formId: form._id,
    filename,
    contentType: file.type,
    size: file.size,
    uploadedAt: new Date().toISOString(),
    data: buf.toString('base64'),
  })
  await formsClient
    .patch(form._id)
    .setIfMissing({ files: [] })
    .append('files', [{ _key: randomUUID().slice(0, 12), _type: 'formFile', fileId, filename, contentType: file.type, size: file.size }])
    .commit()

  return Response.json({ ok: true })
}
