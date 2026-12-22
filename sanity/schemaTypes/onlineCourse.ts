import { defineField, defineType } from 'sanity'

export default defineType({
  name: 'onlineCourse',
  title: 'Online Course',
  type: 'document',
  fields: [
    defineField({
      name: 'title',
      title: 'Title',
      type: 'string',
      validation: Rule => Rule.required(),
    }),
    defineField({
      name: 'slug',
      title: 'Slug',
      type: 'slug',
      options: { source: 'title', maxLength: 96 },
    }),
    defineField({
      name: 'description',
      title: 'Description',
      type: 'text',
      rows: 4,
    }),
    defineField({
      name: 'details',
      title: 'Key Details',
      type: 'array',
      of: [{ type: 'string' }],
      description: 'Optional short bullet points shown under the description on the Courses tab (e.g. subjects, completion time, practical)',
    }),
    defineField({
      name: 'prerequisites',
      title: 'Prerequisites',
      type: 'array',
      of: [{ type: 'string' }],
      description: 'One per line, shown as a bulleted list under the description on the Courses tab',
    }),
    defineField({
      name: 'courseOutline',
      title: 'Course Outline (PDF)',
      type: 'file',
      options: { accept: 'application/pdf' },
      description: 'Shown as a "View the course outline" link on the Courses tab. Upload a new PDF here to replace it.',
    }),
    defineField({
      name: 'image',
      title: 'Course Image',
      type: 'image',
      description: 'Card image shown on the website Courses tab (16:9, e.g. 1600×900 — same image as the Moodle course card)',
      options: { hotspot: true },
      fields: [
        defineField({
          name: 'alt',
          title: 'Alt text',
          type: 'string',
        }),
      ],
    }),
    defineField({
      name: 'price',
      title: 'Price (CAD)',
      type: 'number',
      validation: Rule => Rule.required().min(0),
    }),
    defineField({
      name: 'hasPractical',
      title: 'Has In-Person Practical',
      type: 'boolean',
      description: 'When on, the Courses tab shows "Online Theory · Hands-on Practical" under the price instead of hours and access days',
    }),
    defineField({
      name: 'paymentPlanAvailable',
      title: 'Offer Pay in 3',
      type: 'boolean',
      initialValue: false,
      description: 'When on, learners can choose three monthly payments at registration (first payment now, then 30 and 60 days later). Online access opens with the first payment; the practical and Certificate of Completion wait until the last.',
    }),
    defineField({
      name: 'priceNote',
      title: 'Price Note',
      type: 'string',
      description: 'Optional text shown right after the price, e.g. "+ textbook fee". Not charged at checkout.',
    }),
    defineField({
      name: 'moodleCourseId',
      title: 'Moodle Course ID',
      type: 'number',
      description: 'Leave blank for a certificate/program that is sold as a bundle of the courses listed under "Included Courses"',
      validation: Rule => Rule.integer().positive().custom((value, ctx) => {
        const included = (ctx.document as { includedCourses?: unknown[] } | undefined)?.includedCourses
        if (value == null && !(included && included.length > 0)) return 'Required (unless Included Courses are listed)'
        return true
      }),
    }),
    defineField({
      name: 'includedCourses',
      title: 'Included Courses (certificate / program bundle)',
      type: 'array',
      description: 'Buying this item enrols the student in each course below instead of a single Moodle course. A course with "Unlocks after" stays locked until the student completes that course in Moodle.',
      of: [
        {
          type: 'object',
          name: 'includedCourse',
          fields: [
            defineField({
              name: 'course',
              title: 'Course',
              type: 'reference',
              to: [{ type: 'onlineCourse' }],
              validation: Rule => Rule.required(),
            }),
            defineField({
              name: 'unlockAfter',
              title: 'Unlocks after (leave blank = open from the start)',
              type: 'reference',
              to: [{ type: 'onlineCourse' }],
            }),
          ],
          preview: {
            select: { title: 'course.title', after: 'unlockAfter.title' },
            prepare({ title, after }: { title?: string; after?: string }) {
              return { title: title ?? 'Course', subtitle: after ? `Unlocks after ${after}` : 'Open from the start' }
            },
          },
        },
      ],
    }),
    defineField({
      name: 'accessDurationDays',
      title: 'Access Duration (days)',
      type: 'number',
      initialValue: 365,
      description: 'How many days the learner has access after purchase',
    }),
    defineField({
      name: 'hours',
      title: 'Course Hours',
      type: 'number',
      description: 'Total hours for the certificate of completion',
    }),
    defineField({
      name: 'certificateSummary',
      title: 'Certificate Summary',
      type: 'text',
      rows: 3,
      description: 'One or two sentences on what the learner covered. Printed on the Certificate of Completion. Keep under about 300 characters.',
      validation: (Rule) => Rule.max(400),
    }),
    defineField({
      name: 'extensionPrice',
      title: 'Extension Price (CAD)',
      type: 'number',
      description: 'Price to purchase a 3-week access extension (leave blank to disable extensions)',
    }),
    defineField({
      name: 'sortOrder',
      title: 'Sort Order',
      type: 'number',
      description: 'Lower numbers show first on the Courses tab (e.g. 1 = top). Courses without a number follow, A to Z.',
    }),
    defineField({
      name: 'active',
      title: 'Active (visible on website)',
      type: 'boolean',
      initialValue: true,
    }),
  ],
  preview: {
    select: { title: 'title', price: 'price', active: 'active' },
    prepare({ title, price, active }) {
      return {
        title: title ?? 'Untitled Course',
        subtitle: `${price != null ? `$${price} CAD` : 'No price set'} · ${active ? 'Active' : 'Inactive'}`,
      }
    },
  },
})
