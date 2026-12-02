import { defineArrayMember, defineField, defineType } from 'sanity'

// A policy shown to learners in the student portal (Policies section).
// When "Learners must acknowledge" is on, each learner is asked to agree to it
// within the set number of days of registering. Changing the Version asks
// everyone to agree again.
export default defineType({
  name: 'studentPolicy',
  title: 'Student Policy',
  type: 'document',
  fields: [
    defineField({ name: 'title', title: 'Title', type: 'string', validation: R => R.required() }),
    defineField({ name: 'slug', title: 'Slug', type: 'slug', options: { source: 'title', maxLength: 96 }, validation: R => R.required() }),
    defineField({
      name: 'active', title: 'Active', type: 'boolean', initialValue: false,
      description: 'Only active policies are shown in the student portal. Leave off while drafting.',
    }),
    defineField({
      name: 'appliesTo', title: 'Applies To', type: 'string', initialValue: 'all',
      options: {
        list: [
          { title: 'All learners', value: 'all' },
          { title: 'Professional Development learners', value: 'pd' },
          { title: 'Certificate learners', value: 'certificate' },
        ],
        layout: 'radio',
      },
      description: 'Learners only see the policies that match the courses they are registered in.',
    }),
    defineField({ name: 'order', title: 'Order', type: 'number', description: 'Lower numbers are listed first.' }),
    defineField({ name: 'summary', title: 'Summary', type: 'text', rows: 2, description: 'One or two sentences shown in the policy list.' }),
    defineField({
      name: 'body', title: 'Policy Text', type: 'array', of: [defineArrayMember({ type: 'block' })],
      description: 'Shown on the page. You can leave this empty and attach a PDF instead.',
    }),
    defineField({
      name: 'pdf', title: 'PDF Copy', type: 'file', options: { accept: 'application/pdf' },
      description: 'Optional. Learners can open or download it.',
    }),
    defineField({ name: 'effectiveDate', title: 'Effective Date', type: 'date' }),
    defineField({
      name: 'requiresAcknowledgement', title: 'Learners must acknowledge', type: 'boolean', initialValue: false,
    }),
    defineField({
      name: 'acknowledgementText', title: 'Acknowledgement Button Text', type: 'string',
      initialValue: "I acknowledge and agree to WDA's academic integrity policies",
      hidden: ({ document }) => !document?.requiresAcknowledgement,
    }),
    defineField({
      name: 'dueDays', title: 'Due Within (days of registering)', type: 'number', initialValue: 7,
      hidden: ({ document }) => !document?.requiresAcknowledgement,
    }),
    defineField({
      name: 'version', title: 'Version', type: 'string', initialValue: '1.0',
      description: 'Change this when learners must agree again. Fixing a typo? Leave it alone.',
      hidden: ({ document }) => !document?.requiresAcknowledgement,
    }),
  ],
  orderings: [{ title: 'Order', name: 'order', by: [{ field: 'order', direction: 'asc' }, { field: 'title', direction: 'asc' }] }],
  preview: {
    select: { title: 'title', active: 'active', ack: 'requiresAcknowledgement', version: 'version', appliesTo: 'appliesTo' },
    prepare: ({ title, active, ack, version, appliesTo }) => ({
      title,
      subtitle: [
        active ? 'Active' : 'Off',
        appliesTo === 'pd' ? 'Professional Development' : appliesTo === 'certificate' ? 'Certificate' : 'All learners',
        ack ? `Acknowledgement required (v${version ?? '1.0'})` : ''].filter(Boolean).join(' · '),
    }),
  },
})
