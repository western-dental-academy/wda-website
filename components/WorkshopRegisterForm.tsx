"use client";

import { useState, useEffect, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import OfficePicker, { type OfficeValue } from "@/components/OfficePicker";
import { REFERRAL_MAX_DISCOUNT } from "@/lib/giftCertificates";
import { SHOW_NDAEB_CONTENT, NDAEB_WORKSHOP_NAME } from "@/lib/featureFlags";
import { ALL_SESSIONS_VALUE, BEYOND_THE_CLINIC, WORKSHOP_SERIES } from "@/lib/workshops/series";
import { PLAN_INSTALMENTS, PLAN_INTERVAL_DAYS, fmtCents, splitInstalments } from "@/lib/courses/paymentPlanShared";

// ─── Types ─────────────────────────────────────────────────────────────────────

interface RegistrantForm {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  dentalBackground: string;
  cadaNumber: string;
  pronouns: string;
  customPronouns: string;
  mediaConsent: boolean;
  feedbackShareConsent: boolean;
  newsletterOptIn: boolean;
  workshop: string;
  workshopDateId: string;
  dietaryRestrictions: string;
}

interface WorkshopDate {
  id: string;
  workshop: string;
  date: string;
  capacity: number;
  registered: number;
  isFull: boolean;
  category: string;
  hasVirtualOption?: boolean;
  virtualOnly?: boolean;
  virtualPrice?: number;
  includesFood?: boolean;
}

// ─── Constants ─────────────────────────────────────────────────────────────────

const WORKSHOP_PRICES: Record<string, number> = {
  "Ergonomics in Healthcare: Hands, Feet, and Spine": 40,
  "Ergonomics in Healthcare: Hips and Hamstrings": 40,
  "Ergonomics in Healthcare: Neck and Shoulders": 40,
  "National Board Guided Practice Workshop": 750,
  "Renewal Wellness": 129,
  [BEYOND_THE_CLINIC]: WORKSHOP_SERIES[BEYOND_THE_CLINIC].sessionPrice,
};

const WORKSHOP_OPTIONS = Object.keys(WORKSHOP_PRICES).filter(label => SHOW_NDAEB_CONTENT || label !== NDAEB_WORKSHOP_NAME).map(label => ({
  label,
  price: WORKSHOP_PRICES[label],
}));

const PRONOUNS_OPTIONS = [
  "She/Her", "He/Him", "They/Them", "She/They", "He/They",
  "Prefer not to say", "Prefer to self-describe",
] as const;

// The form is split into steps so it doesn't feel like one long page.
const STEPS = [
  { label: "Choose",       title: "Choose Your Offering",  blurb: "Pick an event or online course and, for events, a date." },
  { label: "Your Info",    title: "Your Information",      blurb: "How we'll reach you about your registration." },
  { label: "Background",   title: "Your Background",       blurb: "A little about your dental experience." },
  { label: "Review & Pay", title: "Review and Pay",        blurb: "Check your details, then continue to secure checkout." },
] as const;

// Which step each validated field lives on (used to jump back to a problem).
const STEP_OF_FIELD: Record<string, number> = {
  workshop: 1, workshopDateId: 1,
  firstName: 2, lastName: 2, email: 2,
  dentalBackground: 3,
  eligibility: 4,
};

const INITIAL_FORM: RegistrantForm = {
  firstName: "", lastName: "", email: "", phone: "",
  dentalBackground: "", cadaNumber: "",
  pronouns: "", customPronouns: "",
  mediaConsent: false, feedbackShareConsent: false, newsletterOptIn: false,
  workshop: "", workshopDateId: "", dietaryRestrictions: "",
};

// ─── Helpers ───────────────────────────────────────────────────────────────────

// Read the local time directly from the ISO string (e.g. "2026-11-07T08:15:00.000-06:00")
// instead of converting through a timezone — avoids IANA database version differences.
function extractLocalTime(iso: string): string {
  const m = iso.match(/T(\d{2}):(\d{2})/)
  if (!m) return ""
  let h = parseInt(m[1], 10)
  const min = m[2]
  const ampm = h >= 12 ? "p.m." : "a.m."
  if (h === 0) h = 12
  else if (h > 12) h -= 12
  return `${h}:${min} ${ampm}`
}

function formatLong(iso: string): string {
  const datePart = new Date(iso).toLocaleDateString("en-CA", {
    timeZone: "America/Regina",
    weekday: "long", year: "numeric", month: "long", day: "numeric",
  });
  return `${datePart} at ${extractLocalTime(iso)}`
}

function formatShort(iso: string): string {
  const date = new Date(iso).toLocaleDateString("en-CA", {
    timeZone: "America/Regina", month: "short", day: "numeric", year: "numeric",
  });
  const time = extractLocalTime(iso).replace("a.m.", "AM").replace("p.m.", "PM");
  return `${date} — ${time}`;
}

// ─── Sub-components ────────────────────────────────────────────────────────────

function FieldLabel({ htmlFor, children, optional }: { htmlFor: string; children: React.ReactNode; optional?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="block text-xs font-semibold mb-2" style={{ color: "#1E3560" }}>
      {children}
      {optional
        ? <span className="ml-1.5 font-normal" style={{ color: "rgba(43,48,58,0.45)" }}>(optional)</span>
        : <><span className="ml-0.5" style={{ color: "#4A9FD4" }} aria-hidden>*</span><span className="sr-only"> (required)</span></>
      }
    </label>
  );
}

function FieldError({ id, msg }: { id: string; msg?: string }) {
  if (!msg) return null;
  return <p id={id} className="mt-1.5 text-xs font-medium" style={{ color: "#dc2626" }} role="alert">{msg}</p>;
}

const Chevron = () => (
  <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" style={{ color: "rgba(30,53,96,0.4)" }} aria-hidden>
    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
      <path fillRule="evenodd" clipRule="evenodd" d="M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06z" />
    </svg>
  </span>
);

function Spinner() {
  return (
    <span className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white shrink-0" style={{ animation: "spin 0.75s linear infinite" }} aria-hidden />
  );
}

// ─── Main component ────────────────────────────────────────────────────────────

function WorkshopRegisterFormInner() {
  const searchParams = useSearchParams();
  const preselectedOffering = searchParams.get("offering");
  const preselectedDateId = searchParams.get("dateId");
  const preselectedDelivery = searchParams.get("delivery") as 'in-person' | 'virtual' | null;
  const preselectedCategory = searchParams.get("category");

  const [form, setForm] = useState<RegistrantForm>(INITIAL_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [selectedCategory, setSelectedCategory] = useState("");
  const [categoryError, setCategoryError] = useState("");
  const [eligibilityConfirmed, setEligibilityConfirmed] = useState(false);
  const [checkingCapacity, setCheckingCapacity] = useState(false);
  const [capacityError, setCapacityError] = useState("");
  const [waitlistMode, setWaitlistMode] = useState(false);
  const [waitlistSubmitting, setWaitlistSubmitting] = useState(false);
  const [waitlistSuccess, setWaitlistSuccess] = useState(false);
  const [waitlistError, setWaitlistError] = useState("");
  const [redirecting, setRedirecting] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [giftCode, setGiftCode] = useState("");
  const [giftCodeError, setGiftCodeError] = useState("");
  const [giftCertInfo, setGiftCertInfo] = useState<{ amount: number; remainingBalance: number; percentOff?: number; groupPercentOff?: number; officeName?: string } | null>(null);
  const [giftCodeValidating, setGiftCodeValidating] = useState(false);
  // Course a group code was checked against (group codes can be limited to certain courses)
  const [codeCheckedFor, setCodeCheckedFor] = useState("");
  const [workshopDates, setWorkshopDates] = useState<WorkshopDate[]>([]);
  const [datesLoading, setDatesLoading] = useState(true);
  const [datesError, setDatesError] = useState(false);
  const [deliveryMethod, setDeliveryMethod] = useState<'in-person' | 'virtual'>('in-person');
  const [office, setOffice] = useState<OfficeValue>({ officeId: "", officeOther: "" });
  const [referrer, setReferrer] = useState({ firstName: "", lastName: "", email: "" });
  const [onlineCourses, setOnlineCourses] = useState<Array<{ _id: string; title: string; price: number; moodleCourseId: number; accessDurationDays: number; hours: number; paymentPlanAvailable?: boolean }>>([]);
  const [payInThree, setPayInThree] = useState(false);

  // Offerings with a price in WORKSHOP_PRICES, plus any online-only event
  // (Teams webinar) with an upcoming date, priced from its Sanity virtualPrice.
  // A free webinar therefore needs no code change: virtualPrice 0 in Sanity.
  const workshopOptions = [
    ...WORKSHOP_OPTIONS,
    ...[...new Map(
      workshopDates
        .filter(d => d.virtualOnly && d.workshop && !(d.workshop in WORKSHOP_PRICES))
        .map(d => [d.workshop, { label: d.workshop, price: d.virtualPrice ?? 0 }] as const),
    ).values()],
  ];

  useEffect(() => {
    // Online-only events (Teams webinars) are always virtual
    const virtualOnly = workshopDates.some(d => d.workshop === form.workshop && d.virtualOnly);
    if (didAutoselect.current && !virtualOnly) return;
    setDeliveryMethod(virtualOnly ? 'virtual' : 'in-person');
  }, [form.workshopDateId, form.workshop, workshopDates]);

  useEffect(() => {
    fetch("/api/workshops/dates")
      .then(r => r.json())
      .then((dates: WorkshopDate[]) => setWorkshopDates(Array.isArray(dates) ? dates : []))
      .catch(() => setDatesError(true))
      .finally(() => setDatesLoading(false));
  }, []);

  useEffect(() => {
    fetch("/api/courses/list")
      .then(r => r.json())
      .then(data => setOnlineCourses(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, []);

  const didAutoselect = useRef(false);
  useEffect(() => {
    if (didAutoselect.current || !preselectedOffering || datesLoading) return;

    // Online course auto-select
    if (preselectedCategory === 'course') {
      const courseMatch = onlineCourses.find(c => c.title === preselectedOffering || c._id === preselectedOffering);
      if (!courseMatch) return;
      didAutoselect.current = true;
      setSelectedCategory('course');
      setForm(f => ({ ...f, workshop: courseMatch._id, workshopDateId: '' }));
      return;
    }

    // Event auto-select
    const match = workshopOptions.find(o => o.label === preselectedOffering);
    if (!match) return;
    didAutoselect.current = true;
    setSelectedCategory("event");
    const now = new Date();
    const candidateDates = workshopDates.filter(d =>
      d.workshop === preselectedOffering &&
      (d.category === "workshop" || d.category === "guest-speaker") &&
      new Date(d.date) > now
    );
    const targeted = preselectedDateId
      ? candidateDates.find(d => d.id === preselectedDateId)
      : null;
    const firstAvailable = candidateDates
      .filter(d => !d.isFull)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())[0];
    const selectedDate = targeted ?? firstAvailable;
    setForm(f => ({ ...f, workshop: preselectedOffering, workshopDateId: selectedDate?.id ?? "" }));
    if (preselectedDelivery === 'virtual' && selectedDate?.hasVirtualOption) {
      setDeliveryMethod('virtual');
    } else if (preselectedDelivery === 'in-person') {
      setDeliveryMethod('in-person');
    }
  }, [workshopDates, onlineCourses, datesLoading, preselectedOffering, preselectedDateId, preselectedDelivery, preselectedCategory]);

  // Typing in a details field must not cancel waitlist mode (a full date is
  // detected on step 1, then the person fills in their name on step 2).
  // The offering/date/category handlers clear waitlist mode themselves.
  function setField<K extends keyof RegistrantForm>(key: K, value: RegistrantForm[K]) {
    setForm(f => ({ ...f, [key]: value }));
    if (errors[key]) setErrors(e => ({ ...e, [key]: undefined as unknown as string }));
    if (capacityError) setCapacityError("");
  }

  // ── Steps ───────────────────────────────────────────────────────────────────

  const [step, setStep] = useState(1);
  const formTopRef = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    formTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [step]);

  // ── Derived values ──────────────────────────────────────────────────────────

  const workshopsForCategory = selectedCategory
    ? workshopOptions.filter(opt =>
        workshopDates.some(d => {
          const catMatch = selectedCategory === 'event'
            ? (d.category === 'workshop' || d.category === 'guest-speaker')
            : d.category === selectedCategory;
          return catMatch && d.workshop === opt.label;
        })
      )
    : [];

  const availableDates = workshopDates.filter(d => {
    const catMatch = selectedCategory === 'event'
      ? (d.category === 'workshop' || d.category === 'guest-speaker')
      : d.category === selectedCategory;
    return d.workshop === form.workshop && catMatch;
  });

  const hasDates = availableDates.length > 0;
  // Series sold per session or as a bundle; the bundle shows only while every session is still upcoming
  const series = WORKSHOP_SERIES[form.workshop];
  const bundleAvailable = !!series && availableDates.filter(d => !d.isFull).length >= series.sessions;
  const isBundle = bundleAvailable && form.workshopDateId === ALL_SESSIONS_VALUE;
  const offeringVirtualOnly = availableDates.some(d => d.virtualOnly);
  const isNationalBoard = form.workshop.includes("National Board");
  const selectedDateObj = workshopDates.find(d => d.id === form.workshopDateId);
  const isOnlineCourse = selectedCategory === 'course';
  const selectedCourseObj = isOnlineCourse ? onlineCourses.find(c => c._id === form.workshop) : null;

  // ── Validate ────────────────────────────────────────────────────────────────

  function collectErrors(): Record<string, string> {
    const e: Record<string, string> = {};
    if (!form.firstName.trim())        e.firstName        = "First name is required.";
    if (!form.lastName.trim())         e.lastName         = "Last name is required.";
    if (!form.email.trim())            e.email            = "Email address is required.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) e.email = "Enter a valid email address.";
    if (!form.dentalBackground.trim()) e.dentalBackground = "Please briefly describe your dental background.";
    if (!form.workshop)                e.workshop         = isOnlineCourse ? "Please select a course." : "Please select a workshop.";
    if (form.workshop && hasDates && !form.workshopDateId) e.workshopDateId = "Please select a date.";
    return e;
  }

  // Validate only the fields on the given steps; returns true when they are all valid.
  function validateSteps(steps: number[]): boolean {
    const all = collectErrors();
    const e: Record<string, string> = {};
    for (const [key, msg] of Object.entries(all)) {
      if (steps.includes(STEP_OF_FIELD[key] ?? 0)) e[key] = msg;
    }
    setErrors(prev => {
      const next = { ...prev };
      for (const key of Object.keys(STEP_OF_FIELD)) {
        if (steps.includes(STEP_OF_FIELD[key])) delete next[key];
      }
      return { ...next, ...e };
    });
    return Object.keys(e).length === 0;
  }

  // Full check before checkout; jumps back to the first step with a problem.
  function validate(): boolean {
    if (!selectedCategory) { setCategoryError("Please select a category."); setStep(1); return false; }
    const e = collectErrors();
    setErrors(e);
    const keys = Object.keys(e);
    if (keys.length === 0) return true;
    setStep(Math.min(...keys.map(k => STEP_OF_FIELD[k] ?? 1)));
    return false;
  }

  // Returns true when the chosen date is full (switches the form to waitlist mode).
  async function checkCapacity(): Promise<boolean> {
    if (isOnlineCourse || !form.workshopDateId || isBundle) return false;
    setCheckingCapacity(true);
    setCapacityError("");
    try {
      const res = await fetch(`/api/workshops/check-capacity?workshopDateId=${form.workshopDateId}&deliveryMethod=${deliveryMethod}`);
      const data = await res.json();
      const { available, unlimited } = data as { available: number | null; unlimited: boolean };
      const full = !unlimited && (available ?? 0) <= 0;
      setWaitlistMode(full);
      return full;
    } catch {
      // Server will recheck at checkout
      return false;
    } finally {
      setCheckingCapacity(false);
    }
  }

  async function goNext() {
    if (step === 1) {
      if (!selectedCategory) { setCategoryError("Please select a category."); return; }
      setCategoryError("");
      if (!validateSteps([1])) return;
      await checkCapacity();
    } else if (!validateSteps([step])) {
      return;
    }
    setStep(s => Math.min(s + 1, STEPS.length));
  }

  function goBack() {
    setStep(s => Math.max(s - 1, 1));
  }

  const currentPrice = isOnlineCourse
    ? (selectedCourseObj?.price ?? 0)
    : isBundle
      ? series!.bundlePrice
    : deliveryMethod === "virtual" && selectedDateObj?.virtualPrice != null
      ? selectedDateObj.virtualPrice
      : WORKSHOP_PRICES[form.workshop] ?? 0;
  // A free event (e.g. a free Teams webinar): no payment, no codes, no referral reward
  const isFreeEvent = !isOnlineCourse && !!form.workshop && !isBundle && currentPrice === 0;
  const offeringTitle = isOnlineCourse ? (selectedCourseObj?.title ?? "") : form.workshop;
  // A group code checked against another course must be checked again
  const groupCodeStale = !!giftCertInfo?.groupPercentOff && codeCheckedFor !== (selectedCourseObj?._id ?? "");
  // Discount from the validated Redeem Code (the server recalculates it at checkout)
  const codeDiscount = !giftCertInfo || !currentPrice || groupCodeStale
    ? 0
    : giftCertInfo.groupPercentOff
      ? Math.round(currentPrice * giftCertInfo.groupPercentOff) / 100
      : giftCertInfo.percentOff
        ? Math.min(Math.round(currentPrice * giftCertInfo.percentOff) / 100, REFERRAL_MAX_DISCOUNT)
        : Math.min(giftCertInfo.remainingBalance, currentPrice);
  const showWaitlist = waitlistMode && !waitlistSuccess && deliveryMethod !== "virtual";
  // Pay in 3 (online courses that offer it): three payments of what is left after any code
  const planAvailable = isOnlineCourse && !!selectedCourseObj?.paymentPlanAvailable;
  const planChargeCents = Math.round(Math.max(0, currentPrice - codeDiscount) * 100);
  const usePlan = planAvailable && payInThree && planChargeCents > 0;
  const planAmounts = splitInstalments(planChargeCents);
  const planSummary = `Pay in ${PLAN_INSTALMENTS}: ${fmtCents(planAmounts[0])} today, then ${fmtCents(planAmounts[1])} in ${PLAN_INTERVAL_DAYS} days and ${fmtCents(planAmounts[2])} in ${PLAN_INTERVAL_DAYS * 2} days`;

  // ── Register ────────────────────────────────────────────────────────────────

  async function handleRegister() {
    if (!selectedCategory) { setCategoryError("Please select a category."); return; }
    setCategoryError("");
    if (!validate()) return;

    // ── Online course checkout ──────────────────────────────────────────────
    if (isOnlineCourse && selectedCourseObj) {
      setRedirecting(true);
      setCheckoutError("");
      try {
        const res = await fetch("/api/courses/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            courseId:  selectedCourseObj._id,
            firstName: form.firstName.trim(),
            lastName:  form.lastName.trim(),
            email:     form.email.trim(),
            phone:     form.phone.trim() || undefined,
            officeId:    office.officeId || undefined,
            officeOther: office.officeOther.trim() || undefined,
            referredByFirstName: referrer.firstName.trim() || undefined,
            referredByLastName:  referrer.lastName.trim() || undefined,
            referredByEmail:     referrer.email.trim() || undefined,
            giftCode: giftCode.trim().toUpperCase() || undefined,
            paymentPlan: usePlan || undefined,
          }),
        });
        const result = await res.json();
        if (!res.ok) throw new Error(result.error ?? "Something went wrong.");
        const next = result.free ? result.successUrl : result.url;
        if (!next) throw new Error("No checkout URL returned.");
        window.location.href = next;
      } catch (err) {
        setCheckoutError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
        setRedirecting(false);
      }
      return;
    }

    if (isNationalBoard && !eligibilityConfirmed) {
      setErrors(e => ({ ...e, eligibility: "Please confirm your eligibility to continue." }));
      return;
    }

    // Capacity check (again, in case the date filled up while they were typing)
    if (await checkCapacity()) return;

    // Build payload
    const basePrice = WORKSHOP_PRICES[form.workshop] ?? 0;
    const price = deliveryMethod === 'virtual' && selectedDateObj?.virtualPrice != null
      ? selectedDateObj.virtualPrice
      : basePrice;
    const pronounsResolved = form.pronouns === "Prefer to self-describe"
      ? form.customPronouns.trim()
      : form.pronouns;

    const item = {
      id: Math.random().toString(36).slice(2, 9),
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      email: form.email.trim(),
      phone: form.phone.trim() || undefined,
      workshopDateId: form.workshopDateId,
      workshopName: form.workshop,
      workshopDate: selectedDateObj ? formatShort(selectedDateObj.date) : "TBD",
      workshopDateISO: selectedDateObj?.date ?? "",
      workshopDateFormatted: selectedDateObj ? formatLong(selectedDateObj.date) : "Contact us for available dates",
      price,
      dentalBackground: form.dentalBackground.trim(),
      cadaNumber: form.cadaNumber.trim() || undefined,
      pronouns: pronounsResolved || undefined,
      mediaConsent: form.mediaConsent,
      feedbackShareConsent: form.feedbackShareConsent,
      newsletterOptIn: form.newsletterOptIn,
      officeId: office.officeId || undefined,
      officeOther: office.officeOther.trim() || undefined,
      // Refer-a-friend is for professional development only, not the National Board workshop
      referredByFirstName: (!isNationalBoard && !isFreeEvent && referrer.firstName.trim()) || undefined,
      referredByLastName: (!isNationalBoard && !isFreeEvent && referrer.lastName.trim()) || undefined,
      referredByEmail: (!isNationalBoard && !isFreeEvent && referrer.email.trim()) || undefined,
      isPrimary: true,
      deliveryMethod,
      dietaryRestrictions: (deliveryMethod === 'in-person' && selectedDateObj?.includesFood && form.dietaryRestrictions.trim())
        ? form.dietaryRestrictions.trim()
        : undefined,
    };

    // "All sessions" of a series: one registration per session (the server applies the bundle price)
    const items = isBundle
      ? [...availableDates]
          .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
          .map((d, i) => ({
            ...item,
            id: `${item.id}-${i}`,
            workshopDateId: d.id,
            workshopDate: formatShort(d.date),
            workshopDateISO: d.date,
            workshopDateFormatted: formatLong(d.date),
            price: WORKSHOP_PRICES[form.workshop] ?? 0,
          }))
      : [item];

    // Submit to checkout
    setRedirecting(true);
    setCheckoutError("");
    try {
      const res = await fetch("/api/workshops/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items,
          ...(giftCode.trim() && !isFreeEvent ? { giftCode: giftCode.trim().toUpperCase() } : {}),
        }),
      });
      const result = await res.json();
      if (res.status === 409) {
        setCheckoutError(result.message ?? "A registration already exists for this email and date.");
        setRedirecting(false);
        return;
      }
      if (!res.ok) throw new Error(result.error ?? "Something went wrong.");
      // Free checkout via gift certificate
      if (result.free && result.successUrl) {
        window.location.href = result.successUrl;
        return;
      }
      if (!result.url) throw new Error(result.error ?? "Something went wrong.");
      window.location.href = result.url;
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setRedirecting(false);
    }
  }

  // ── Waitlist ────────────────────────────────────────────────────────────────

  async function handleWaitlist() {
    // The waitlist only needs the contact details from step 2.
    if (!validateSteps([2])) { setStep(2); return; }
    setWaitlistSubmitting(true);
    setWaitlistError("");
    try {
      const res = await fetch("/api/workshops/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: form.firstName,
          lastName: form.lastName,
          email: form.email,
          phone: form.phone,
          workshop: form.workshop,
          workshopDateId: form.workshopDateId,
        }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error ?? "Something went wrong.");
      setWaitlistSuccess(true);
      setTimeout(() => {
        setForm(INITIAL_FORM);
        setSelectedCategory("");
        setWaitlistMode(false);
        setWaitlistSuccess(false);
        setStep(1);
      }, 3000);
    } catch (err) {
      setWaitlistError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setWaitlistSubmitting(false);
    }
  }

  // ─── JSX ─────────────────────────────────────────────────────────────────────

  return (
    <div className="max-w-2xl mx-auto">
      <div
        className="rounded-2xl p-7 sm:p-9"
        style={{
          backgroundColor: "#ffffff",
          border: "1.5px solid rgba(30,53,96,0.09)",
          boxShadow: "0 4px 24px rgba(30,53,96,0.06), 0 1px 4px rgba(30,53,96,0.04)",
        }}
      >
        <div ref={formTopRef} className="scroll-mt-28" />

        {/* Progress indicator */}
        <nav aria-label="Registration steps" className="mb-7">
          <p className="text-xs font-semibold mb-2.5" style={{ color: "rgba(30,53,96,0.5)" }}>
            Step {step} of {STEPS.length}
          </p>
          <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${STEPS.length}, minmax(0, 1fr))` }}>
            {STEPS.map((s, i) => {
              const n = i + 1;
              const done = n < step;
              const current = n === step;
              return (
                <li key={s.label}>
                  <button
                    type="button"
                    onClick={() => { if (done) setStep(n); }}
                    disabled={!done}
                    aria-current={current ? "step" : undefined}
                    className={`w-full text-left ${done ? "cursor-pointer" : "cursor-default"}`}
                  >
                    <span
                      className="block h-1.5 rounded-full transition-colors duration-300"
                      style={{ backgroundColor: n <= step ? "#E67E22" : "rgba(30,53,96,0.1)" }}
                    />
                    <span
                      className="mt-1.5 hidden sm:block text-[11px] font-semibold"
                      style={{ color: current ? "#1E3560" : done ? "rgba(30,53,96,0.6)" : "rgba(30,53,96,0.3)" }}
                    >
                      {done ? "✓ " : ""}{isFreeEvent && n === STEPS.length ? "Review" : s.label}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        {/* Step header */}
        <div className="mb-7">
          <h2 className="text-xl font-bold mb-1" style={{ color: "#1E3560", fontFamily: "var(--font-montserrat), sans-serif" }}>
            {isFreeEvent && step === STEPS.length ? "Review and Register" : STEPS[step - 1].title}
          </h2>
          <p className="text-sm" style={{ color: "rgba(43,48,58,0.55)" }}>
            {isFreeEvent && step === STEPS.length ? "Check your details, then register. This event is free." : STEPS[step - 1].blurb}
          </p>
        </div>

        <div className="flex flex-col gap-5">

          {/* ── Step 1: offering ────────────────────────────────────────────── */}
          {step === 1 && (
            <div>
              {/* Category */}
              <div className="mb-5">
                <p className="block text-xs font-semibold mb-3" style={{ color: "#1E3560" }}>
                  Category<span className="ml-0.5" style={{ color: "#4A9FD4" }} aria-hidden>*</span>
                </p>
                {categoryError && (
                  <p className="text-xs font-medium mb-3" style={{ color: "#dc2626" }} role="alert">{categoryError}</p>
                )}
                <div className="relative">
                  <select
                    id="reg-category"
                    value={selectedCategory}
                    onChange={e => {
                      const val = e.target.value;
                      if (selectedCategory !== val) {
                        setSelectedCategory(val);
                        setField("workshop", "");
                        setField("workshopDateId", "");
                        setCategoryError("");
                        setErrors(prev => ({ ...prev, workshop: undefined as unknown as string, workshopDateId: undefined as unknown as string }));
                        setCapacityError("");
                        setWaitlistMode(false);
                      }
                    }}
                    className="wda-input pr-10 cursor-pointer"
                  >
                    <option value="">Select a category</option>
                    <option value="event">Events</option>
                    <option value="course">Courses</option>
                  </select>
                  <Chevron />
                </div>
              </div>

              {/* Offering dropdown */}
              {selectedCategory && (
                <div className="mb-5">
                  <FieldLabel htmlFor="reg-workshop">Offering</FieldLabel>
                  <div className="relative">
                    <select
                      id="reg-workshop" value={form.workshop}
                      onChange={e => {
                        setField("workshop", e.target.value);
                        setField("workshopDateId", "");
                        setCapacityError("");
                        setWaitlistMode(false);
                      }}
                      aria-required="true" aria-invalid={!!errors.workshop || undefined}
                      aria-describedby={errors.workshop ? "err-workshop" : undefined}
                      className={`wda-input pr-10 cursor-pointer${errors.workshop ? " invalid" : ""}`}
                    >
                      <option value="">Select an offering</option>
                      {isOnlineCourse
                        ? onlineCourses.length > 0
                          ? onlineCourses.map(c => (
                              <option key={c._id} value={c._id}>{c.title} — ${c.price} CAD</option>
                            ))
                          : <option disabled value="">No courses available</option>
                        : workshopsForCategory.length > 0
                        ? workshopsForCategory.map(o => {
                            // Offerings with a virtual option show both prices in the
                            // Attendance Format step, so leave the price off here.
                            const hasFormatStep = workshopDates.some(d => d.workshop === o.label && d.hasVirtualOption);
                            return (
                              <option key={o.label} value={o.label}>
                                {hasFormatStep
                                  ? o.label
                                  : WORKSHOP_SERIES[o.label]
                                    ? `${o.label} — $${o.price} per session or ${WORKSHOP_SERIES[o.label].bundleLabel.toLowerCase()} for $${WORKSHOP_SERIES[o.label].bundlePrice}`
                                    : o.price === 0
                                      ? `${o.label} — Free`
                                      : `${o.label} — $${o.price} CAD`}
                              </option>
                            );
                          })
                        : <option disabled value="">No offerings available in this category</option>
                      }
                    </select>
                    <Chevron />
                  </div>
                  <FieldError id="err-workshop" msg={errors.workshop} />
                </div>
              )}

              {/* Online course info */}
              {isOnlineCourse && selectedCourseObj && (
                <div
                  className="rounded-xl px-4 py-3 flex items-start gap-3"
                  style={{ backgroundColor: 'rgba(55,138,221,0.07)', border: '1px solid rgba(55,138,221,0.2)' }}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="#378ADD" strokeWidth={2} className="w-5 h-5 shrink-0 mt-0.5" aria-hidden>
                    <rect x="2" y="3" width="20" height="14" rx="2" />
                    <line x1="8" y1="21" x2="16" y2="21" />
                    <line x1="12" y1="17" x2="12" y2="21" />
                  </svg>
                  <div>
                    <p className="text-sm font-semibold mb-0.5" style={{ color: '#1E3560' }}>Online — Self-Paced</p>
                    <p className="text-xs" style={{ color: 'rgba(43,48,58,0.6)' }}>
                      {selectedCourseObj.accessDurationDays ?? 365} days access · Hosted on WDA Moodle
                    </p>
                  </div>
                </div>
              )}

              {/* Date selection */}
              {!isOnlineCourse && selectedCategory && form.workshop && (
                datesLoading ? (
                  <p className="text-xs" style={{ color: "rgba(43,48,58,0.4)" }}>Loading available dates…</p>
                ) : datesError ? (
                  <p className="text-xs" style={{ color: "rgba(43,48,58,0.5)" }}>Could not load dates. Contact us to confirm availability.</p>
                ) : hasDates ? (
                  <div>
                    <FieldLabel htmlFor="reg-date">Offering Date</FieldLabel>
                    <div className="relative">
                      <select
                        id="reg-date" value={form.workshopDateId}
                        onChange={e => {
                          setField("workshopDateId", e.target.value);
                          setCapacityError("");
                          setWaitlistMode(false);
                        }}
                        aria-required="true" aria-invalid={!!errors.workshopDateId || undefined}
                        aria-describedby={errors.workshopDateId ? "err-date" : undefined}
                        className={`wda-input pr-10 cursor-pointer${errors.workshopDateId ? " invalid" : ""}`}
                      >
                        <option value="">Select a date</option>
                        {bundleAvailable && (
                          <option value={ALL_SESSIONS_VALUE}>
                            {`${series!.bundleLabel} — $${series!.bundlePrice} CAD`}
                          </option>
                        )}
                        {availableDates.map(d => (
                          <option key={d.id} value={d.id}>
                            {d.isFull
                              ? `${formatLong(d.date)} — Full (Join Waitlist)`
                              : series
                                ? `${formatLong(d.date)} — $${WORKSHOP_PRICES[form.workshop] ?? 0} CAD`
                                : formatLong(d.date)
                            }
                          </option>
                        ))}
                      </select>
                      <Chevron />
                    </div>
                    <FieldError id="err-date" msg={errors.workshopDateId} />
                  </div>
                ) : (
                  <p className="text-sm" style={{ color: "rgba(43,48,58,0.6)" }}>
                    Contact us for available dates — we&apos;ll confirm scheduling by email after registration.
                  </p>
                )
              )}

              {/* Online-only events: no format choice */}
              {form.workshopDateId && offeringVirtualOnly && (
                <div className="mt-4 rounded-xl px-4 py-3" style={{ backgroundColor: "rgba(55,138,221,0.07)", border: "1px solid rgba(55,138,221,0.2)" }}>
                  <p className="text-sm font-semibold mb-0.5" style={{ color: "#1E3560" }}>
                    Online webinar on Microsoft Teams
                  </p>
                  <p className="text-xs" style={{ color: "rgba(43,48,58,0.6)" }}>
                    {isBundle
                      ? "You'll be registered for every session. Microsoft Teams will email you a personal join link for each one."
                      : "Microsoft Teams will email you a personal join link after your registration is confirmed."}
                  </p>
                </div>
              )}

              {/* Delivery method toggle */}
              {form.workshopDateId && selectedDateObj?.hasVirtualOption && (
                <div className="mt-5">
                  <p className="block text-xs font-semibold mb-3" style={{ color: "#1E3560" }}>
                    Attendance Format<span className="ml-0.5" style={{ color: "#4A9FD4" }} aria-hidden>*</span>
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    {(["in-person", "virtual"] as const).map(method => {
                      const selected = deliveryMethod === method;
                      const isVirtual = method === "virtual";
                      const price = isVirtual && selectedDateObj.virtualPrice != null
                        ? selectedDateObj.virtualPrice
                        : WORKSHOP_PRICES[form.workshop] ?? 0;
                      return (
                        <button
                          key={method}
                          type="button"
                          onClick={() => setDeliveryMethod(method)}
                          className="flex flex-col items-center gap-1.5 py-4 px-3 rounded-xl text-center transition-all duration-200"
                          style={{
                            backgroundColor: selected ? (isVirtual ? "rgba(55,138,221,0.08)" : "rgba(30,53,96,0.06)") : "#ffffff",
                            border: `2px solid ${selected ? (isVirtual ? "#378ADD" : "#1E3560") : "rgba(30,53,96,0.12)"}`,
                          }}
                        >
                          <span className="text-xl" aria-hidden>{isVirtual ? "💻" : "🏛️"}</span>
                          <span className="text-xs font-bold leading-tight" style={{ color: selected ? (isVirtual ? "#378ADD" : "#1E3560") : "rgba(30,53,96,0.45)" }}>
                            {isVirtual ? "Virtual" : "In-Person"}
                          </span>
                          <span className="text-[10px]" style={{ color: "rgba(43,48,58,0.5)" }}>${price} CAD</span>
                        </button>
                      );
                    })}
                  </div>
                  {deliveryMethod === "virtual" && (
                    <p className="mt-2 text-xs" style={{ color: "rgba(43,48,58,0.5)" }}>
                      A Teams meeting link will be emailed to you after registration is confirmed.
                    </p>
                  )}
                </div>
              )}

              {/* Chosen date is full: they can still continue and join the waitlist */}
              {form.workshopDateId && (waitlistMode || selectedDateObj?.isFull) && deliveryMethod !== "virtual" && (
                <p className="mt-4 rounded-lg px-4 py-3 text-sm" style={{ backgroundColor: "rgba(230,126,34,0.06)", border: "1px solid rgba(230,126,34,0.25)", color: "#92400e" }}>
                  This date is full. Click Next to add your details and join the waitlist, or pick another date.
                </p>
              )}
            </div>
          )}

          {/* ── Step 2: contact information ────────────────────────────────── */}
          {step === 2 && (
            <div>
              {/* Name */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-5">
                <div>
                  <FieldLabel htmlFor="reg-firstName">First Name</FieldLabel>
                  <input
                    id="reg-firstName" type="text" autoComplete="given-name" placeholder="Jane"
                    value={form.firstName} onChange={e => setField("firstName", e.target.value)}
                    aria-required="true" aria-invalid={!!errors.firstName || undefined}
                    aria-describedby={errors.firstName ? "err-firstName" : undefined}
                    className={`wda-input${errors.firstName ? " invalid" : ""}`}
                  />
                  <FieldError id="err-firstName" msg={errors.firstName} />
                </div>
                <div>
                  <FieldLabel htmlFor="reg-lastName">Last Name</FieldLabel>
                  <input
                    id="reg-lastName" type="text" autoComplete="family-name" placeholder="Smith"
                    value={form.lastName} onChange={e => setField("lastName", e.target.value)}
                    aria-required="true" aria-invalid={!!errors.lastName || undefined}
                    aria-describedby={errors.lastName ? "err-lastName" : undefined}
                    className={`wda-input${errors.lastName ? " invalid" : ""}`}
                  />
                  <FieldError id="err-lastName" msg={errors.lastName} />
                </div>
              </div>

              {/* Email */}
              <div className="mb-5">
                <FieldLabel htmlFor="reg-email">Email Address</FieldLabel>
                <input
                  id="reg-email" type="email" autoComplete="email" placeholder="jane@example.com"
                  value={form.email} onChange={e => setField("email", e.target.value)}
                  aria-required="true" aria-invalid={!!errors.email || undefined}
                  aria-describedby={errors.email ? "err-email" : undefined}
                  className={`wda-input${errors.email ? " invalid" : ""}`}
                />
                <FieldError id="err-email" msg={errors.email} />
              </div>

              {/* Phone */}
              <div className="mb-5">
                <FieldLabel htmlFor="reg-phone" optional>Phone Number</FieldLabel>
                <input
                  id="reg-phone" type="tel" autoComplete="tel" placeholder="(780) 000-0000"
                  value={form.phone} onChange={e => setField("phone", e.target.value)}
                  className="wda-input"
                />
              </div>

              {/* Pronouns */}
              <div className="mb-5">
                <FieldLabel htmlFor="reg-pronouns" optional>Pronouns</FieldLabel>
                <div className="relative">
                  <select
                    id="reg-pronouns"
                    value={form.pronouns}
                    onChange={e => { setField("pronouns", e.target.value); setField("customPronouns", ""); }}
                    className="wda-input pr-10 cursor-pointer"
                  >
                    <option value="">Pronouns (optional)</option>
                    {PRONOUNS_OPTIONS.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                  <Chevron />
                </div>
                {form.pronouns === "Prefer to self-describe" && (
                  <input
                    type="text" placeholder="Enter your pronouns" value={form.customPronouns}
                    onChange={e => setField("customPronouns", e.target.value)}
                    className="wda-input mt-2" autoFocus
                  />
                )}
              </div>
            </div>
          )}

          {/* ── Step 3: background ─────────────────────────────────────────── */}
          {step === 3 && (
            <div>
              {/* Dental background */}
              <div className="mb-5">
                <FieldLabel htmlFor="reg-dentalBackground">Previous Dental Background / Education</FieldLabel>
                <textarea
                  id="reg-dentalBackground" rows={3}
                  placeholder="Please briefly describe your dental background or education (e.g. dental assisting graduate, RDA, dental hygienist, etc.)"
                  value={form.dentalBackground} onChange={e => setField("dentalBackground", e.target.value)}
                  aria-required="true" aria-invalid={!!errors.dentalBackground || undefined}
                  aria-describedby={errors.dentalBackground ? "err-dentalBackground" : undefined}
                  className={`wda-input resize-none${errors.dentalBackground ? " invalid" : ""}`}
                />
                <FieldError id="err-dentalBackground" msg={errors.dentalBackground} />
              </div>

              {/* Dental office (outreach tracking) */}
              <div className="mb-5">
                <FieldLabel htmlFor="reg-office" optional>Which dental office do you work at?</FieldLabel>
                <OfficePicker id="reg-office" value={office} onChange={setOffice} />
                <p className="mt-1.5 text-xs" style={{ color: "rgba(43,48,58,0.45)" }}>
                  Start typing to find your office. If it isn&apos;t listed, just type its name.
                </p>
              </div>

              {/* Refer-a-friend (professional development only, not free events) */}
              {!isNationalBoard && !isFreeEvent && (
                <div className="mb-5">
                  <FieldLabel htmlFor="reg-referrerFirstName" optional>Who referred you?</FieldLabel>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      id="reg-referrerFirstName" type="text" autoComplete="off" maxLength={100}
                      placeholder="Their first name" aria-label="Referrer first name"
                      value={referrer.firstName} onChange={e => setReferrer(r => ({ ...r, firstName: e.target.value }))}
                      className="wda-input"
                    />
                    <input
                      id="reg-referrerLastName" type="text" autoComplete="off" maxLength={100}
                      placeholder="Their last name" aria-label="Referrer last name"
                      value={referrer.lastName} onChange={e => setReferrer(r => ({ ...r, lastName: e.target.value }))}
                      className="wda-input"
                    />
                    <input
                      id="reg-referrerEmail" type="email" autoComplete="off" maxLength={200}
                      placeholder="Their email (optional)" aria-label="Referrer email"
                      value={referrer.email} onChange={e => setReferrer(r => ({ ...r, email: e.target.value }))}
                      className="wda-input sm:col-span-2"
                    />
                  </div>
                  <p className="mt-1.5 text-xs" style={{ color: "rgba(43,48,58,0.45)" }}>
                    If a friend sent you our way, add their name. Add their email too and we&apos;ll email them 25% off (up to $100) their next event or course as a thank you.
                  </p>
                </div>
              )}

              {/* CADA number */}
              <div className="mb-5">
                <FieldLabel htmlFor="reg-cadaNumber" optional>
                  CADA Membership Number{" "}
                  {SHOW_NDAEB_CONTENT && (
                  <span className="font-normal" style={{ color: "rgba(43,48,58,0.38)", fontSize: "0.65rem" }}>
                    (not needed for National Board Guided Practice Workshop)
                  </span>
                  )}
                </FieldLabel>
                <input
                  id="reg-cadaNumber" type="text" placeholder="e.g. RDA12345"
                  value={form.cadaNumber} onChange={e => setField("cadaNumber", e.target.value)}
                  className="wda-input"
                />
                <p className="mt-1.5 text-xs" style={{ color: "rgba(43,48,58,0.45)" }}>
                  If you are a CADA member, enter your membership number to have it included on your certificate of attendance.
                </p>
              </div>

              {/* Dietary restrictions — in-person + food only */}
              {form.workshopDateId && selectedDateObj?.includesFood && deliveryMethod === "in-person" && (
                <div className="mb-5">
                  <FieldLabel htmlFor="reg-dietaryRestrictions" optional>
                    Dietary Restrictions or Food Allergies
                  </FieldLabel>
                  <textarea
                    id="reg-dietaryRestrictions"
                    rows={2}
                    placeholder="e.g. vegetarian, gluten-free, nut allergy (optional)"
                    value={form.dietaryRestrictions}
                    onChange={e => setField("dietaryRestrictions", e.target.value)}
                    className="wda-input resize-none"
                  />
                </div>
              )}
            </div>
          )}

          {/* ── Step 4: review, consents, code ─────────────────────────────── */}
          {step === 4 && (
            <div>
              {/* Summary */}
              <div className="rounded-xl mb-6 divide-y" style={{ border: "1.5px solid rgba(30,53,96,0.09)", backgroundColor: "#F8FAFC" }}>
                {[
                  {
                    heading: isOnlineCourse ? "Course" : "Event",
                    goTo: 1,
                    lines: [
                      offeringTitle,
                      isOnlineCourse
                        ? `Online, self-paced · ${selectedCourseObj?.accessDurationDays ?? 365} days access`
                        : isBundle
                          ? `${series!.bundleLabel}: ${[...availableDates].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()).map(d => formatLong(d.date)).join("; ")}`
                        : selectedDateObj ? formatLong(selectedDateObj.date) : "Date to be confirmed by email",
                      !isOnlineCourse && offeringVirtualOnly
                        ? "Online (Microsoft Teams)"
                        : !isOnlineCourse && selectedDateObj?.hasVirtualOption ? (deliveryMethod === "virtual" ? "Virtual" : "In-person") : "",
                      codeDiscount > 0
                        ? `$${currentPrice} CAD − $${codeDiscount.toFixed(2)} (${giftCertInfo?.groupPercentOff ? `group code ${giftCode.trim().toUpperCase()}, ${giftCertInfo.groupPercentOff}% off` : giftCertInfo?.percentOff ? `referral code, ${giftCertInfo.percentOff}% off` : "gift certificate"}) = $${Math.max(0, currentPrice - codeDiscount).toFixed(2)} CAD`
                        : isFreeEvent ? "Free" : `$${currentPrice} CAD`,
                      usePlan ? planSummary : "",
                    ],
                  },
                  {
                    heading: "Your Information",
                    goTo: 2,
                    lines: [
                      `${form.firstName} ${form.lastName}`.trim(),
                      form.email,
                      form.phone,
                    ],
                  },
                  {
                    heading: "Background",
                    goTo: 3,
                    lines: [
                      form.dentalBackground,
                      form.cadaNumber ? `CADA #${form.cadaNumber}` : "",
                    ],
                  },
                ].map(section => (
                  <div key={section.heading} className="px-4 py-3.5 flex items-start justify-between gap-4" style={{ borderColor: "rgba(30,53,96,0.08)" }}>
                    <div className="min-w-0">
                      <p className="text-xs font-bold mb-1 uppercase tracking-[0.12em]" style={{ color: "rgba(30,53,96,0.4)", fontFamily: "var(--font-montserrat), sans-serif" }}>{section.heading}</p>
                      {section.lines.filter(Boolean).map((line, i) => (
                        <p key={i} className={`text-sm break-words ${i === 0 ? "font-semibold" : ""}`} style={{ color: i === 0 ? "#1E3560" : "rgba(43,48,58,0.7)" }}>
                          {line}
                        </p>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setStep(section.goTo)}
                      className="text-xs font-semibold underline shrink-0"
                      style={{ color: "#378ADD" }}
                    >
                      Edit
                    </button>
                  </div>
                ))}
              </div>

              {/* National Board eligibility */}
              {form.workshop && isNationalBoard && (
                <div className="mb-5 p-4 rounded-lg" style={{ backgroundColor: "rgba(55,138,221,0.08)", border: "1.5px solid rgba(55,138,221,0.3)" }}>
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox" checked={eligibilityConfirmed}
                      onChange={e => setEligibilityConfirmed(e.target.checked)}
                      className="mt-1 shrink-0"
                    />
                    <span className="text-sm" style={{ color: "#1E3560" }}>
                      I confirm that I meet the eligibility requirements set by the NDAEB to register for the NDAEB Clinical Practice Evaluation (CPE).{" "}
                      <a href="https://ndaeb.ca/graduates-of-non-registered-programs/eligibility-application-for-graduates-of-non-registered-programs/" target="_blank" rel="noopener noreferrer" style={{ color: "#378ADD" }}>
                        View eligibility requirements
                      </a>.
                    </span>
                  </label>
                  {errors.eligibility && (
                    <p className="mt-2 text-xs font-medium" style={{ color: "#dc2626" }}>{errors.eligibility}</p>
                  )}
                </div>
              )}

              {/* Media consent */}
              <label className="flex items-start gap-3 cursor-pointer mb-4">
                <input
                  type="checkbox" checked={form.mediaConsent}
                  onChange={e => setField("mediaConsent", e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-gray-300 accent-[#E67E22] cursor-pointer"
                />
                <span className="text-sm" style={{ color: "rgba(43,48,58,0.65)" }}>
                  I consent to WDA&apos;s media policy. Western Dental Academy may use photographs or video
                  recordings taken during events for promotional, educational, and social media purposes.{" "}
                  <span style={{ color: "rgba(43,48,58,0.45)" }}>(Optional)</span>
                </span>
              </label>

              {/* Feedback share consent */}
              <label className="flex items-start gap-3 cursor-pointer mb-4">
                <input
                  type="checkbox" checked={form.feedbackShareConsent}
                  onChange={e => setField("feedbackShareConsent", e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-gray-300 accent-[#E67E22] cursor-pointer"
                />
                <span className="text-sm" style={{ color: "rgba(43,48,58,0.65)" }}>
                  I consent to my feedback being shared publicly (e.g. on the WDA website or social media),
                  without personal identifiers.{" "}
                  <span style={{ color: "rgba(43,48,58,0.45)" }}>(Optional)</span>
                </span>
              </label>

              {/* Newsletter opt-in */}
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.newsletterOptIn}
                  onChange={e => setField("newsletterOptIn", e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-gray-300 accent-[#E67E22] cursor-pointer"
                />
                <span className="text-sm" style={{ color: "rgba(43,48,58,0.65)" }}>
                  I would like to receive updates about upcoming events, courses, and professional development
                  opportunities from Western Dental Academy.{" "}
                  <span style={{ color: "rgba(43,48,58,0.45)" }}>(Optional)</span>
                </span>
              </label>

              {/* Pay in 3: only for online courses that offer it */}
              {planAvailable && planChargeCents > 0 && (
                <fieldset className="mt-6 pt-5 border-t" style={{ borderColor: "rgba(30,53,96,0.08)" }}>
                  <legend className="block text-xs font-semibold mb-2" style={{ color: "#1E3560" }}>Payment</legend>
                  {[
                    { value: false, title: `Pay in full today: ${fmtCents(planChargeCents)} CAD`, note: "" },
                    { value: true, title: `Pay in ${PLAN_INSTALMENTS}: ${fmtCents(planAmounts[0])} today`, note: `Then ${fmtCents(planAmounts[1])} in ${PLAN_INTERVAL_DAYS} days and ${fmtCents(planAmounts[2])} in ${PLAN_INTERVAL_DAYS * 2} days. We email you a payment link a few days before each one. Your online course opens with your first payment; the in-person practical and your Certificate of Completion are available once all payments are made.` },
                  ].map(opt => (
                    <label
                      key={String(opt.value)}
                      className="flex items-start gap-3 rounded-lg px-3 py-2.5 mb-2 cursor-pointer"
                      style={{ border: `1.5px solid ${payInThree === opt.value ? "#378ADD" : "rgba(30,53,96,0.12)"}`, backgroundColor: payInThree === opt.value ? "rgba(55,138,221,0.05)" : "#ffffff" }}
                    >
                      <input
                        type="radio"
                        name="payment-option"
                        checked={payInThree === opt.value}
                        onChange={() => setPayInThree(opt.value)}
                        className="mt-1"
                      />
                      <span>
                        <span className="block text-sm font-semibold" style={{ color: "#1E3560" }}>{opt.title}</span>
                        {opt.note && <span className="block text-xs mt-0.5" style={{ color: "rgba(43,48,58,0.6)" }}>{opt.note}</span>}
                      </span>
                    </label>
                  ))}
                </fieldset>
              )}

              {/* Redeem code: gift certificate or referral code, on any course or event (not free events) */}
              {!isFreeEvent && (
              <div className="mt-6 pt-5 border-t" style={{ borderColor: "rgba(30,53,96,0.08)" }}>
              <label htmlFor="gc-code" className="block text-xs font-semibold mb-1.5" style={{ color: "#1E3560" }}>
                Redeem Code{" "}
                <span className="ml-1 font-normal" style={{ color: "rgba(43,48,58,0.4)" }}>(optional)</span>
              </label>
              <input
                id="gc-code"
                type="text"
                value={giftCode}
                onChange={e => { setGiftCode(e.target.value); setGiftCodeError(""); setGiftCertInfo(null); }}
                onBlur={async () => {
                  const v = giftCode.trim().toUpperCase();
                  if (!v) return;
                  // Gift/referral codes look like WDA-XXXX-XXXX; office group codes are letters and numbers (e.g. PARKDENTAL15)
                  if (!/^WDA-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(v) && !/^[A-Z0-9]{4,24}$/.test(v)) {
                    setGiftCodeError("Please check the code. Gift and referral codes look like WDA-XXXX-XXXX.");
                    return;
                  }
                  setGiftCodeValidating(true);
                  setGiftCodeError("");
                  setGiftCertInfo(null);
                  try {
                    const params = new URLSearchParams({ code: v });
                    if (isOnlineCourse && selectedCourseObj) params.set("courseId", selectedCourseObj._id);
                    const res = await fetch(`/api/gift-certificates/validate?${params}`);
                    const data = await res.json();
                    if (!res.ok) { setGiftCodeError(data.error ?? "Invalid code."); return; }
                    setGiftCertInfo({ amount: data.amount, remainingBalance: data.remainingBalance, percentOff: data.percentOff, groupPercentOff: data.groupPercentOff, officeName: data.officeName });
                    setCodeCheckedFor(isOnlineCourse && selectedCourseObj ? selectedCourseObj._id : "");
                  } catch {
                    setGiftCodeError("Could not check this code. Please try again.");
                  } finally {
                    setGiftCodeValidating(false);
                  }
                }}
                placeholder="WDA-XXXX-XXXX"
                autoCapitalize="characters"
                className="w-full rounded-lg px-3 py-2.5 text-sm border focus:outline-none focus:ring-2 focus:ring-blue-300 font-mono"
                style={{ borderColor: giftCertInfo ? "rgba(22,163,74,0.5)" : "rgba(30,53,96,0.2)", color: "#2B303A", backgroundColor: "#F4F7F9" }}
              />
              {giftCodeValidating && <p className="mt-1 text-xs" style={{ color: "rgba(43,48,58,0.45)" }}>Validating…</p>}
              {giftCodeError && <p className="mt-1 text-xs" style={{ color: "#dc2626" }}>{giftCodeError}</p>}
              {giftCertInfo?.percentOff && (() => {
                const price = currentPrice;
                const off = Math.min(Math.round(price * giftCertInfo.percentOff) / 100, REFERRAL_MAX_DISCOUNT);
                return (
                  <div className="mt-2 rounded-lg px-3 py-2.5 text-xs" style={{ backgroundColor: "rgba(22,163,74,0.07)", border: "1px solid rgba(22,163,74,0.25)" }}>
                    <p className="font-semibold" style={{ color: "#16a34a" }}>
                      ✓ Referral code valid — {giftCertInfo.percentOff}% off{price ? ` (−$${off.toFixed(2)})` : ""}
                    </p>
                  </div>
                );
              })()}
              {groupCodeStale && (
                <p className="mt-1 text-xs" style={{ color: "#E67E22" }}>
                  You changed the course. Click into the Redeem Code box and out again to re-check your group code.
                </p>
              )}
              {giftCertInfo?.groupPercentOff && !groupCodeStale && (
                <div className="mt-2 rounded-lg px-3 py-2.5 text-xs" style={{ backgroundColor: "rgba(22,163,74,0.07)", border: "1px solid rgba(22,163,74,0.25)" }}>
                  <p className="font-semibold" style={{ color: "#16a34a" }}>
                    ✓ Group code valid{giftCertInfo.officeName ? ` (${giftCertInfo.officeName})` : ""}: {giftCertInfo.groupPercentOff}% off the course price{currentPrice ? ` (−$${codeDiscount.toFixed(2)})` : ""}
                  </p>
                </div>
              )}
              {giftCertInfo && !giftCertInfo.percentOff && !giftCertInfo.groupPercentOff && (() => {
                const applied = Math.min(giftCertInfo.remainingBalance, currentPrice);
                const remainingAfter = giftCertInfo.remainingBalance - applied;
                return (
                  <div className="mt-2 rounded-lg px-3 py-2.5 text-xs" style={{ backgroundColor: "rgba(22,163,74,0.07)", border: "1px solid rgba(22,163,74,0.25)" }}>
                    <p className="font-semibold mb-1" style={{ color: "#16a34a" }}>
                      ✓ Gift certificate valid — ${giftCertInfo.remainingBalance} available
                    </p>
                    <p style={{ color: "#15803d" }}>−${applied} applied to this registration</p>
                    {remainingAfter > 0 && (
                      <p className="mt-0.5" style={{ color: "#E67E22" }}>
                        (${remainingAfter} remaining on certificate after this purchase)
                      </p>
                    )}
                  </div>
                );
              })()}
              <p className="mt-1 text-xs" style={{ color: "rgba(43,48,58,0.45)" }}>
                Gift certificate, referral code or office group code. One code per registration.{" "}
                <a href="/gift-certificates" className="underline" style={{ color: "#378ADD" }}>Purchase a gift certificate →</a>
              </p>
              </div>
              )}
            </div>
          )}

          {/* Capacity error */}
          {capacityError && (
            <div className="rounded-lg px-4 py-3 text-sm" style={{ backgroundColor: "rgba(220,38,38,0.06)", border: "1px solid rgba(220,38,38,0.2)", color: "#dc2626" }} role="alert">
              {capacityError}
            </div>
          )}

          {/* Waitlist prompt */}
          {showWaitlist && step >= 2 && (
            <div className="rounded-xl p-4" style={{ backgroundColor: "rgba(230,126,34,0.06)", border: "1.5px solid rgba(230,126,34,0.25)" }}>
              <p className="text-sm font-semibold mb-1" style={{ color: "#92400e" }}>
                This workshop date is currently full.
              </p>
              <p className="text-sm mb-4" style={{ color: "rgba(146,64,14,0.75)" }}>
                Would you like to join the waitlist? We&apos;ll notify you if a spot opens up.
              </p>
              {waitlistError && (
                <p className="mb-3 text-xs font-medium" style={{ color: "#dc2626" }}>{waitlistError}</p>
              )}
              <div className="flex gap-3 flex-wrap">
                <button
                  type="button" onClick={handleWaitlist} disabled={waitlistSubmitting}
                  className="rounded-lg px-5 py-2.5 text-sm font-bold text-white transition-colors disabled:opacity-70"
                  style={{ backgroundColor: "#E67E22" }}
                >
                  {waitlistSubmitting ? <span className="flex items-center gap-2"><Spinner />Adding…</span> : "Join Waitlist"}
                </button>
                <button
                  type="button"
                  onClick={() => { setField("workshopDateId", ""); setWaitlistMode(false); setStep(1); }}
                  className="rounded-lg px-5 py-2.5 text-sm font-semibold border transition-colors hover:border-[#1E3560] hover:text-[#1E3560]"
                  style={{ borderColor: "rgba(30,53,96,0.2)", color: "rgba(30,53,96,0.55)" }}
                >
                  Select a Different Date
                </button>
              </div>
            </div>
          )}

          {waitlistSuccess && (
            <div className="rounded-xl px-5 py-4 flex items-start gap-3" style={{ backgroundColor: "rgba(34,197,94,0.07)", border: "1.5px solid rgba(34,197,94,0.25)" }} role="status">
              <svg viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth={2.5} className="w-5 h-5 shrink-0 mt-0.5" aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <div>
                <p className="text-sm font-bold" style={{ color: "#15803d" }}>You&apos;re on the waitlist!</p>
                <p className="text-sm" style={{ color: "rgba(21,128,61,0.8)" }}>
                  We&apos;ll reach out to <span className="font-semibold">{form.email}</span> if a spot opens up.
                </p>
              </div>
            </div>
          )}

          {/* Checkout error */}
          {checkoutError && (
            <div className="rounded-lg px-4 py-3 text-sm" style={{ backgroundColor: "rgba(220,38,38,0.06)", border: "1px solid rgba(220,38,38,0.2)", color: "#dc2626" }} role="alert">
              {checkoutError}
            </div>
          )}

          {/* ── Navigation ──────────────────────────────────────────────────── */}
          {!(showWaitlist && step >= 2) && !waitlistSuccess && (
            <div className="pt-4 border-t" style={{ borderColor: "rgba(30,53,96,0.08)" }}>
              <div className="flex gap-3">
                {step > 1 && (
                  <button
                    type="button"
                    onClick={goBack}
                    disabled={redirecting}
                    className="rounded-xl px-5 py-3.5 text-sm font-semibold border transition-colors hover:border-[#1E3560] hover:text-[#1E3560] disabled:opacity-60"
                    style={{ borderColor: "rgba(30,53,96,0.2)", color: "rgba(30,53,96,0.65)" }}
                  >
                    ← Back
                  </button>
                )}
                {step < STEPS.length ? (
                  <button
                    type="button"
                    onClick={goNext}
                    disabled={checkingCapacity}
                    className="flex-1 flex items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-bold text-white transition-colors disabled:opacity-70"
                    style={{ backgroundColor: "#1E3560" }}
                    aria-busy={checkingCapacity}
                  >
                    {checkingCapacity ? <><Spinner />Checking availability…</> : "Next →"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleRegister}
                    disabled={redirecting || checkingCapacity}
                    className="flex-1 flex items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-bold text-white transition-colors disabled:opacity-70"
                    style={{ backgroundColor: "#E67E22" }}
                    aria-busy={redirecting || checkingCapacity}
                  >
                    {redirecting ? (
                      <><Spinner />{isFreeEvent ? "Registering…" : "Redirecting to checkout…"}</>
                    ) : checkingCapacity ? (
                      <><Spinner />Checking availability…</>
                    ) : (
                      <>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4 shrink-0" aria-hidden>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
                        </svg>
                        Register Now →
                      </>
                    )}
                  </button>
                )}
              </div>
              {step === STEPS.length && (
                <p className="mt-3 text-[10px] text-center" style={{ color: "rgba(43,48,58,0.4)" }}>
                  {isFreeEvent
                    ? "Free event, no payment needed. A confirmation email will be sent to you right away."
                    : "Secure online card checkout. A confirmation email will be sent to you after payment."}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function WorkshopRegisterForm() {
  return (
    <Suspense fallback={null}>
      <WorkshopRegisterFormInner />
    </Suspense>
  );
}
