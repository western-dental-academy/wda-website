"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { motion } from "framer-motion";
import AnimateIn from "@/components/AnimateIn";
import InlineNewsletterForm from "@/components/InlineNewsletterForm";
import { SHOW_NDAEB_CONTENT } from "@/lib/featureFlags";
import { PLAN_INSTALMENTS, fmtCents, splitInstalments } from "@/lib/courses/paymentPlanShared";

// ─── Types ─────────────────────────────────────────────────────────────────────

interface WorkshopDate {
  _id: string;
  date: string;
  active: boolean;
}

interface WorkshopOffering {
  _id: string;
  title: string;
  category: string;
  description?: string;
  price?: number;
  hasVirtualOption?: boolean;
  virtualPrice?: number;
  capacity?: number;
  hours?: number;
  cadaCppCodes?: string[];
  dates: WorkshopDate[];
}

interface OnlineCourse {
  _id: string;
  title: string;
  description?: string;
  price: number;
  priceNote?: string;
  details?: string[];
  hasPractical?: boolean;
  paymentPlanAvailable?: boolean;
  accessDurationDays?: number;
  hours?: number;
  imageUrl?: string;
  imageAlt?: string;
  prerequisites?: string[];
  outlineUrl?: string;
}

// ─── Per-offering static content not stored in Sanity ─────────────────────────

interface Speaker {
  name: string;
  affiliation: string;
  topic: string;
  description: string;
  sessionDescription?: string;
  website?: string;
  /** Square headshot (cdn.sanity.io) */
  photoUrl?: string;
}

interface OfferingStaticContent {
  displayTitle?: string;
  durationOverride?: string;
  /** Replaces the price line, e.g. for per-session + bundle pricing */
  priceOverride?: string;
  highlights: string[];
  tags: string[];
  foodNote?: string;
  agendaNote?: string;
  whatToBring?: string;
  idealFor?: string;
  cadaNote?: string;
  speakers?: Speaker[];
}

const OFFERING_STATIC: Record<string, OfferingStaticContent> = {
  "Beyond the Clinic: Financial Foundations for Dental Professionals": {
    durationOverride: "3 evening webinars",
    priceOverride: "$25 per session · All 3 for $60",
    highlights: [
      "Thursday, January 14: Financial Investing — Jack Chen & Chantalle Bernier, ATB Wealth",
      "Thursday, January 28: Benefits, Life and Disability Insurance — Josie McKenzie, Primerica",
      "Thursday, February 4: Estate Planning for Dental Professionals — Lisa Zeldenrust, Wills & Estates",
    ],
    tags: ["Online via Microsoft Teams", "Thursdays, 7:00 PM", "Save $15 on All 3"],
    agendaNote: "All sessions start at 7:00 PM Alberta time (UTC-6).\nRegister for one session or all three. Microsoft Teams emails you a personal join link for each session you register for.\nDates and times subject to change.",
    idealFor: "Dental Professionals at any stage who want a clearer picture of saving, insurance and planning ahead.",
    speakers: [
      {
        name: "Jack Chen",
        affiliation: "CFA, CFP · Senior Financial Advisor, ATB Wealth",
        topic: "January 14 · Financial Investing",
        description: "Jack is a Senior Financial Advisor with ATB Wealth, serving clients in Edmonton and Spruce Grove. He holds a Bachelor of Commerce in Finance from the University of Alberta along with the CFA and CFP designations, and has a particular interest in behavioural finance. Jack focuses on earning his clients' trust and building plans that give them peace of mind.",
        sessionDescription: "When and how to start saving for retirement, TFSA vs RRSP, maximizing your contributions, types of investments (mutual funds, ETFs and bonds), and emergency funds vs savings.",
        website: "https://www.atb.com/wealth/services/find-an-advisor/jack-chen/",
        photoUrl: "https://cdn.sanity.io/images/p8yox22i/production/d276ed15dbaeeab499140de821b8454a68fdf90d-1155x1155.jpg",
      },
      {
        name: "Chantalle Bernier",
        affiliation: "CFP · Financial Advisor, ATB Wealth",
        topic: "January 14 · Financial Investing",
        description: "Chantalle is a Financial Advisor with ATB in Spruce Grove and has more than eight years in the financial industry. She holds a Bachelor of Commerce in Accounting and Finance from MacEwan University and the CFP designation. Having taught herself financial literacy early on, she loves helping clients build that same confidence with their money.",
        website: "https://www.atb.com/wealth/services/find-an-advisor/chantalle-bernier/",
        photoUrl: "https://cdn.sanity.io/images/p8yox22i/production/a1460996ae0abaf04cbdb520f6739d0a90049916-1155x1155.jpg",
      },
      {
        name: "Josie McKenzie",
        affiliation: "Primerica",
        topic: "January 28 · Benefits, Life and Disability Insurance",
        description: "Josie joins us from Primerica to walk through the insurance side of a Dental Professional's finances.",
        sessionDescription: "Understanding your workplace benefits, and how life and disability insurance protect you and your family.",
      },
      {
        name: "Lisa Zeldenrust",
        affiliation: "Wills & Estates",
        topic: "February 4 · Estate Planning for Dental Professionals",
        description: "Lisa joins us to explain the documents every adult should have in place.",
        sessionDescription: "Wills, Powers of Attorney and Personal Directives: what they are, why they matter, and how to get started.",
      },
    ],
  },
  "Renewal Wellness": {
    displayTitle: "Renewal Wellness Guest Speaker Event",
    durationOverride: "All Day Event",
    highlights: [
      "TMD, Stress & Auricular Acupuncture — Steve Wong, R. Ac.",
      "Obstructive Sleep Apnea — Samantha Coleman & Emily Griffiths",
      "Beyond the Diagnosis: Purposeful Dementia Engagement — Naomi Klassen",
      "Addictions and Oral Health — Superintendent Lance Parker, Edmonton Police Service",
      "Limiting your Liability in Emergency Situations — Tony Korobanik",
    ],
    tags: ["Full Day", "In-Person & Virtual", "CCP Support", "Certificate of Attendance"],
    foodNote: "In-person session includes Lunch, Snacks and Refreshments",
    agendaNote: "Day's agenda will be sent with your email confirmation. Certificate of attendance will include breakdown of hours for each speaker.\nLocation: 258-150 Chippewa Road, Sherwood Park (plenty of free parking)\nLocated on the second floor",
    cadaNote: "Meets various competencies for the CCP",
    speakers: [
      {
        name: "Steve Wong",
        affiliation: "R. Ac.",
        topic: "TMD, Stress & Auricular Acupuncture",
        description: "Steven Wong (R.Ac.) is a Registered Acupuncturist and biomedical engineering professional with 15 years of experience working in biomedical environments. Trained in Traditional Chinese Medicine and acupuncture, Steve brings together his biomedical background and acupuncture practice with a focus on pain, mobility, stress regulation, and integrative care.",
        sessionDescription: "Explore how auricular acupuncture may support patients experiencing stress, nervous-system dysregulation, and temporomandibular (TMD) concerns. This presentation introduces key auricular points and the connections between stress, autonomic regulation, pain, sleep, and jaw function.",
      },
      {
        name: "Samantha Coleman & Emily Griffiths",
        affiliation: "Sleep Well Diagnostics Ltd",
        topic: "Obstructive Sleep Apnea",
        description: "Both Registered Respiratory Therapists with backgrounds in critical care at the University of Alberta Hospital, Samantha and Emily are passionate about preventative sleep care, patient education, and early detection. They opened Sleep Well Diagnostics in April 2026 to bring high-quality, accessible sleep care to Fort Saskatchewan and surrounding communities.",
      },
      {
        name: "Naomi Klassen",
        affiliation: "CTRS",
        topic: "Beyond the Diagnosis: Purposeful Dementia Engagement",
        description: "Naomi holds a Bachelor's Degree in Therapeutic Recreation from the University of Lethbridge and is a Certified Therapeutic Recreation Specialist (CTRS). She earned her Dementia Engagement Specialist certification in 2025 and brings nearly 15 years of experience supporting older adults across long-term care, supportive living, and adult day programmes. Naomi's work centres on creating meaningful experiences that support cognitive engagement, emotional wellbeing, and social connection.",
        website: "https://www.silverrootsrecreation.com",
      },
      {
        name: "Superintendent Lance Parker",
        affiliation: "Edmonton Police Service",
        topic: "Addictions and Oral Health",
        description: "With over 23 years of service to the Edmonton Police Service, Superintendent Lance Parker brings a wealth of experience in frontline patrol, specialized project teams, and units focused on drug enforcement. Recognized as a subject matter expert in drug enforcement and acknowledged as a drug expert in the Provincial Courts of Alberta, he brings a unique perspective on addiction and its impacts on society and oral health.",
      },
      {
        name: "Tony Korobanik",
        affiliation: "Prepared Now",
        topic: "Limiting Your Liability in Emergency Situations",
        description: "Are you prepared to react in an emergency situation? Do you know your roles and responsibilities? This talk will get you thinking and motivated to learn more about reducing risk in your practice.",
      },
    ],
  },
};

