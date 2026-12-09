import { defineField, defineType } from 'sanity'

// Office group codes: a percent off online courses for staff at one dental
// office, good for a set number of paid enrolments. Entered in the same
// Redeem Code box as gift certificates and referral codes (one code per checkout).
// A use is counted only when payment completes (lib/courses/fulfil.ts).

export default defineType({
  name: 'groupCode',
  title: 'Group Code',
  type: 'document',
  fields: [
    defineField({
      name: 'code',
      title: 'Code',
      type: 'string',
      description: 'Letters and numbers only, e.g. PARKDENTAL15. Stored in capitals; customers can type it in any case.',
      validation: R => R.required().regex(/^[A-Z0-9]{4,24}$/, { name: 'capital letters and numbers, 4–24 characters' }),
    }),
    defineField({
      name: 'percentOff',
      title: 'Percent Off',
      type: 'number',
      description: 'Taken off the course price only (never the textbook fee). No dollar cap. 1–50%.',
      initialValue: 10,
      validation: R => R.required().min(1).max(50).integer(),
    }),
    defineField({
      name: 'maxUses',
      title: 'Max Uses',
      type: 'number',
      description: 'How many paid enrolments can use this code',
      initialValue: 2,
      validation: R => R.required().min(1).integer(),
    }),
    defineField({
      name: 'usesCount',
      title: 'Uses So Far',
      type: 'number',
      initialValue: 0,
      readOnly: true,
      description: 'Counted automatically when a payment using this code completes',
    }),
    defineField({
      name: 'expiresAt',
      title: 'Expires At',
      type: 'datetime',
      description: 'Default: end of day Jan 31, 2027 (Alberta time)',
      initialValue: '2027-01-31T23:59:59.000-06:00',
      validation: R => R.required(),
    }),
    defineField({
      name: 'office',
      title: 'Dental Office',
      type: 'reference',
      to: [{ type: 'dentalOffice' }],
      description: 'Optional. Enrolments using the code are credited to this office (Office Outreach leaderboard).',
    }),
    defineField({
      name: 'allowedCourses',
      title: 'Allowed Courses',
      type: 'array',
      of: [{ type: 'reference', to: [{ type: 'onlineCourse' }] }],
      description: 'Leave empty to allow any online course',
      initialValue: [
        { _type: 'reference', _ref: 'course-wda102pd', _key: 'wda102pd' },
        { _type: 'reference', _ref: 'course-ipc-office-foundations-certificate', _key: 'ipccert' },
      ],
    }),
    defineField({
      name: 'active',
      title: 'Active',
      type: 'boolean',
      initialValue: true,
    }),
    defineField({ name: 'notes', title: 'Notes', type: 'text', rows: 2 }),
    defineField({ name: 'createdBy', title: 'Created By', type: 'string', readOnly: true }),
    defineField({ name: 'createdAt', title: 'Created At', type: 'datetime', readOnly: true }),
    defineField({
      name: 'redemptions',
      title: 'Redemptions',
      type: 'array',
      readOnly: true,
      of: [{
        type: 'object',
        fields: [
          { name: 'redeemedAt',     type: 'datetime', title: 'Redeemed At' },
          { name: 'redeemedBy',     type: 'string',   title: 'Redeemed By (email)' },
          { name: 'courseName',     type: 'string',   title: 'Course' },
          { name: 'discountDollars', type: 'number',  title: 'Discount (CAD)' },
          { name: 'enrollmentId',   type: 'string',   title: 'Enrolment ID' },
        ],
      }],
    }),
  ],
  preview: {
    select: { code: 'code', percentOff: 'percentOff', usesCount: 'usesCount', maxUses: 'maxUses', office: 'office.name', active: 'active' },
    prepare({ code, percentOff, usesCount, maxUses, office, active }) {
      return {
        title: code ?? 'Group Code',
        subtitle: `${percentOff ?? 0}% off · ${usesCount ?? 0}/${maxUses ?? 0} used${office ? ` · ${office}` : ''}${active === false ? ' · inactive' : ''}`,
      }
    },
  },
})
