// Professional Development Course Refund Policy (approved text from Alana,
// 2026-12-02). Shown on online course receipts: the enrolment email and the
// /courses/success page. Certificate bundles are left out until their own
// policy is confirmed.
export const PD_REFUND_POLICY_TITLE = 'Refund Policy'

export const PD_REFUND_POLICY_PARAGRAPHS = [
  'All professional development course fees are non-refundable and non-transferable.',
  'By enrolling in a course, learners receive immediate access to course materials, resources, and administrative services. For this reason, Western Dental Academy does not provide refunds for professional development courses once enrolment has been processed.',
  'Requests for exceptions due to extenuating circumstances may be considered at the sole discretion of Western Dental Academy.',
] as const

export function pdRefundPolicyEmailHtml(): string {
  return `
    <div style="border:1px solid #e5e7eb;border-radius:8px;padding:16px 20px;margin:0 0 20px;">
      <p style="margin:0 0 8px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;color:rgba(13,59,110,0.5);">${PD_REFUND_POLICY_TITLE}</p>
      ${PD_REFUND_POLICY_PARAGRAPHS.map((p, i) =>
        `<p style="margin:${i === PD_REFUND_POLICY_PARAGRAPHS.length - 1 ? '0' : '0 0 8px'};color:#6b7280;font-size:13px;line-height:1.6;">${p}</p>`
      ).join('')}
    </div>`
}
