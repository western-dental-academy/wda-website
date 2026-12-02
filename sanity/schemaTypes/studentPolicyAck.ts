import { defineField, defineType } from 'sanity'

// A learner's acknowledgement of a student policy version, from the portal.
// Stored under a private "studentPolicyAck.<id>" id.
export default defineType({
  name: 'studentPolicyAck',
  title: 'Student Policy Acknowledgement',
  type: 'document',
  readOnly: true,
  fields: [
    defineField({ name: 'policyId', title: 'Policy', type: 'string' }),
    defineField({ name: 'policyTitle', title: 'Policy Title', type: 'string' }),
    defineField({ name: 'policyVersion', title: 'Version', type: 'string' }),
    defineField({ name: 'email', title: 'Learner Email', type: 'string' }),
    defineField({ name: 'learnerName', title: 'Learner Name', type: 'string' }),
    defineField({ name: 'statement', title: 'Statement Agreed To', type: 'string' }),
    defineField({ name: 'acknowledgedAt', title: 'Acknowledged', type: 'datetime' }),
    defineField({ name: 'ipAddress', title: 'IP Address', type: 'string' }),
    defineField({ name: 'userAgent', title: 'Browser', type: 'string' }),
  ],
  preview: {
    select: { title: 'learnerName', subtitle: 'policyTitle', date: 'acknowledgedAt' },
    prepare: ({ title, subtitle, date }) => ({ title, subtitle: `${subtitle ?? ''} · ${date ? new Date(date).toLocaleDateString('en-CA') : ''}` }),
  },
})
