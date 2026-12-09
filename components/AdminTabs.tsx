'use client'

import { useState } from 'react'
import AdminTaskManager, { type Task } from '@/components/AdminTaskManager'
import AdminStaffCalendar from '@/components/AdminStaffCalendar'
import AdminStudentTable from '@/components/AdminStudentTable'
import AdminAnnouncements from '@/components/AdminAnnouncements'
import AdminWorkshopDates, { type WorkshopDateItem } from '@/components/AdminWorkshopDates'
import AdminWorkshopRegistrations, {
  type DateGroup,
  type WorkshopRegistration,
  type WorkshopWaitlistEntry,
} from '@/components/AdminWorkshopRegistrations'
import AdminStaffPanel, { type ClockEntry, type PendingTimeOff } from '@/components/AdminStaffPanel'
import AdminITPanel from '@/components/AdminITPanel'
import AdminMarketing from '@/components/admin/AdminMarketing'
import AdminGiveawayDraw from '@/components/admin/AdminGiveawayDraw'
import AdminWorkshopFeedback, { type FeedbackEntry, type QRFeedbackEntry } from '@/components/admin/AdminWorkshopFeedback'
import AdminGiftCertificates, { type GiftCertificateEntry } from '@/components/admin/AdminGiftCertificates'
import AdminGroupCodes from '@/components/admin/AdminGroupCodes'
import AdminCourseEnrollments, { type CourseEnrollmentEntry, type CourseOfferingEntry } from '@/components/admin/AdminCourseEnrollments'
import AdminOfficeReferrals, { type DentalOfficeEntry, type OfficeReferralEntry } from '@/components/admin/AdminOfficeReferrals'
import OutreachLeaderboard, { type OutreachLeaderboardRow } from '@/components/staff/OutreachLeaderboard'
import AdminPolicies from '@/components/admin/AdminPolicies'
import AdminTutoring, { type TutoringInquiryEntry } from '@/components/admin/AdminTutoring'
import AdminStudentForms, { type PolicyAckReportEntry, type StudentFormEntry } from '@/components/admin/AdminStudentForms'
import type { PolicyReport } from '@/lib/staff/policies'

// ── Types ──────────────────────────────────────────────────────────────────────

interface Stats {
  total: number
  pending: number
  accepted: number
  enrolled: number
  paid: number
}

interface AdminTabsProps {
  stats: Stats
  tasks: Task[]
  currentUserEmail: string
  staffTimeOff: any[]
  workshopDates: any[]
  students: any[]
  announcements: any[]
  programmes: any[]
  referralData: [string, number][]
  canViewFinancials: boolean
  workshopRegs: WorkshopRegistration[]
  workshopWaitlist: WorkshopWaitlistEntry[]
  dateGroups: DateGroup[]
  totalRevenue: number
  thisMonthRevenue: number
  outstandingBalance: number
  totalRefunded: number
  thisMonthRefunded: number
  clockEntries: ClockEntry[]
  pendingTimeOff: PendingTimeOff[]
  workshopFeedback: FeedbackEntry[]
  qrFeedback: QRFeedbackEntry[]
  giftCertificates: GiftCertificateEntry[]
  courseEnrollments: CourseEnrollmentEntry[]
  courseOfferings: CourseOfferingEntry[]
  dentalOffices: DentalOfficeEntry[]
  officeReferrals: OfficeReferralEntry[]
  outreachRows: OutreachLeaderboardRow[]
  tutoringInquiries: TutoringInquiryEntry[]
  studentForms: StudentFormEntry[]
  studentPolicyAcks: PolicyAckReportEntry[]
  currentUserName: string
  // Only passed to policy managers; null hides the Policies tab
  policyReport: { policies: PolicyReport[]; peopleOutstanding: number } | null
  // From /admin?tab=… so links can open straight on a tab
  initialTab?: string
}

// Sections are grouped: pick a group pill, then a sub-tab underneath.
// ?tab= accepts a section id, a group id, or one of the old tab names.
type GroupId = 'home' | 'students' | 'events' | 'sales' | 'marketing' | 'team'
type SectionId =
  | 'overview'
  | 'program-students' | 'online-courses' | 'forms' | 'tutoring' | 'announcements'
  | 'workshop-dates' | 'registrations' | 'feedback'
  | 'revenue' | 'gift-certificates' | 'group-codes'
  | 'content' | 'outreach' | 'giveaway'
  | 'clock' | 'policies' | 'it'

