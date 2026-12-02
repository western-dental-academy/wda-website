import { defineField, defineType } from 'sanity'

// A supporting document uploaded with a student form. The file itself is kept
// as base64 on this private ("studentFormFile.<id>") document rather than as a
// Sanity asset, because Sanity assets are served from a public CDN. Staff open
// it from the WDA Hub, which streams it after checking they are an admin.
export default defineType({
  name: 'studentFormFile',
  title: 'Student Form File',
  type: 'document',
  readOnly: true,
  fields: [
    defineField({ name: 'formId', title: 'Form', type: 'string' }),
    defineField({ name: 'filename', title: 'File Name', type: 'string' }),
    defineField({ name: 'contentType', title: 'Type', type: 'string' }),
    defineField({ name: 'size', title: 'Size (bytes)', type: 'number' }),
    defineField({ name: 'uploadedAt', title: 'Uploaded', type: 'datetime' }),
    defineField({ name: 'data', title: 'Data', type: 'text', hidden: true }),
  ],
  preview: { select: { title: 'filename', subtitle: 'contentType' } },
})
