import { type SchemaTypeDefinition } from "sanity";
import { programType } from "./program";
import { teamMemberType } from "./teamMember";
import { testimonialType } from "./testimonial";
import { blogPostType } from "./blogPost";
import { faqItemType } from "./faqItem";
import student from "./student";
import subscriber from './subscriber'
import announcement from './announcement'
import staffMember from './staffMember'
import hoursLog from './hoursLog'
import timeOffRequest from './timeOffRequest'
import workshopRegistration from './workshopRegistration'
import workshopOffering from './workshopOffering'
import workshopDate from './workshopDate'
import workshopWaitlist from './workshopWaitlist'
import task from './task'
import workshopFeedback from './workshopFeedback'
import giftCertificate from './giftCertificate'
import groupCode from './groupCode'
import onlineCourse from './onlineCourse'
import courseEnrollment from './courseEnrollment'
import invigilationSettings from './invigilationSettings'
import invigilationBooking from './invigilationBooking'
import paymentCheckout from './paymentCheckout'
import tutoringInquiry from './tutoringInquiry'
import dentalOffice from './dentalOffice'
import giveawayDraw from './giveawayDraw'
import newsletter from './newsletter'
import policy from './policy'
import policyAcknowledgement from './policyAcknowledgement'
import studentFormRequest from './studentFormRequest'
import studentFormFile from './studentFormFile'
import studentPolicy from './studentPolicy'
import studentPolicyAck from './studentPolicyAck'

export const schema: { types: SchemaTypeDefinition[] } = {
  types: [programType, teamMemberType, testimonialType, blogPostType, faqItemType, student, subscriber, announcement, staffMember, hoursLog, timeOffRequest, workshopOffering, workshopRegistration, workshopDate, workshopWaitlist, task, workshopFeedback, giftCertificate, groupCode, onlineCourse, courseEnrollment, invigilationSettings, invigilationBooking, paymentCheckout, tutoringInquiry, dentalOffice, giveawayDraw, newsletter, policy, policyAcknowledgement, studentFormRequest, studentFormFile, studentPolicy, studentPolicyAck],
}