interface Section { id: SectionId; label: string }
interface Group { id: GroupId; label: string; sections: Section[] }

// Old single-row tab names (and short ids used in emails/links) → new section
const LEGACY_TABS: Record<string, SectionId> = {
  'overview': 'overview',
  'students': 'program-students',
  'staff': 'clock',
  'professional development': 'workshop-dates',
  'workshops': 'workshop-dates',
  'courses': 'online-courses',
  'student forms': 'forms',
  'forms': 'forms',
  'tutoring': 'tutoring',
  'gift certificates': 'gift-certificates',
  'revenue': 'revenue',
  'marketing': 'content',
  'policies': 'policies',
  'it': 'it',
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function formatCAD(dollars: number): string {
  return '$' + dollars.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

// ── Component ──────────────────────────────────────────────────────────────────

export default function AdminTabs({
  stats,
  tasks,
  currentUserEmail,
  staffTimeOff,
  workshopDates,
  students,
  announcements,
  programmes,
  referralData,
  canViewFinancials,
  workshopRegs,
  workshopWaitlist,
  dateGroups,
  totalRevenue,
  thisMonthRevenue,
  outstandingBalance,
  totalRefunded,
  thisMonthRefunded,
  clockEntries,
  pendingTimeOff,
  workshopFeedback,
  qrFeedback,
  giftCertificates,
  courseEnrollments,
  courseOfferings,
  dentalOffices,
  officeReferrals,
  outreachRows,
  tutoringInquiries,
  studentForms,
  studentPolicyAcks,
  currentUserName,
  policyReport,
  initialTab,
}: AdminTabsProps) {
  const isIT = currentUserEmail === 'aiden@westerndentalacademy.com'

  const groups: Group[] = ([
    { id: 'home', label: 'Home', sections: [{ id: 'overview', label: 'Overview' }] },
    { id: 'students', label: 'Students', sections: [
      { id: 'program-students', label: 'Program Students' },
      { id: 'online-courses', label: 'Online Courses' },
      { id: 'forms', label: 'Student Forms' },
      { id: 'tutoring', label: 'Tutoring' },
      { id: 'announcements', label: 'Announcements' },
    ] },
    { id: 'events', label: 'Events', sections: [
      { id: 'workshop-dates', label: 'Workshop Dates' },
      { id: 'registrations', label: 'Registrations' },
      { id: 'feedback', label: 'Feedback' },
    ] },
    { id: 'sales', label: 'Sales', sections: [
      ...(canViewFinancials ? [{ id: 'revenue', label: 'Revenue' } as Section] : []),
      { id: 'gift-certificates', label: 'Gift Certificates' },
      { id: 'group-codes', label: 'Office Group Codes' },
    ] },
    { id: 'marketing', label: 'Marketing', sections: [
      { id: 'content', label: 'Content Calendar' },
      { id: 'outreach', label: 'Office Outreach' },
      { id: 'giveaway', label: 'Giveaway Draw' },
    ] },
    { id: 'team', label: 'Team', sections: [
      { id: 'clock', label: 'My Clock & Time Off' },
      ...(policyReport ? [{ id: 'policies', label: 'Staff Policies' } as Section] : []),
      ...(isIT ? [{ id: 'it', label: 'IT' } as Section] : []),
    ] },
  ] as Group[]).filter(g => g.sections.length > 0)

  const allSections = groups.flatMap(g => g.sections)
  const groupOf = (id: SectionId) => groups.find(g => g.sections.some(s => s.id === id)) ?? groups[0]

  function resolveTab(raw?: string): SectionId {
    const key = (raw ?? '').trim().toLowerCase()
    if (!key) return 'overview'
    const direct = allSections.find(s => s.id === key)
    if (direct) return direct.id
    const group = groups.find(g => g.id === key)
    if (group) return group.sections[0].id
    const legacy = LEGACY_TABS[key]
    if (legacy && allSections.some(s => s.id === legacy)) return legacy
    return 'overview'
  }

  const [active, setActive] = useState<SectionId>(() => resolveTab(initialTab))
  const activeGroup = groupOf(active)

  function go(id: SectionId) {
    setActive(id)
    // Keep the URL in step so refresh/bookmarks land on the same section
    const url = new URL(window.location.href)
    if (id === 'overview') url.searchParams.delete('tab')
    else url.searchParams.set('tab', id)
    window.history.replaceState(null, '', url)
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-10 overflow-x-hidden">

      {/* ── Group pills ── */}
      <div
        className="flex flex-wrap gap-1.5 mb-4"
        role="tablist"
        aria-label="Hub groups"
      >
        {groups.map(g => {
          const on = g.id === activeGroup.id
          return (
            <button
              key={g.id}
              role="tab"
              aria-selected={on}
              onClick={() => go(g.sections[0].id)}
              className="shrink-0 rounded-lg px-5 py-2.5 text-sm font-bold transition-all duration-150"
              style={{
                backgroundColor: on ? '#1E3560' : 'rgba(30,53,96,0.06)',
                color: on ? '#ffffff' : 'rgba(30,53,96,0.6)',
              }}
            >
              {g.label}
            </button>
          )
        })}
      </div>

      {/* ── Sub-tabs (hidden when a group has only one section) ── */}
      {activeGroup.sections.length > 1 ? (
        <div
          className="flex gap-6 overflow-x-auto mb-8 border-b"
          role="tablist"
          aria-label={`${activeGroup.label} sections`}
          style={{ borderColor: 'rgba(30,53,96,0.12)', scrollbarWidth: 'none' }}
        >
          {activeGroup.sections.map(s => {
            const on = s.id === active
            return (
              <button
                key={s.id}
                role="tab"
                aria-selected={on}
                onClick={() => go(s.id)}
                className="shrink-0 pt-2 pb-2.5 text-sm transition-colors duration-150"
                style={{
                  color: on ? '#1E3560' : 'rgba(30,53,96,0.6)',
                  fontWeight: on ? 700 : 500,
                  borderBottom: `2.5px solid ${on ? '#4A9FD4' : 'transparent'}`,
                  marginBottom: '-1px',
                }}
              >
                {s.label}
              </button>
            )
          })}
        </div>
      ) : (
        <div className="mb-8" />
      )}

      {/* ── Home: Overview ── */}
      {active === 'overview' && (
        <div>
          {/* Stats cards */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 mb-10">
            {[
              { label: 'Total Applications', value: stats.total,   colour: '#1E3560' },
              { label: 'Pending Review',     value: stats.pending,  colour: '#E67E22' },
              { label: 'Accepted',           value: stats.accepted, colour: '#378ADD' },
              { label: 'Enrolled',           value: stats.enrolled, colour: '#22c55e' },
              { label: 'Payments Received',  value: stats.paid,     colour: '#16a34a' },
            ].map(({ label, value, colour }) => (
              <div key={label} className="rounded-xl p-5 bg-white" style={{ border: '1.5px solid rgba(30,53,96,0.09)' }}>
                <p className="text-3xl font-bold mb-1" style={{ color: colour }}>{value}</p>
                <p className="text-xs" style={{ color: 'rgba(43,48,58,0.55)' }}>{label}</p>
              </div>
            ))}
          </div>

          <AdminTaskManager tasks={tasks} currentUserEmail={currentUserEmail} />
          <AdminStaffCalendar requests={staffTimeOff} workshopDates={workshopDates} />
        </div>
      )}

      {/* ── Students ── */}
      {active === 'program-students' && (
        <div>
          <AdminStudentTable students={students} canViewFinancials={canViewFinancials} />

          {referralData.length > 0 && (
            <div className="rounded-2xl bg-white overflow-hidden mb-8" style={{ border: '1.5px solid rgba(30,53,96,0.09)' }}>
              <div className="px-6 py-4 border-b" style={{ borderColor: 'rgba(30,53,96,0.08)' }}>
                <h2 className="text-sm font-bold" style={{ color: '#1E3560' }}>Referral Sources</h2>
              </div>
              <div className="p-6 flex flex-col gap-3">
                {referralData.map(([source, count]) => {
                  const pct = Math.round((count / students.length) * 100)
                  return (
                    <div key={source}>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm" style={{ color: '#1E3560' }}>{source}</span>
                        <span className="text-sm font-bold" style={{ color: '#378ADD' }}>{count} ({pct}%)</span>
                      </div>
                      <div className="w-full rounded-full h-2" style={{ backgroundColor: 'rgba(30,53,96,0.08)' }}>
                        <div
                          className="h-2 rounded-full"
                          style={{ width: `${pct}%`, backgroundColor: '#378ADD' }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {active === 'online-courses' && (
        <AdminCourseEnrollments entries={courseEnrollments} offerings={courseOfferings} />
      )}

      {active === 'forms' && (
        <AdminStudentForms initialEntries={studentForms} policyAcks={studentPolicyAcks} currentUserName={currentUserName} />
      )}

      {active === 'tutoring' && (
        <AdminTutoring initialEntries={tutoringInquiries} />
      )}

      {active === 'announcements' && (
        <AdminAnnouncements initialAnnouncements={announcements} programmes={programmes} />
      )}

      {/* ── Events ── */}
      {active === 'workshop-dates' && (
        <AdminWorkshopDates
          initialDates={workshopDates as WorkshopDateItem[]}
          registrations={workshopRegs}
          waitlist={workshopWaitlist}
        />
      )}

      {active === 'registrations' && (
        <AdminWorkshopRegistrations groups={dateGroups} canViewFinancials={canViewFinancials} />
      )}

      {active === 'feedback' && (
        <AdminWorkshopFeedback entries={workshopFeedback} qrEntries={qrFeedback} />
      )}

      {/* ── Sales ── */}
      {active === 'revenue' && canViewFinancials && (
        <div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-10">
            {[
              { label: 'Total Revenue Collected', value: formatCAD(totalRevenue),       colour: '#1E3560', refunded: totalRefunded },
              { label: "This Month's Revenue",    value: formatCAD(thisMonthRevenue),   colour: '#378ADD', refunded: thisMonthRefunded },
              { label: 'Outstanding Balance',     value: formatCAD(outstandingBalance), colour: '#E67E22', refunded: 0 },
              { label: 'Paid Students',           value: String(stats.paid),            colour: '#22c55e', refunded: 0 },
            ].map(({ label, value, colour, refunded }) => (
              <div key={label} className="rounded-xl p-5 bg-white" style={{ border: '1.5px solid rgba(30,53,96,0.09)' }}>
                <p className="text-3xl font-bold mb-1" style={{ color: colour }}>{value}</p>
                <p className="text-xs" style={{ color: 'rgba(43,48,58,0.55)' }}>{label}</p>
                {refunded > 0 && (
                  <p className="text-[11px] mt-1.5" style={{ color: 'rgba(220,38,38,0.7)' }}>
                    Includes {formatCAD(refunded)} in refunds
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {active === 'gift-certificates' && (
        <AdminGiftCertificates initialEntries={giftCertificates} />
      )}

      {active === 'group-codes' && <AdminGroupCodes />}

      {/* ── Marketing ── */}
      {active === 'content' && <AdminMarketing />}

      {active === 'outreach' && (
        <div className="flex flex-col gap-6">
          <OutreachLeaderboard rows={outreachRows} />
          {isIT && <AdminOfficeReferrals offices={dentalOffices} initialReferrals={officeReferrals} />}
        </div>
      )}

      {active === 'giveaway' && <AdminGiveawayDraw />}

      {/* ── Team ── */}
      {active === 'clock' && (
        <AdminStaffPanel clockEntries={clockEntries} pendingTimeOff={pendingTimeOff} currentUserEmail={currentUserEmail} />
      )}

      {active === 'policies' && policyReport && (
        <AdminPolicies
          policies={policyReport.policies}
          peopleOutstanding={policyReport.peopleOutstanding}
          currentUserEmail={currentUserEmail}
        />
      )}

      {active === 'it' && isIT && <AdminITPanel />}

    </div>
  )
}
