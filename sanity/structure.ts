import type { StructureResolver } from "sanity/structure";

export const structure: StructureResolver = (S) =>
  S.list()
    .title("Content")
    .items([
      S.listItem()
        .title("Programs")
        .schemaType("program")
        .child(S.documentTypeList("program").title("Programs")),
      S.listItem()
        .title("Team Members")
        .schemaType("teamMember")
        .child(S.documentTypeList("teamMember").title("Team Members")),
      S.listItem()
        .title("Testimonials")
        .schemaType("testimonial")
        .child(S.documentTypeList("testimonial").title("Testimonials")),
      S.listItem()
        .title("Blog Posts")
        .schemaType("blogPost")
        .child(S.documentTypeList("blogPost").title("Blog Posts")),
      S.listItem()
        .title("FAQ")
        .schemaType("faqItem")
        .child(S.documentTypeList("faqItem").title("FAQ")),
      S.listItem()
        .title("Students")
        .schemaType("student")
        .child(S.documentTypeList("student").title("Students")),
      S.listItem()
        .title('Newsletters')
        .schemaType('newsletter')
        .child(
          S.documentTypeList('newsletter')
            .title('Newsletters')
            .defaultOrdering([{ field: 'sendDate', direction: 'desc' }])
        ),
      S.listItem()
        .title('Subscribers')
        .schemaType('subscriber')
        .child(S.documentTypeList('subscriber').title('Subscribers')),
      S.listItem()
        .title('Announcements')
        .schemaType('announcement')
        .child(S.documentTypeList('announcement').title('Announcements')),

      S.divider(),

      S.listItem()
        .title('Professional Development')
        .child(
          S.list()
            .title('Professional Development')
            .items([
              S.listItem()
                .title('Events')
                .child(
                  S.list()
                    .title('Events')
                    .items([
                      S.listItem()
                        .title('Offerings')
                        .child(
                          S.documentTypeList('workshopOffering')
                            .title('Offerings')
                            .filter('_type == "workshopOffering" && (category == "workshop" || category == "guest-speaker")')
                        ),
                      S.listItem()
                        .title('Workshop Dates')
                        .schemaType('workshopDate')
                        .child(S.documentTypeList('workshopDate').title('Workshop Dates')),
                      S.listItem()
                        .title('Workshop Registrations')
                        .schemaType('workshopRegistration')
                        .child(S.documentTypeList('workshopRegistration').title('Workshop Registrations')),
                      S.listItem()
                        .title('Workshop Waitlist')
                        .schemaType('workshopWaitlist')
                        .child(S.documentTypeList('workshopWaitlist').title('Workshop Waitlist')),
                      S.listItem()
                        .title('Workshop QR Feedback')
                        .child(
                          S.documentTypeList('workshopFeedback')
                            .title('Workshop QR Feedback')
                        ),
                    ])
                ),
              S.listItem()
                .title('Courses')
                .child(
                  S.list()
                    .title('Courses')
                    .items([
                      S.listItem()
                        .title('Online Courses')
                        .schemaType('onlineCourse')
                        .child(S.documentTypeList('onlineCourse').title('Online Courses')),
                      S.listItem()
                        .title('Course Enrollments')
                        .schemaType('courseEnrollment')
                        .child(S.documentTypeList('courseEnrollment').title('Course Enrollments')),
                      S.listItem()
                        .title('Workshop Course Offerings (Legacy)')
                        .child(
                          S.documentTypeList('workshopOffering')
                            .title('Workshop Course Offerings')
                            .filter('_type == "workshopOffering" && category == "course"')
                        ),
                    ])
                ),
            ])
        ),

      S.divider(),

      S.listItem()
        .title('Exam Invigilation')
        .id('examInvigilation')
        .child(
          S.list()
            .title('Exam Invigilation')
            .items([
              S.listItem()
                .title('Settings (hours, capacity, closed days)')
                .id('invigilationSettings')
                .child(
                  S.document()
                    .schemaType('invigilationSettings')
                    .documentId('invigilationSettings')
                    .title('Exam Invigilation Settings')
                ),
              S.listItem()
                .title('Upcoming Bookings')
                .child(
                  S.documentTypeList('invigilationBooking')
                    .title('Upcoming Bookings')
                    .filter('_type == "invigilationBooking" && stripePaymentStatus == "paid" && dateTime(date + "T23:59:59Z") >= now()')
                    .defaultOrdering([{ field: 'date', direction: 'asc' }, { field: 'startTime', direction: 'asc' }])
                ),
              S.listItem()
                .title('All Bookings')
                .schemaType('invigilationBooking')
                .child(S.documentTypeList('invigilationBooking').title('All Bookings')),
            ])
        ),

      S.divider(),

      S.listItem()
        .title('Staff Time Tracking')
        .child(
          S.list()
            .title('Staff Time Tracking')
            .items([
              S.listItem()
                .title('Staff Members')
                .schemaType('staffMember')
                .child(S.documentTypeList('staffMember').title('Staff Members')),
              S.listItem()
                .title('Hours Log')
                .schemaType('hoursLog')
                .child(S.documentTypeList('hoursLog').title('Hours Log')),
              S.listItem()
                .title('Time-Off Requests')
                .schemaType('timeOffRequest')
                .child(S.documentTypeList('timeOffRequest').title('Time-Off Requests')),
            ])
        ),

      S.listItem()
        .title('Staff Policies')
        .child(
          S.list()
            .title('Staff Policies')
            .items([
              S.listItem()
                .title('Policies')
                .schemaType('policy')
                .child(S.documentTypeList('policy').title('Policies')),
              S.listItem()
                .title('Signed Acknowledgements')
                .schemaType('policyAcknowledgement')
                .child(
                  S.documentTypeList('policyAcknowledgement')
                    .title('Signed Acknowledgements')
                    .defaultOrdering([{ field: 'acknowledgedAt', direction: 'desc' }])
                ),
            ])
        ),

      S.listItem()
        .title('Student Forms & Policies')
        .child(
          S.list()
            .title('Student Forms & Policies')
            .items([
              S.listItem()
                .title('Student Forms (Extension / Withdrawal)')
                .schemaType('studentFormRequest')
                .child(
                  S.documentTypeList('studentFormRequest')
                    .title('Student Forms')
                    .defaultOrdering([{ field: 'submittedAt', direction: 'desc' }])
                ),
              S.listItem()
                .title('Student Policies')
                .schemaType('studentPolicy')
                .child(S.documentTypeList('studentPolicy').title('Student Policies')),
              S.listItem()
                .title('Student Policy Acknowledgements')
                .schemaType('studentPolicyAck')
                .child(
                  S.documentTypeList('studentPolicyAck')
                    .title('Student Policy Acknowledgements')
                    .defaultOrdering([{ field: 'acknowledgedAt', direction: 'desc' }])
                ),
            ])
        ),

      S.divider(),

      S.listItem()
        .title('Tasks')
        .schemaType('task')
        .child(S.documentTypeList('task').title('Tasks')),

      S.divider(),

      S.listItem()
        .title('Dental Offices (Outreach)')
        .schemaType('dentalOffice')
        .child(S.documentTypeList('dentalOffice').title('Dental Offices').defaultOrdering([{ field: 'name', direction: 'asc' }])),

      S.divider(),

      S.listItem()
        .title('Gift Certificates')
        .schemaType('giftCertificate')
        .child(S.documentTypeList('giftCertificate').title('Gift Certificates')),

      S.listItem()
        .title('Giveaway Draws')
        .schemaType('giveawayDraw')
        .child(S.documentTypeList('giveawayDraw').title('Giveaway Draws')),
    ]);