// ─── Helpers ───────────────────────────────────────────────────────────────────

function getNextUpcomingDate(dates: WorkshopDate[]): WorkshopDate | null {
  const now = new Date();
  const upcoming = dates
    .filter((d) => d.active && new Date(d.date) > now)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  return upcoming[0] ?? null;
}

// ─── Shared card sub-components ────────────────────────────────────────────────

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden
      className="w-3.5 h-3.5 shrink-0 mt-0.5"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
    </svg>
  );
}

function StatusBadge({ hasUpcoming }: { hasUpcoming: boolean }) {
  return hasUpcoming ? (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.15em]"
      style={{ backgroundColor: "rgba(22,163,74,0.12)", color: "#16A34A" }}
    >
      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: "#16A34A" }} />
      Registration Open
    </span>
  ) : (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.15em]"
      style={{ backgroundColor: "rgba(230,126,34,0.12)", color: "#E67E22" }}
    >
      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: "#E67E22" }} />
      Coming Soon
    </span>
  );
}

// ─── Dynamic offering card ─────────────────────────────────────────────────────

function WorkshopOfferingCard({
  offering,
  index,
}: {
  offering: WorkshopOffering;
  index: number;
}) {
  const nextDate = getNextUpcomingDate(offering.dates);
  const hasUpcoming = nextDate !== null;
  const staticContent = OFFERING_STATIC[offering.title];
  const [openSpeakers, setOpenSpeakers] = useState<Record<number, boolean>>({});
  const [expanded, setExpanded] = useState(false);

  function toggleSpeaker(i: number) {
    setOpenSpeakers((prev) => ({ ...prev, [i]: !prev[i] }));
  }

  let priceDisplay: string | null = null;
  if (staticContent?.priceOverride) {
    priceDisplay = staticContent.priceOverride;
  } else if (offering.hasVirtualOption && offering.virtualPrice != null && offering.price != null) {
    priceDisplay = `$${offering.price} in-person · $${offering.virtualPrice} virtual`;
  } else if (offering.price === 0 || (offering.price == null && offering.virtualPrice === 0)) {
    priceDisplay = "Free";
  } else if (offering.price != null) {
    priceDisplay = `$${offering.price} CAD`;
  }

  const durationDisplay = staticContent?.durationOverride ?? (offering.hours != null ? `${offering.hours} CCP Hours` : null);

  const cadaNote =
    staticContent?.cadaNote ??
    (offering.cadaCppCodes && offering.cadaCppCodes.length > 0
      ? `Meets various competencies for the CCP`
      : null);

  return (
    <AnimateIn delay={index * 80} className="flex flex-col">
      <div
        className="group flex flex-col flex-1 rounded-2xl overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:shadow-xl"
        style={{ backgroundColor: "#F4F7F9" }}
      >
        <div className="h-1 w-full" style={{ backgroundColor: "#4A9FD4" }} />

        <div className="flex flex-col flex-1 p-6 sm:p-8">
          <div className="flex items-center justify-between mb-5">
            <StatusBadge hasUpcoming={hasUpcoming} />
          </div>

          <h2
            className="text-xl font-bold mb-3 leading-snug"
            style={{ color: "#1E3560", fontFamily: "var(--font-montserrat), sans-serif" }}
          >
            {staticContent?.displayTitle ?? offering.title}
          </h2>

          {nextDate && (
            <div className="flex items-center gap-1.5 mb-3 -mt-1">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden className="w-3.5 h-3.5 shrink-0" style={{ color: "#378ADD" }}>
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
              <span className="text-sm font-semibold" style={{ color: "#1E3560" }}>
                {new Date(nextDate.date).toLocaleDateString("en-CA", {
                  timeZone: "America/Regina",
                  weekday: "long",
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}
              </span>
            </div>
          )}

          {(priceDisplay || durationDisplay) && (
            <div className="flex items-center gap-3 mb-4 -mt-1">
              {priceDisplay && (
                <span className="text-sm font-bold" style={{ color: "#E67E22" }}>
                  {priceDisplay}
                </span>
              )}
              {priceDisplay && durationDisplay && (
                <span className="text-xs" style={{ color: "rgba(30,53,96,0.25)" }}>·</span>
              )}
              {durationDisplay && (
                <span className="text-xs" style={{ color: "rgba(43,48,58,0.5)" }}>
                  {durationDisplay}
                </span>
              )}
            </div>
          )}

          {/* Collapsible body */}
          <div className="relative">
            <div
              className={expanded ? "" : "overflow-hidden"}
              style={{ maxHeight: expanded ? undefined : 320 }}
            >
              {offering.description && (
                <p className="text-sm leading-relaxed mb-3" style={{ color: "#2B303A" }}>
                  {offering.description}
                </p>
              )}
              {staticContent?.foodNote && (
                <p className="text-xs leading-relaxed mb-6" style={{ color: "#E67E22", fontStyle: "italic" }}>
                  {staticContent.foodNote}
                </p>
              )}

              {staticContent?.highlights && staticContent.highlights.length > 0 && (
                <ul className="flex flex-col gap-2.5 mb-6">
                  {staticContent.highlights.map((h) => (
                    <li key={h} className="flex items-start gap-2.5">
                      <span style={{ color: "#4A9FD4" }}>
                        <CheckIcon />
                      </span>
                      <span className="text-sm leading-relaxed" style={{ color: "#2B303A" }}>
                        {h}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {staticContent?.speakers && staticContent.speakers.length > 0 && (
                <div className="mb-6">
                  <p
                    className="text-xs font-bold uppercase tracking-[0.15em] mb-3"
                    style={{ color: "rgba(30,53,96,0.45)" }}
                  >
                    Speakers
                  </p>
                  <div
                    className="rounded-xl overflow-hidden"
                    style={{ border: "1.5px solid rgba(30,53,96,0.1)" }}
                  >
                    {staticContent.speakers.map((speaker, i) => {
                      const isOpen = !!openSpeakers[i];
                      const isLast = i === staticContent.speakers!.length - 1;
                      return (
                        <div
                          key={i}
                          style={
                            !isLast
                              ? { borderBottom: "1px solid rgba(30,53,96,0.08)" }
                              : undefined
                          }
                        >
                          <button
                            type="button"
                            onClick={() => toggleSpeaker(i)}
                            className="w-full flex items-start justify-between gap-3 px-4 py-3 text-left transition-colors duration-150"
                            style={{ backgroundColor: isOpen ? "rgba(30,53,96,0.03)" : "transparent" }}
                            aria-expanded={isOpen}
                          >
                            <div className="min-w-0 flex items-start gap-3">
                              {speaker.photoUrl && (
                                <Image
                                  src={`${speaker.photoUrl}?w=96&h=96&fit=crop`}
                                  alt={speaker.name}
                                  width={40}
                                  height={40}
                                  className="w-10 h-10 rounded-full object-cover shrink-0"
                                />
                              )}
                              <div className="min-w-0">
                              <div className="flex flex-wrap items-baseline gap-1.5">
                                <span className="text-sm font-bold" style={{ color: "#1E3560" }}>
                                  {speaker.name}
                                </span>
                                {speaker.affiliation && (
                                  <>
                                    <span className="text-xs" style={{ color: "rgba(30,53,96,0.3)" }}>·</span>
                                    <span className="text-xs italic" style={{ color: "rgba(43,48,58,0.5)" }}>
                                      {speaker.affiliation}
                                    </span>
                                  </>
                                )}
                              </div>
                              <p className="text-xs mt-0.5" style={{ color: "#378ADD" }}>
                                {speaker.topic}
                              </p>
                              </div>
                            </div>
                            <svg
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth={2.5}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden
                              className="w-3.5 h-3.5 shrink-0 mt-1 transition-transform duration-200"
                              style={{
                                color: "rgba(30,53,96,0.35)",
                                transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
                              }}
                            >
                              <polyline points="6 9 12 15 18 9" />
                            </svg>
                          </button>
                          {isOpen && (
                            <div className="px-4 pb-3">
                              <p className="text-xs leading-relaxed" style={{ color: "rgba(43,48,58,0.65)" }}>
                                {speaker.description}
                              </p>
                              {speaker.sessionDescription && (
                                <p className="text-xs leading-relaxed mt-2" style={{ color: "rgba(43,48,58,0.65)" }}>
                                  <span className="font-semibold" style={{ color: "#1E3560" }}>About the session: </span>
                                  {speaker.sessionDescription}
                                </p>
                              )}
                              {speaker.website && (
                                <a
                                  href={speaker.website}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-block mt-2 text-xs font-semibold underline"
                                  style={{ color: "#378ADD" }}
                                >
                                  {speaker.website.replace(/^https?:\/\//, '')}
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="mb-5 h-px" style={{ backgroundColor: "rgba(30,53,96,0.1)" }} />

              {staticContent?.tags && staticContent.tags.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-3">
                  {staticContent.tags.map((tag) => (
                    <span
                      key={tag}
                      className="text-[11px] font-semibold px-3 py-1 rounded-full"
                      style={{ backgroundColor: "rgba(30,53,96,0.07)", color: "#1E3560" }}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
              {staticContent?.agendaNote && (
                <div className="mb-5">
                  {staticContent.agendaNote.split('\n').map((line, i) => (
                    <p key={i} className="text-xs leading-relaxed" style={{ color: "rgba(43,48,58,0.5)", fontStyle: "italic", marginBottom: i < staticContent.agendaNote!.split('\n').length - 1 ? '2px' : '0' }}>
                      {line}
                    </p>
                  ))}
                </div>
              )}

              {(staticContent?.whatToBring || staticContent?.idealFor) && (
                <div className="mb-5 flex flex-col gap-2">
                  {staticContent.whatToBring && (
                    <p className="text-xs leading-relaxed" style={{ color: "#2B303A" }}>
                      <span
                        className="font-bold uppercase tracking-wide"
                        style={{ color: "rgba(30,53,96,0.4)", fontSize: "10px" }}
                      >
                        What to bring:{" "}
                      </span>
                      {staticContent.whatToBring}
                    </p>
                  )}
                  {staticContent.idealFor && (
                    <p className="text-xs leading-relaxed" style={{ color: "#2B303A" }}>
                      <span
                        className="font-bold uppercase tracking-wide"
                        style={{ color: "rgba(30,53,96,0.4)", fontSize: "10px" }}
                      >
                        Ideal for:{" "}
                      </span>
                      {staticContent.idealFor}
                    </p>
                  )}
                </div>
              )}

              {cadaNote && (
                <div
                  className="mb-5 rounded-lg px-4 py-3 text-xs leading-relaxed"
                  style={{
                    backgroundColor: "rgba(230,126,34,0.08)",
                    border: "1px solid rgba(230,126,34,0.18)",
                    color: "#2B303A",
                  }}
                >
                  {cadaNote}
                </div>
              )}
            </div>
            {!expanded && (
              <div
                className="absolute bottom-0 left-0 right-0 h-20 pointer-events-none"
                style={{ background: "linear-gradient(to bottom, transparent, #F4F7F9)" }}
              />
            )}
          </div>
          <button
            type="button"
            onClick={() => setExpanded((p) => !p)}
            className="self-start text-xs font-bold mt-1 mb-4 transition-colors duration-150"
            style={{ color: "#1E3560" }}
          >
            {expanded ? "Show Less ↑" : "Read More ↓"}
          </button>
          <div className="flex-1" />

          {hasUpcoming ? (
            <>
              {nextDate && (
                <div className="flex items-center gap-1.5 mb-3">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden className="w-3.5 h-3.5 shrink-0" style={{ color: "#378ADD" }}>
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                    <line x1="16" y1="2" x2="16" y2="6" />
                    <line x1="8" y1="2" x2="8" y2="6" />
                    <line x1="3" y1="10" x2="21" y2="10" />
                  </svg>
                  <span className="text-sm font-semibold" style={{ color: "#1E3560" }}>
                    {new Date(nextDate.date).toLocaleDateString("en-CA", {
                      timeZone: "America/Regina",
                      weekday: "long",
                      year: "numeric",
                      month: "long",
                      day: "numeric",
                    })}
                  </span>
                </div>
              )}
              {offering.hasVirtualOption ? (
                <div className="flex gap-2">
                  <Link
                    href={`/register?offering=${encodeURIComponent(offering.title)}&dateId=${nextDate!._id}&delivery=in-person`}
                    className="flex-1 text-center inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-bold text-white transition-all duration-200 hover:scale-[1.02]"
                    style={{ backgroundColor: "#1E3560" }}
                  >
                    In-Person →
                  </Link>
                  <Link
                    href={`/register?offering=${encodeURIComponent(offering.title)}&dateId=${nextDate!._id}&delivery=virtual`}
                    className="flex-1 text-center inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-bold text-white transition-all duration-200 hover:scale-[1.02]"
                    style={{ backgroundColor: "#378ADD" }}
                  >
                    Virtual →
                  </Link>
                </div>
              ) : (
                <Link
                  href={`/register?offering=${encodeURIComponent(offering.title)}&dateId=${nextDate!._id}`}
                  className="group/link inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-bold text-white self-start transition-all duration-200 hover:scale-[1.02]"
                  style={{ backgroundColor: "#E67E22" }}
                >
                  Register Now
                  <span className="transition-transform duration-200 group-hover/link:translate-x-1">→</span>
                </Link>
              )}
            </>
          ) : (
            <button
              disabled
              className="inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-bold self-start cursor-not-allowed"
              style={{ backgroundColor: "rgba(43,48,58,0.08)", color: "rgba(43,48,58,0.35)" }}
            >
              Coming Soon
            </button>
          )}
        </div>
      </div>
    </AnimateIn>
  );
}

// ─── Ergonomics grouped card ────────────────────────────────────────────────────

function ErgonomicsGroupCard({
  offerings,
  index,
}: {
  offerings: WorkshopOffering[];
  index: number;
}) {
  const allDates = offerings.flatMap((o) => o.dates);
  const hasUpcoming = getNextUpcomingDate(allDates) !== null;
  const [expanded, setExpanded] = useState(false);

  const prefix = "Ergonomics in Healthcare: ";

  return (
    <AnimateIn delay={index * 80} className="flex flex-col">
      <div
        className="group flex flex-col flex-1 rounded-2xl overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:shadow-xl"
        style={{ backgroundColor: "#F4F7F9" }}
      >
        <div className="h-1 w-full" style={{ backgroundColor: "#4A9FD4" }} />

        <div className="flex flex-col flex-1 p-6 sm:p-8">
          <div className="flex items-center justify-between mb-5">
            <StatusBadge hasUpcoming={hasUpcoming} />
          </div>

          <h2
            className="text-xl font-bold mb-3 leading-snug"
            style={{ color: "#1E3560", fontFamily: "var(--font-montserrat), sans-serif" }}
          >
            Ergonomics in Healthcare
          </h2>

          <div className="mb-4">
            <span className="inline-block bg-[#0D3B6E] text-white text-xs font-semibold px-3 py-1 rounded-full">
              In-Person
            </span>
          </div>

          <div className="flex items-center gap-3 mb-4 -mt-1">
            <span className="text-sm font-bold" style={{ color: "#E67E22" }}>
              $40 CAD
            </span>
            <span className="text-xs" style={{ color: "rgba(30,53,96,0.25)" }}>·</span>
            <span className="text-xs" style={{ color: "rgba(43,48,58,0.5)" }}>
              1.5 hrs/session · 7:00–8:30 PM
            </span>
          </div>

          {/* Collapsible body */}
          <div className="relative">
            <div
              className={expanded ? "" : "overflow-hidden"}
              style={{ maxHeight: expanded ? undefined : 320 }}
            >
              <p className="text-sm leading-relaxed mb-4" style={{ color: "#2B303A" }}>
                Developed by a Registered Dental Assistant (RDA) and RYT 200. Healthcare professionals
                spend countless hours caring for others, often in sustained postures that place
                significant demands on the body. This interactive workshop is designed specifically for
                healthcare professionals who want to understand the impact of ergonomics and
                develop practical strategies to prevent pain, injury, and burnout. Includes guided
                breathwork, yoga-inspired movement, stretches, and a closing Yoga Nidra relaxation
                practice. There will be 3 separate sessions available focusing on different areas of the
                body. Each session targets a specific area, so you can attend one or all three.
              </p>

              <ul className="flex flex-col gap-2.5 mb-6">
                {[
                  "Ergonomic risk factors and posture principles for dental practice",
                  "Guided breathwork techniques to reduce tension and support focus",
                  "Yoga-inspired movement sequences adapted for healthcare professionals",
                  "Targeted stretches for specific areas of the body",
                  "Closing Yoga Nidra relaxation practice",
                ].map((h) => (
                  <li key={h} className="flex items-start gap-2.5">
                    <span style={{ color: "#4A9FD4" }}>
                      <CheckIcon />
                    </span>
                    <span className="text-sm leading-relaxed" style={{ color: "#2B303A" }}>
                      {h}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mb-5 h-px" style={{ backgroundColor: "rgba(30,53,96,0.1)" }} />

              <div className="flex flex-wrap gap-2 mb-6">
                {["Interactive", "Wellness", "CCP Support", "Certificate of Attendance"].map((tag) => (
                  <span
                    key={tag}
                    className="text-[11px] font-semibold px-3 py-1 rounded-full"
                    style={{ backgroundColor: "rgba(30,53,96,0.07)", color: "#1E3560" }}
                  >
                    {tag}
                  </span>
                ))}
              </div>

              <div className="mb-5 flex flex-col gap-2">
                <p className="text-xs leading-relaxed" style={{ color: "#2B303A" }}>
                  <span
                    className="font-bold uppercase tracking-wide"
                    style={{ color: "rgba(30,53,96,0.4)", fontSize: "10px" }}
                  >
                    What to bring:{" "}
                  </span>
                  Water bottle, yoga mat, and comfortable clothes
                </p>
                <p className="text-xs leading-relaxed" style={{ color: "#2B303A" }}>
                  <span
                    className="font-bold uppercase tracking-wide"
                    style={{ color: "rgba(30,53,96,0.4)", fontSize: "10px" }}
                  >
                    Ideal for:{" "}
                  </span>
                  All Healthcare Personnel
                </p>
                <p className="text-xs leading-relaxed" style={{ color: "#2B303A" }}>
                  <span
                    className="font-bold uppercase tracking-wide"
                    style={{ color: "rgba(30,53,96,0.4)", fontSize: "10px" }}
                  >
                    Location:{" "}
                  </span>
                  258-150 Chippewa Road, Sherwood Park (plenty of free parking)
                </p>
                <p className="text-xs leading-relaxed" style={{ color: "#2B303A" }}>
                  Located on the second floor
                </p>
              </div>

              <div
                className="mb-5 rounded-lg px-4 py-3 text-xs leading-relaxed"
                style={{
                  backgroundColor: "rgba(230,126,34,0.08)",
                  border: "1px solid rgba(230,126,34,0.18)",
                  color: "#2B303A",
                }}
              >
                Meets various competencies for the CCP
              </div>
            </div>
            {!expanded && (
              <div
                className="absolute bottom-0 left-0 right-0 h-20 pointer-events-none"
                style={{ background: "linear-gradient(to bottom, transparent, #F4F7F9)" }}
              />
            )}
          </div>
          <button
            type="button"
            onClick={() => setExpanded((p) => !p)}
            className="self-start text-xs font-bold mt-1 mb-4 transition-colors duration-150"
            style={{ color: "#1E3560" }}
          >
            {expanded ? "Show Less ↑" : "Read More ↓"}
          </button>
          <div className="flex-1" />

          <div className="flex flex-col" style={{ borderTop: "1px solid rgba(30,53,96,0.08)" }}>
            {offerings.map((o) => {
              const sessionName = o.title.startsWith(prefix)
                ? o.title.slice(prefix.length)
                : o.title;
              const sessionDate = getNextUpcomingDate(o.dates);
              const href = sessionDate
                ? `/register?offering=${encodeURIComponent(o.title)}&dateId=${sessionDate._id}`
                : `/register?offering=${encodeURIComponent(o.title)}`;
              return (
                <div
                  key={o._id}
                  className="flex items-center gap-3 py-3"
                  style={{ borderBottom: "1px solid rgba(30,53,96,0.08)" }}
                >
                  <span className="text-sm font-bold flex-1 min-w-0" style={{ color: "#1E3560" }}>
                    {sessionName}
                  </span>
                  <span className="text-xs shrink-0" style={{ color: "rgba(43,48,58,0.45)" }}>
                    {sessionDate
                      ? new Date(sessionDate.date).toLocaleDateString("en-CA", {
                          timeZone: "America/Regina",
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })
                      : "No dates scheduled"}
                  </span>
                  {sessionDate ? (
                    <Link
                      href={href}
                      className="shrink-0 inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold text-white transition-all duration-200 hover:scale-[1.02]"
                      style={{ backgroundColor: "#E67E22" }}
                    >
                      Register <span>→</span>
                    </Link>
                  ) : (
                    <button
                      disabled
                      className="shrink-0 inline-flex items-center rounded-lg px-3 py-1.5 text-xs font-bold cursor-not-allowed"
                      style={{ backgroundColor: "rgba(43,48,58,0.08)", color: "rgba(43,48,58,0.35)" }}
                    >
                      Coming Soon
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </AnimateIn>
  );
}

// ─── Online course card ────────────────────────────────────────────────────────

function OnlineCourseCard({ course, index }: { course: OnlineCourse; index: number }) {
  return (
    <AnimateIn delay={index * 80} className="flex flex-col">
      <div
        className="group flex flex-col flex-1 rounded-2xl overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:shadow-xl"
        style={{ backgroundColor: "#F4F7F9" }}
      >
        {course.imageUrl ? (
          <div className="relative w-full aspect-[16/9] overflow-hidden" style={{ backgroundColor: "#1E3560" }}>
            <Image
              src={`${course.imageUrl}?w=1200&auto=format`}
              alt={course.imageAlt || `${course.title} course image featuring Wes the WDA mascot`}
              fill
              sizes="(min-width: 1024px) 560px, 100vw"
              className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          </div>
        ) : (
          <div className="h-1 w-full" style={{ backgroundColor: "#378ADD" }} />
        )}
        <div className="flex flex-col flex-1 p-6 sm:p-8">
          <div className="flex items-center justify-between mb-5">
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.15em]"
              style={{ backgroundColor: "rgba(55,138,221,0.12)", color: "#378ADD" }}
            >
              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: "#378ADD" }} />
              Online · Self-Paced
            </span>
          </div>

          <h2
            className="text-xl font-bold mb-3 leading-snug"
            style={{ color: "#1E3560", fontFamily: "var(--font-montserrat), sans-serif" }}
          >
            {course.title}
          </h2>

          <div className="flex items-center gap-3 mb-4">
            <span className="text-sm font-bold" style={{ color: "#E67E22" }}>
              ${course.price.toLocaleString("en-CA")} CAD{course.priceNote ? ` ${course.priceNote}` : ""}
            </span>
            {course.hasPractical && (
              <>
                <span className="text-xs" style={{ color: "rgba(30,53,96,0.25)" }}>·</span>
                <span className="text-xs" style={{ color: "rgba(43,48,58,0.5)" }}>
                  Online Theory
                </span>
                <span className="text-xs" style={{ color: "rgba(30,53,96,0.25)" }}>·</span>
                <span className="text-xs" style={{ color: "rgba(43,48,58,0.5)" }}>
                  Hands-on Practical
                </span>
              </>
            )}
            {!course.hasPractical && course.hours != null && (
              <>
                <span className="text-xs" style={{ color: "rgba(30,53,96,0.25)" }}>·</span>
                <span className="text-xs" style={{ color: "rgba(43,48,58,0.5)" }}>
                  {course.hours} {course.hours === 1 ? "hr" : "hrs"}
                </span>
              </>
            )}
            {!course.hasPractical && course.accessDurationDays != null && (
              <>
                <span className="text-xs" style={{ color: "rgba(30,53,96,0.25)" }}>·</span>
                <span className="text-xs" style={{ color: "rgba(43,48,58,0.5)" }}>
                  {course.accessDurationDays} days access
                </span>
              </>
            )}
          </div>

          {course.paymentPlanAvailable && course.price > 0 && (
            <p className="text-xs font-semibold -mt-2 mb-4" style={{ color: "#1E3560" }}>
              Or pay in {PLAN_INSTALMENTS}: {PLAN_INSTALMENTS} monthly payments of about {fmtCents(splitInstalments(Math.round(course.price * 100))[0])}
            </p>
          )}

          {course.description && (
            <p className="text-sm leading-relaxed mb-4 flex-1" style={{ color: "#2B303A" }}>
              {course.description}
            </p>
          )}

          {course.details && course.details.length > 0 && (
            <ul className="list-disc pl-5 space-y-1 text-sm leading-relaxed mb-4" style={{ color: "#2B303A" }}>
              {course.details.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          )}

          {course.prerequisites && course.prerequisites.length > 0 && (
            <div className="mb-4">
              <p className="text-xs font-bold uppercase tracking-[0.12em] mb-2" style={{ color: "#1E3560" }}>
                Prerequisites
              </p>
              <ul className="list-disc pl-5 space-y-1 text-sm leading-relaxed" style={{ color: "#2B303A" }}>
                {course.prerequisites.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          )}

          {course.outlineUrl && (
            <p className="text-sm leading-relaxed mb-4" style={{ color: "#2B303A" }}>
              Please see the{" "}
              <a
                href={course.outlineUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold underline underline-offset-2"
                style={{ color: "#378ADD" }}
              >
                course outline (PDF)
              </a>{" "}
              for more information.
            </p>
          )}

          <div className="flex gap-2 flex-wrap mt-2 mb-4">
            {[
              "Certificate of Completion",
              "Online — Moodle",
              "Self-Paced",
            ].map((tag) => (
              <span
                key={tag}
                className="rounded-full px-3 py-1 text-[10px] font-semibold"
                style={{ backgroundColor: "rgba(30,53,96,0.07)", color: "rgba(30,53,96,0.65)" }}
              >
                {tag}
              </span>
            ))}
          </div>

          <div className="flex-1" />

          <Link
            href={`/register?category=course&offering=${encodeURIComponent(course.title)}`}
            className="group/link inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-bold text-white self-start transition-all duration-200 hover:scale-[1.02]"
            style={{ backgroundColor: "#E67E22" }}
          >
            Register
            <span className="transition-transform duration-200 group-hover/link:translate-x-1">→</span>
          </Link>
        </div>
      </div>
    </AnimateIn>
  );
}

// ─── Tabs ──────────────────────────────────────────────────────────────────────

type Tab = "events" | "courses" | "practical-exam-prep" | "gift-certificates";

const TABS: { id: Tab; label: string }[] = [
  { id: "courses",            label: "Courses" },
  { id: "events",             label: "Events" },
  ...(SHOW_NDAEB_CONTENT ? [{ id: "practical-exam-prep" as Tab, label: "Practical Exam Prep" }] : []),
  { id: "gift-certificates",  label: "Gift Certificates" },
];

export default function PDTabs({ offerings, onlineCourses = [] }: { offerings: WorkshopOffering[]; onlineCourses?: OnlineCourse[] }) {
  const [activeTab, setActiveTab] = useState<Tab>("courses");

  // Open a tab from the URL hash, e.g. /professional-development#courses
  useEffect(() => {
    const syncFromHash = () => {
      const hash = window.location.hash.slice(1);
      if (TABS.some((t) => t.id === hash)) setActiveTab(hash as Tab);
    };
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, []);

  // Only show events that still have a future, active date. Stored dates carry
  // their own offset (-06:00), so comparing instants against "now" is exact.
  const ergonomicsOfferings = offerings.filter(
    (o) =>
      o.title.startsWith("Ergonomics in Healthcare") &&
      getNextUpcomingDate(o.dates) !== null
  );
  const eventOfferings = offerings
    .filter(
      (o) =>
        (o.category === "workshop" || o.category === "guest-speaker") &&
        !o.title.startsWith("Ergonomics in Healthcare") &&
        getNextUpcomingDate(o.dates) !== null
    )
    .sort((a, b) => {
      const aDate = getNextUpcomingDate(a.dates);
      const bDate = getNextUpcomingDate(b.dates);
      if (aDate && bDate) return new Date(aDate.date).getTime() - new Date(bDate.date).getTime();
      if (aDate) return -1;
      if (bDate) return 1;
      return 0;
    });
  const courseOfferings = offerings.filter(
    (o) => o.category === "course"
  );

  return (
    <section className="py-20" style={{ backgroundColor: "#ffffff" }}>
      <div className="max-w-6xl mx-auto px-6">
        {/* Tab bar */}
        <div
          className="flex flex-wrap items-center gap-1.5 mb-14 rounded-2xl p-2 w-full sm:w-fit"
          style={{
            backgroundColor: "#0D3B6E",
            boxShadow: "0 12px 32px -12px rgba(13,59,110,0.55)",
          }}
          role="tablist"
          aria-label="Professional development categories"
        >
          {TABS.map(({ id, label }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(id)}
                className={`group relative rounded-xl px-5 py-3 text-sm font-bold tracking-wide min-h-[44px] transition-all duration-300 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4A9FD4] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0D3B6E] ${
                  isActive
                    ? "text-[#0D3B6E]"
                    : "text-white/80 hover:text-white hover:bg-white/10 hover:-translate-y-0.5"
                }`}
                style={{ fontFamily: "var(--font-montserrat), sans-serif" }}
              >
                {isActive && (
                  <motion.span
                    layoutId="pd-tab-pill"
                    className="absolute inset-0 rounded-xl bg-white"
                    style={{ boxShadow: "0 6px 18px -6px rgba(74,159,212,0.7)" }}
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  />
                )}
                <span className="relative z-10">{label}</span>
                <span
                  aria-hidden="true"
                  className={`absolute left-1/2 bottom-1.5 z-10 h-[3px] -translate-x-1/2 rounded-full bg-[#4A9FD4] transition-all duration-300 ease-out ${
                    isActive ? "w-8" : "w-0 group-hover:w-6"
                  }`}
                />
              </button>
            );
          })}
        </div>

        {/* Events */}
        <div className={activeTab === "events" ? undefined : "hidden"}>
          <div className="mb-12">
            <p className="text-xs font-bold tracking-[0.2em] uppercase mb-3" style={{ color: "#4A9FD4" }}>
              Upcoming Events
            </p>
            <h2
              className="text-3xl font-bold leading-tight"
              style={{ color: "#1E3560", fontFamily: "var(--font-montserrat), sans-serif" }}
            >
              Professional Development Events
            </h2>
          </div>
          {ergonomicsOfferings.length > 0 || eventOfferings.length > 0 ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {ergonomicsOfferings.length > 0 && (
                <ErgonomicsGroupCard offerings={ergonomicsOfferings} index={0} />
              )}
              {eventOfferings.map((o, i) => (
                <WorkshopOfferingCard
                  key={o._id}
                  offering={o}
                  index={ergonomicsOfferings.length > 0 ? i + 1 : i}
                />
              ))}
            </div>
          ) : (
            <AnimateIn>
              <div
                className="rounded-2xl overflow-hidden max-w-2xl"
                style={{ backgroundColor: "#F4F7F9" }}
              >
                <div className="h-1 w-full" style={{ backgroundColor: "#4A9FD4" }} />
                <div className="p-8 sm:p-10">
                  <h3
                    className="text-xl font-bold mb-3 leading-snug"
                    style={{ color: "#1E3560", fontFamily: "var(--font-montserrat), sans-serif" }}
                  >
                    Check back soon for future events.
                  </h3>
                  <p className="text-sm leading-relaxed mb-6" style={{ color: "#2B303A" }}>
                    We&apos;re planning our next workshops and guest speaker events now. Sign up
                    below and we&apos;ll let you know as soon as new dates are announced.
                  </p>
                  <InlineNewsletterForm successMessage="You're subscribed! We'll let you know when new events are announced." />
                </div>
              </div>
            </AnimateIn>
          )}
        </div>

        {/* Courses */}
        <div className={activeTab === "courses" ? undefined : "hidden"}>
          {onlineCourses.length > 0 || courseOfferings.length > 0 ? (
            <>
              <div className="mb-12">
                <p className="text-xs font-bold tracking-[0.2em] uppercase mb-3" style={{ color: "#4A9FD4" }}>
                  Available Courses
                </p>
                <h2
                  className="text-3xl font-bold leading-tight"
                  style={{ color: "#1E3560", fontFamily: "var(--font-montserrat), sans-serif" }}
                >
                  Online Courses
                </h2>
                <p className="mt-3 text-base leading-relaxed max-w-xl" style={{ color: "rgba(43,48,58,0.65)" }}>
                  Self-paced online courses hosted on WDA Moodle. Enrol, study at your own pace, and receive a Certificate of Completion when you finish.
                </p>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {onlineCourses.map((c, i) => (
                  <OnlineCourseCard key={c._id} course={c} index={i} />
                ))}
                {courseOfferings.map((o, i) => (
                  <WorkshopOfferingCard key={o._id} offering={o} index={onlineCourses.length + i} />
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="mb-12">
                <p className="text-xs font-bold tracking-[0.2em] uppercase mb-3" style={{ color: "#4A9FD4" }}>
                  Coming Soon
                </p>
                <h2
                  className="text-3xl font-bold leading-tight"
                  style={{ color: "#1E3560", fontFamily: "var(--font-montserrat), sans-serif" }}
                >
                  Courses
                </h2>
                <p className="mt-4 text-base leading-relaxed" style={{ color: "#2B303A" }}>
                  Online refresher courses are coming soon.
                </p>
              </div>
              <div className="pt-10 border-t" style={{ borderColor: "rgba(30,53,96,0.08)" }}>
                <p className="text-sm leading-relaxed mb-4" style={{ color: "#2B303A" }}>
                  Sign up to be notified when new courses are available.
                </p>
                <InlineNewsletterForm successMessage="You're subscribed! We'll notify you when new courses are available." />
              </div>
            </>
          )}
        </div>

        {/* Practical Exam Prep */}
        {SHOW_NDAEB_CONTENT && (
        <div className={activeTab === "practical-exam-prep" ? undefined : "hidden"}>
          <div className="mb-12">
            <p className="text-xs font-bold tracking-[0.2em] uppercase mb-3" style={{ color: "#4A9FD4" }}>
              Available Now
            </p>
            <h2
              className="text-3xl font-bold leading-tight"
              style={{ color: "#1E3560", fontFamily: "var(--font-montserrat), sans-serif" }}
            >
              Practical Exam Prep
            </h2>
          </div>
          <div className="flex flex-col">
            <div
              className="flex flex-col rounded-2xl overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:shadow-xl max-w-2xl"
              style={{ backgroundColor: "#F4F7F9" }}
            >
              <div className="h-1 w-full" style={{ backgroundColor: "#4A9FD4" }} />
              <div className="flex flex-col p-8">
                <div className="flex items-center justify-between mb-5">
                  <p className="text-xs font-bold tracking-[0.18em] uppercase" style={{ color: "#4A9FD4" }}>01</p>
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.15em]"
                    style={{ backgroundColor: "rgba(230,126,34,0.12)", color: "#E67E22" }}
                  >
                    <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: "#E67E22" }} />
                    Launching Soon
                  </span>
                </div>
                <h3 className="text-xl font-bold mb-3 leading-snug" style={{ color: "#1E3560", fontFamily: "var(--font-montserrat), sans-serif" }}>
                  National Practical Evaluation Guided Practice Workshop
                </h3>
                <div className="flex items-center gap-3 mb-4 -mt-1">
                  <span className="text-xs" style={{ color: "rgba(43,48,58,0.5)" }}>8 hours · Hands-On</span>
                </div>
                <p className="text-sm leading-relaxed mb-6" style={{ color: "#2B303A" }}>
                  Structured guided practice for dental assisting candidates preparing for the NDAEB Clinical Practice Evaluation (CPE). Covers all nine clinical skills assessed during the CPE with focused instruction, hands-on practice, and skill reinforcement.
                </p>
                <div className="flex flex-wrap gap-2 mb-6">
                  {["Exam Preparation", "Hands-On", "Expert-Led", "Certificate of Attendance"].map((tag) => (
                    <span
                      key={tag}
                      className="text-[11px] font-semibold px-3 py-1 rounded-full"
                      style={{ backgroundColor: "rgba(30,53,96,0.07)", color: "#1E3560" }}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                <Link
                  href="/national-board-guided-practice"
                  className="inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-bold text-white self-start transition-all duration-200 hover:scale-[1.02]"
                  style={{ backgroundColor: "#E67E22" }}
                >
                  Learn More
                  <span>→</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
        )}

        {/* Gift Certificates */}
        <div className={activeTab === "gift-certificates" ? undefined : "hidden"}>
          <div className="mb-12">
            <p className="text-xs font-bold tracking-[0.2em] uppercase mb-3" style={{ color: "#4A9FD4" }}>
              Gift Certificates
            </p>
            <h2 className="text-2xl font-bold mb-2" style={{ color: "#1E3560", fontFamily: "var(--font-montserrat), sans-serif" }}>
              Give the Gift of Learning
            </h2>
            <p className="text-base max-w-xl mb-8" style={{ color: "rgba(43,48,58,0.65)" }}>
              Support a colleague or loved one&apos;s professional development with a WDA Gift Certificate. Redeemable for any course, event or workshop.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 mb-10">
              {[
                { icon: "💵", title: "Any Amount", body: "Choose from $40 to $750 CAD to match any event or course" },
                { icon: "📧", title: "Instant Delivery", body: "The recipient receives their gift certificate by email immediately after purchase" },
                { icon: "📅", title: "Valid 1 Year", body: "Gift certificates are valid for one year from the date of purchase" },
              ].map(({ icon, title, body }) => (
                <div key={title} className="rounded-2xl p-6 bg-white" style={{ border: "1.5px solid rgba(30,53,96,0.09)" }}>
                  <div className="text-3xl mb-3">{icon}</div>
                  <h3 className="font-bold text-sm mb-1" style={{ color: "#1E3560", fontFamily: "var(--font-montserrat), sans-serif" }}>{title}</h3>
                  <p className="text-xs leading-relaxed" style={{ color: "rgba(43,48,58,0.6)" }}>{body}</p>
                </div>
              ))}
            </div>

            <Link
              href="/gift-certificates"
              className="inline-flex items-center gap-2 rounded-xl px-7 py-3.5 text-sm font-bold text-white transition-all duration-200 hover:scale-[1.02]"
              style={{ backgroundColor: "#E67E22", fontFamily: "var(--font-montserrat), sans-serif" }}
            >
              Purchase a Gift Certificate →
            </Link>
          </div>
        </div>

      </div>
    </section>
  );
}
