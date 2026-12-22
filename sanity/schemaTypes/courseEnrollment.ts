import { defineField, defineType } from 'sanity'

export default defineType({
  name: 'courseEnrollment',
  title: 'Course Enrollment',
  type: 'document',
  fields: [
    defineField({
      name: 'student',
      title: 'Student',
      type: 'object',
      fields: [
        defineField({ name: 'firstName',    title: 'First Name',    type: 'string' }),
        defineField({ name: 'lastName',     title: 'Last Name',     type: 'string' }),
        defineField({ name: 'email',        title: 'Email',         type: 'string' }),
        defineField({ name: 'phone',        title: 'Phone',         type: 'string' }),
        defineField({ name: 'clerkUserId',  title: 'Clerk User ID', type: 'string' }),
      ],
    }),
    defineField({
      name: 'course',
      title: 'Course',
      type: 'reference',
      to: [{ type: 'onlineCourse' }],
    }),
    defineField({
      name: 'courseName',
      title: 'Course Name (frozen at checkout)',
      type: 'string',
    }),
    defineField({
      name: 'moodleUserId',
      title: 'Moodle User ID',
      type: 'number',
    }),
    defineField({
      name: 'stripeSessionId',
      title: 'Stripe Session ID',
      type: 'string',
    }),
    defineField({
      name: 'stripePaymentStatus',
      title: 'Stripe Payment Status',
      type: 'string',
    }),
    defineField({
      name: 'enrolledAt',
      title: 'Enrolled At',
      type: 'datetime',
    }),
    defineField({
      name: 'accessGrantedAt',
      title: 'Access Granted At',
      type: 'datetime',
    }),
    defineField({
      name: 'accessExpiresAt',
      title: 'Access Expires At',
      type: 'datetime',
    }),
    defineField({
      name: 'status',
      title: 'Status',
      type: 'string',
      options: {
        list: [
          { title: 'Active',    value: 'active' },
          { title: 'Extended',  value: 'extended' },
          { title: 'Expired',   value: 'expired' },
          { title: 'Suspended', value: 'suspended' },
          { title: 'Completed', value: 'completed' },
          { title: 'Locked (waiting on a prerequisite course)', value: 'locked' },
        ],
        layout: 'radio',
      },
      initialValue: 'active',
    }),
    defineField({
      name: 'parentEnrollment',
      title: 'Part of certificate / program purchase',
      type: 'reference',
      to: [{ type: 'courseEnrollment' }],
      description: 'Set on each course enrolment created from a certificate/program bundle purchase',
    }),
    defineField({
      name: 'unlockAfterCourse',
      title: 'Unlocks after course',
      type: 'reference',
      to: [{ type: 'onlineCourse' }],
      description: 'While Locked, the student is enrolled in Moodle once they complete this course',
    }),
    defineField({
      name: 'unlockedAt',
      title: 'Unlocked At',
      type: 'datetime',
    }),
    defineField({
      name: 'completedAt',
      title: 'Completed At',
      type: 'datetime',
    }),
    defineField({
      name: 'certificateSent',
      title: 'Completion Certificate Sent',
      type: 'boolean',
      initialValue: false,
    }),
    defineField({
      name: 'certificateHeld',
      title: 'Certificate Held (payment plan balance owing)',
      type: 'boolean',
      initialValue: false,
      description: 'Set when the course was completed while payments were still owing. The certificate is emailed automatically once the last payment is made.',
    }),
    defineField({
      name: 'paymentPlan',
      title: 'Payment Plan (Pay in 3)',
      type: 'object',
      description: 'Set when the learner chose Pay in 3 at registration. Payments 2 and 3 are paid through emailed links.',
      fields: [
        defineField({ name: 'totalCents', title: 'Total (cents)', type: 'number', readOnly: true }),
        defineField({
          name: 'instalments',
          title: 'Payments',
          type: 'array',
          of: [{
            type: 'object',
            name: 'planInstalment',
            fields: [
              defineField({ name: 'number',              title: 'Payment #',                type: 'number' }),
              defineField({ name: 'amountCents',         title: 'Amount (cents)',           type: 'number' }),
              defineField({ name: 'dueDate',             title: 'Due Date',                 type: 'date' }),
              defineField({
                name: 'status', title: 'Status', type: 'string',
                options: { list: [{ title: 'Due', value: 'due' }, { title: 'Paid', value: 'paid' }], layout: 'radio' },
              }),
              defineField({ name: 'paidAt',              title: 'Paid At',                  type: 'datetime' }),
              defineField({ name: 'checkoutId',          title: 'Checkout / Session ID',    type: 'string' }),
              defineField({ name: 'reminderSentAt',      title: 'Reminder Sent At',         type: 'datetime' }),
              defineField({ name: 'overdueNoticeSentAt', title: 'Last Overdue Notice At',   type: 'datetime' }),
              defineField({ name: 'overdueNoticeCount',  title: 'Overdue Notices Sent',     type: 'number' }),
            ],
            preview: {
              select: { number: 'number', amountCents: 'amountCents', dueDate: 'dueDate', status: 'status' },
              prepare({ number, amountCents, dueDate, status }) {
                return {
                  title: `Payment ${number ?? '?'}: $${((amountCents ?? 0) / 100).toFixed(2)}`,
                  subtitle: `${status === 'paid' ? 'Paid' : 'Due'} · ${dueDate ?? ''}`,
                }
              },
            },
          }],
        }),
        defineField({ name: 'complete',    title: 'All Payments Made', type: 'boolean' }),
        defineField({ name: 'completedAt', title: 'Completed At',      type: 'datetime' }),
        defineField({ name: 'duplicateCheckoutIds', title: 'Payments Made Twice (checkout IDs)', type: 'array', of: [{ type: 'string' }], readOnly: true }),
      ],
    }),
    defineField({
      name: 'lastReminderSentAt',
      title: 'Last Expiry Reminder Sent At',
      type: 'datetime',
    }),
    defineField({
      name: 'extensionStripeSessionId',
      title: 'Extension Stripe Session ID (last extension)',
      type: 'string',
    }),
    defineField({
      name: 'midpointReminderSentAt',
      title: 'Midpoint Reminder Sent At',
      type: 'datetime',
      description: 'When the halfway reminder email was sent',
    }),
    defineField({
      name: 'feedbackToken',
      title: 'Feedback Token',
      type: 'string',
      description: 'Unique token for the course feedback form URL',
    }),
    defineField({
      name: 'feedbackRating',
      title: 'Feedback Rating',
      type: 'number',
      description: '1-5 star rating',
    }),
    defineField({
      name: 'feedbackEnjoyedMost',
      title: 'What They Enjoyed Most',
      type: 'text',
    }),
    defineField({
      name: 'feedbackImprovement',
      title: 'What Could Be Improved',
      type: 'text',
    }),
    defineField({
      name: 'feedbackWouldRecommend',
      title: 'Would Recommend',
      type: 'boolean',
    }),
    defineField({
      name: 'feedbackShareConsent',
      title: 'Consents to Share Feedback',
      type: 'boolean',
    }),
    defineField({
      name: 'feedbackSubmittedAt',
      title: 'Feedback Submitted At',
      type: 'datetime',
    }),
    defineField({
      name: 'office',
      title: 'Dental Office',
      type: 'reference',
      to: [{ type: 'dentalOffice' }],
      description: 'Office the registrant works at (picked on the form or matched by staff in the WDA Hub)',
    }),
    defineField({
      name: 'officeOther',
      title: 'Office (typed by registrant)',
      type: 'string',
      description: 'What the registrant typed when their office was not in the list',
    }),
    defineField({
      name: 'officeSource',
      title: 'Office Source',
      type: 'string',
      options: {
        list: [
          { title: 'Picked by registrant', value: 'self-reported' },
          { title: 'Suggested match confirmed by staff', value: 'matched' },
          { title: 'Assigned by staff', value: 'manual' },
          { title: 'From an office group code', value: 'group-code' },
          { title: 'Not from a listed office', value: 'none' },
        ],
      },
    }),
    defineField({
      name: 'officeAssignedBy',
      title: 'Office Assigned By',
      type: 'string',
      readOnly: true,
    }),
    defineField({
      name: 'referredByFirstName',
      title: 'Referred By (First Name)',
      type: 'string',
      description: 'First name of the person who referred this registrant (refer-a-friend reward)',
    }),
    defineField({
      name: 'referredByLastName',
      title: 'Referred By (Last Name)',
      type: 'string',
    }),
    defineField({
      name: 'referredByEmail',
      title: 'Referred By (Email)',
      type: 'string',
      description: 'When given, the referrer is emailed a 25% off referral code automatically after payment',
    }),
    defineField({
      name: 'referralRewardSent',
      title: 'Referral Reward Sent',
      type: 'boolean',
      initialValue: false,
      description: 'Set automatically when the referral code is emailed; tick by hand if you sent one from the WDA Hub',
    }),
    defineField({
      name: 'referralRewardCode',
      title: 'Referral Reward Code',
      type: 'string',
      readOnly: true,
      description: 'The 25% code emailed to the referrer for this registration',
    }),
    defineField({
      name: 'groupCode',
      title: 'Group Code Used',
      type: 'reference',
      to: [{ type: 'groupCode' }],
      readOnly: true,
    }),
    defineField({
      name: 'groupCodeText',
      title: 'Group Code (text)',
      type: 'string',
      readOnly: true,
    }),
    defineField({
      name: 'groupCodePercent',
      title: 'Group Code Percent Off',
      type: 'number',
      readOnly: true,
    }),
    defineField({
      name: 'discountDollars',
      title: 'Discount (CAD)',
      type: 'number',
      readOnly: true,
      description: 'Amount taken off the course price by the code used at checkout',
    }),
  ],
  preview: {
    select: {
      firstName:  'student.firstName',
      lastName:   'student.lastName',
      courseName: 'courseName',
      status:     'status',
    },
    prepare({ firstName, lastName, courseName, status }) {
      return {
        title:    `${firstName ?? ''} ${lastName ?? ''}`.trim() || 'Unknown Student',
        subtitle: `${courseName ?? 'Unknown Course'} · ${status ?? 'unknown'}`,
      }
    },
  },
})
