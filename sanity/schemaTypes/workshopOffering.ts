import { defineField, defineType } from 'sanity'

export default defineType({
  name: 'workshopOffering',
  title: 'Workshop Offering',
  type: 'document',
  fields: [
    defineField({
      name: 'title',
      title: 'Title',
      type: 'string',
      validation: Rule => Rule.required(),
    }),
    defineField({
      name: 'category',
      title: 'Category',
      type: 'string',
      options: {
        list: [
          { title: 'Workshop',      value: 'workshop'      },
          { title: 'Course',        value: 'course'        },
          { title: 'Guest Speaker', value: 'guest-speaker' },
        ],
        layout: 'radio',
      },
      validation: Rule => Rule.required(),
    }),
    defineField({
      name: 'description',
      title: 'Description',
      type: 'text',
    }),
    defineField({
      name: 'price',
      title: 'In-Person Price (CAD)',
      type: 'number',
    }),
    defineField({
      name: 'hasVirtualOption',
      title: 'Offers Virtual Attendance',
      type: 'boolean',
      initialValue: false,
    }),
    defineField({
      name: 'virtualOnly',
      title: 'Online Only (Teams webinar, no in-person seats)',
      type: 'boolean',
      description: 'Registrants are signed up as virtual attendees and get their Teams join link by email. Set the price in In-Person Price.',
      initialValue: false,
    }),
    defineField({
      name: 'virtualPrice',
      title: 'Virtual Price (CAD)',
      type: 'number',
      description: 'Only used when Offers Virtual Attendance is enabled.',
    }),
    defineField({
      name: 'capacity',
      title: 'In-Person Capacity',
      type: 'number',
    }),
    defineField({
      name: 'hours',
      title: 'CADA CPP Hours',
      type: 'number',
    }),
    defineField({
      name: 'cadaCppCodes',
      title: 'CADA CPP Codes',
      type: 'array',
      of: [{ type: 'string' }],
    }),
    defineField({
      name: 'teamsWebinarId',
      title: 'Teams Webinar ID',
      type: 'string',
      description: 'The Teams webinar ID from the event share link. Used to auto-register virtual attendees.',
    }),
    defineField({
      name: 'durationMinutes',
      title: 'Session Length (minutes)',
      type: 'number',
      description: 'Length of each session in minutes. Used to time the follow-up email (60 if blank).',
      validation: Rule => Rule.min(1).integer(),
    }),
    defineField({
      name: 'followUpMessage',
      title: 'Follow-Up Email',
      type: 'text',
      rows: 8,
      description: 'Follow-up email sent to every registrant 15 minutes after their session ends. Blank = no follow-up. Blank lines separate paragraphs; URLs become links.',
    }),
    defineField({
      name: 'includesFood',
      title: 'Includes Food (Beverages/Snacks/Lunch)',
      type: 'boolean',
      description: 'Enable to show dietary restrictions field on the registration form for in-person attendees',
      initialValue: false,
    }),
  ],
  preview: {
    select: { title: 'title', subtitle: 'category' },
    prepare({ title, subtitle }) {
      return { title: title ?? 'Untitled Offering', subtitle: subtitle ?? '' }
    },
  },
})
