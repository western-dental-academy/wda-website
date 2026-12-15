import { NextRequest } from 'next/server'
import { isReferralExcluded, referralDiscountCents } from '@/lib/giftCertificates'
import { cleanReferrerEmail } from '@/lib/referrals'
import { findGroupCode } from '@/lib/groupCodes'
import { createClient } from '@sanity/client'
import { createCheckout, type CheckoutLineItem } from '@/lib/payments/checkout'
import { SHOW_NDAEB_CONTENT, NDAEB_WORKSHOP_NAME } from '@/lib/featureFlags'
import { applySeriesBundles, BEYOND_THE_CLINIC, WORKSHOP_SERIES } from '@/lib/workshops/series'

interface CartItemPayload {
  id: string
  firstName: string
  lastName: string
  email: string
  phone?: string
  workshopDateId: string
  workshopName: string
  workshopDate: string
  workshopDateISO: string
  workshopDateFormatted: string
  price: number
  dentalBackground: string
  cadaNumber?: string
  pronouns?: string
  mediaConsent?: boolean
  feedbackShareConsent?: boolean
  newsletterOptIn?: boolean
  officeId?: string
  officeOther?: string
  referredByFirstName?: string
  referredByLastName?: string
  referredByEmail?: string
  isPrimary: boolean
  deliveryMethod: 'in-person' | 'virtual'
  dietaryRestrictions?: string
}

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
  dataset: process.env.NEXT_PUBLIC_SANITY_DATASET!,
  token: process.env.SANITY_API_TOKEN!,
  apiVersion: '2024-01-01',
  useCdn: false,
})

// Base prices (must match WORKSHOP_PRICES in components/WorkshopRegisterForm.tsx).
// The cart sends a price per item, but the server sets the real one.
const WORKSHOP_PRICES: Record<string, number> = {
  'Ergonomics in Healthcare: Hands, Feet, and Spine': 40,
  'Ergonomics in Healthcare: Hips and Hamstrings': 40,
  'Ergonomics in Healthcare: Neck and Shoulders': 40,
  'National Board Guided Practice Workshop': 750,
  'Renewal Wellness': 129,
  [BEYOND_THE_CLINIC]: WORKSHOP_SERIES[BEYOND_THE_CLINIC].sessionPrice,
}

export async function POST(req: NextRequest) {
  try {
    let body: unknown
    try {
      body = await req.json()
    } catch {
      return Response.json({ error: 'Invalid JSON' }, { status: 400 })
    }

    const { items, giftCode } = body as { items?: CartItemPayload[]; giftCode?: string }
    if (!items?.length) {
      return Response.json({ error: 'Cart is empty' }, { status: 400 })
    }

    // Validate each item
    for (const item of items) {
      if (!item.firstName?.trim()) return Response.json({ error: 'First name is required for all registrants' }, { status: 400 })
      if (!item.lastName?.trim())  return Response.json({ error: 'Last name is required for all registrants' }, { status: 400 })
      if (!item.email?.trim())     return Response.json({ error: 'Email is required for all registrants' }, { status: 400 })
      if (!item.workshopName)      return Response.json({ error: 'Workshop selection is required for all registrants' }, { status: 400 })
      if (!SHOW_NDAEB_CONTENT && item.workshopName === NDAEB_WORKSHOP_NAME) return Response.json({ error: 'This workshop is not currently open for registration.' }, { status: 400 })
    }

    // Online-only offerings (Teams webinars) are always virtual, whatever the browser sent
    const datedIds = [...new Set(items.map(i => i.workshopDateId).filter(Boolean))]
    if (datedIds.length) {
      const virtualOnlyIds = new Set(await client.fetch<string[]>(
        `*[_type == "workshopDate" && _id in $ids && offering->virtualOnly == true]._id`,
        { ids: datedIds },
      ))
      for (const item of items) {
        if (virtualOnlyIds.has(item.workshopDateId)) {
          item.deliveryMethod = 'virtual'
          item.dietaryRestrictions = undefined
        }
      }
    }

    // Duplicate registration check — block same email + same workshopDateId
    const duplicates: Array<{ firstName: string; lastName: string; email: string; workshopDateId: string }> = []
    for (const item of items) {
      if (!item.workshopDateId || !item.email?.trim()) continue
      const existing = await client.fetch<{ _id: string } | null>(
        `*[_type == "workshopRegistration" && !(_id in path("drafts.**")) && email == $email && workshopDateId == $workshopDateId && stripePaymentStatus == "paid"][0]{ _id }`,
        { email: item.email.trim(), workshopDateId: item.workshopDateId },
      )
      if (existing) {
        duplicates.push({
          firstName: item.firstName,
          lastName: item.lastName,
          email: item.email.trim(),
          workshopDateId: item.workshopDateId,
        })
      }
    }
    if (duplicates.length > 0) {
      const message = duplicates.length === 1
        ? `A registration already exists for ${duplicates[0].firstName} ${duplicates[0].lastName} (${duplicates[0].email}) for this event date. Please remove them from your cart or choose a different date.`
        : `Registrations already exist for: ${duplicates.map(d => `${d.firstName} ${d.lastName} (${d.email})`).join('; ')}. Please remove them from your cart or choose a different date.`
      return Response.json({ error: 'duplicate', message, duplicates }, { status: 409 })
    }

    // Server-side capacity check per unique workshopDateId (in-person only)
    const dateGroups = new Map<string, CartItemPayload[]>()
    for (const item of items) {
      if (!item.workshopDateId) continue
      if (item.deliveryMethod === 'virtual') continue // virtual = unlimited
      const group = dateGroups.get(item.workshopDateId) ?? []
      group.push(item)
      dateGroups.set(item.workshopDateId, group)
    }

    for (const [workshopDateId, dateItems] of dateGroups) {
      const [dateDoc, registeredCount] = await Promise.all([
        client.fetch<{ capacity: number } | null>(
          `*[_type == "workshopDate" && _id == "${workshopDateId}"][0]{ "capacity": offering->capacity }`,
        ),
        client.fetch<number>(
          `count(*[_type == "workshopRegistration" && !(_id in path("drafts.**")) && workshopDateId == "${workshopDateId}" && stripePaymentStatus == "paid" && (deliveryMethod == "in-person" || !defined(deliveryMethod))])`,
        ),
      ])
      const capacity = dateDoc?.capacity ?? 20
      const available = capacity - registeredCount
      if (dateItems.length > available) {
        const workshopName = dateItems[0].workshopName
        return Response.json({
          error: `Not enough spots available for "${workshopName}". Only ${Math.max(0, available)} spot(s) remaining.`,
        }, { status: 400 })
      }
    }

    // Only keep office ids that exist (picked from the outreach office list)
    const requestedOfficeIds = [...new Set(items.map(i => i.officeId).filter((id): id is string => !!id))]
    const validOfficeIds = new Set<string>(
      requestedOfficeIds.length
        ? await client.fetch<string[]>(
            `*[_type == "dentalOffice" && !(_id in path("drafts.**")) && _id in $ids]._id`,
            { ids: requestedOfficeIds },
          )
        : [],
    )

    // Server-side prices: base price by workshop, virtual price from the offering
    const virtualDateIds = [...new Set(items.filter(i => i.deliveryMethod === 'virtual' && i.workshopDateId).map(i => i.workshopDateId))]
    const virtualPrices = new Map<string, number | null>(
      virtualDateIds.length
        ? (await client.fetch<{ _id: string; virtualPrice: number | null }[]>(
            `*[_type == "workshopDate" && _id in $ids]{ _id, "virtualPrice": offering->virtualPrice }`,
            { ids: virtualDateIds },
          )).map(d => [d._id, d.virtualPrice])
        : [],
    )
    for (const item of items) {
      const vp = item.deliveryMethod === 'virtual' && item.workshopDateId ? virtualPrices.get(item.workshopDateId) : null
      const serverPrice = vp != null ? vp : WORKSHOP_PRICES[item.workshopName]
      if (serverPrice == null) {
        return Response.json({ error: `Unknown workshop: ${item.workshopName}` }, { status: 400 })
      }
      if (item.price !== serverPrice) {
        console.warn(`Workshop price mismatch for ${item.workshopName}: cart ${item.price}, server ${serverPrice}`)
      }
      item.price = serverPrice
    }
    // Series bundles (e.g. all 3 Beyond the Clinic sessions for $60)
    const bundles = applySeriesBundles(items)

    // Create Sanity registrations (unpaid)
    const now = new Date().toISOString()
    const registrationIds: string[] = []

    for (const item of items) {
      const doc = await client.create({
        _type: 'workshopRegistration',
        firstName: item.firstName.trim(),
        lastName: item.lastName.trim(),
        pronouns: item.pronouns?.trim() || undefined,
        email: item.email.trim(),
        phone: item.phone?.trim() || undefined,
        workshop: item.workshopName,
        preferredDate: item.workshopDateFormatted || 'Contact us for available dates',
        workshopDateId: item.workshopDateId || undefined,
        cadaNumber: item.cadaNumber?.trim() || undefined,
        dentalBackground: item.dentalBackground?.trim() || undefined,
        mediaConsent: item.mediaConsent === true,
        feedbackShareConsent: item.feedbackShareConsent === true,
        newsletterOptIn: item.newsletterOptIn === true,
        deliveryMethod: item.deliveryMethod,
        price: item.price,
        dietaryRestrictions: item.dietaryRestrictions?.trim() || undefined,
        ...(item.officeId && validOfficeIds.has(item.officeId)
          ? { office: { _type: 'reference', _ref: item.officeId }, officeSource: 'self-reported' }
          : {}),
        officeOther: item.officeOther?.trim().slice(0, 200) || undefined,
        referredByFirstName: item.referredByFirstName?.trim().slice(0, 100) || undefined,
        referredByLastName: item.referredByLastName?.trim().slice(0, 100) || undefined,
        referredByEmail: cleanReferrerEmail(item.referredByEmail),
        stripePaymentStatus: 'unpaid',
        registeredAt: now,
      } as { _type: string; [key: string]: unknown })

      registrationIds.push(doc._id)
    }

    // Pricing
    const subtotalCents = items.reduce((sum, item) => sum + Math.round(item.price * 100), 0)
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://westerndentalacademy.com'
    const idsParam = registrationIds.join(',')
    const primaryItem = items.find(i => i.isPrimary) ?? items[0]

    // Free events (e.g. a free Teams webinar, virtualPrice 0 in Sanity): nothing to
    // pay, so skip the payment page and codes, mark paid and confirm right away.
    if (subtotalCents === 0) {
      await Promise.all(
        registrationIds.map(id =>
          client.patch(id).set({ stripePaymentStatus: 'paid', paymentProvider: 'free' }).commit()
        )
      )
      return Response.json({
        free: true,
        successUrl: `${siteUrl}/register/success?ids=${idsParam}&free=1`,
      })
    }

    // Gift certificate validation
    let giftDiscountCents = 0
    let validatedGiftCode: string | undefined
    let validatedCertId: string | undefined
    let availableBalanceCents = 0
    let referralPercent = 0

    if (giftCode?.trim()) {
      const normalised = giftCode.trim().toUpperCase()
      const cert = await client.fetch<{
        _id: string; status: string; amount: number; remainingBalance?: number; expiresAt: string; partialRedemptions?: unknown[]; percentOff?: number
      } | null>(
        `*[_type == "giftCertificate" && !(_id in path("drafts.**")) && code == $code][0]{
          _id, status, amount, remainingBalance, expiresAt, partialRedemptions, percentOff
        }`,
        { code: normalised }
      )

      if (!cert) {
        if (await findGroupCode(normalised)) {
          return Response.json({ error: 'Group codes can only be used for online courses.' }, { status: 400 })
        }
        return Response.json({ error: 'Gift certificate not found. Please check the code and try again.' }, { status: 400 })
      }
      if (cert.status === 'redeemed') return Response.json({ error: 'This gift certificate has already been redeemed.' }, { status: 400 })
      if (cert.status === 'expired') return Response.json({ error: 'This gift certificate has expired.' }, { status: 400 })
      if (cert.status !== 'active' && cert.status !== 'admin') return Response.json({ error: 'This gift certificate is not valid.' }, { status: 400 })
      if (new Date(cert.expiresAt) < new Date()) return Response.json({ error: 'This gift certificate has expired.' }, { status: 400 })

      if (cert.percentOff) {
        // Referral code: single-use % off the whole order, so nothing remains after use
        if (items.some(i => isReferralExcluded(i.workshopName))) {
          return Response.json({ error: 'Referral codes can’t be used for the National Board Guided Practice Workshop.' }, { status: 400 })
        }
        giftDiscountCents = referralDiscountCents(subtotalCents, cert.percentOff)
        availableBalanceCents = giftDiscountCents
        referralPercent = cert.percentOff
      } else {
        const availableBalance = cert.remainingBalance ?? cert.amount
        if (availableBalance <= 0) return Response.json({ error: 'This gift certificate has no remaining balance.' }, { status: 400 })

        availableBalanceCents = Math.round(availableBalance * 100)
        giftDiscountCents = Math.min(availableBalanceCents, subtotalCents)
      }
      validatedGiftCode = normalised
      validatedCertId = cert._id
    }

    // If gift cert covers full amount, mark registrations as paid immediately (no Stripe)
    if (giftDiscountCents >= subtotalCents && validatedGiftCode && validatedCertId) {
      await Promise.all(
        registrationIds.map(id =>
          client.patch(id).set({ stripePaymentStatus: 'paid' }).commit()
        )
      )

      // Update gift certificate balance + add partial redemption entry
      const discountDollars = giftDiscountCents / 100
      const newRemainingBalance = Math.max(0, (availableBalanceCents - giftDiscountCents) / 100)
      const now = new Date().toISOString()
      const workshopName = items.map(i => i.workshopName).filter((v, i, a) => a.indexOf(v) === i).join(', ')

      const currentCert = await client.fetch<{ partialRedemptions?: unknown[] } | null>(
        `*[_type == "giftCertificate" && _id == $id][0]{ partialRedemptions }`,
        { id: validatedCertId }
      )
      const currentRedemptions: unknown[] = currentCert?.partialRedemptions ?? []

      await client.patch(validatedCertId).set({
        remainingBalance: newRemainingBalance,
        status: newRemainingBalance === 0 ? 'redeemed' : 'active',
        ...(newRemainingBalance === 0 ? { redeemedAt: now, redeemedBy: primaryItem.email } : {}),
        partialRedemptions: [
          ...currentRedemptions,
          {
            _key: `free-${Date.now()}`,
            redeemedAt: now,
            redeemedBy: primaryItem.email,
            amountUsed: discountDollars,
            remainingAfter: newRemainingBalance,
            workshopName,
          },
        ],
      }).commit()

      return Response.json({
        free: true,
        successUrl: `${siteUrl}/register/success?ids=${idsParam}&gift_redeemed=1`,
      })
    }

    // Partial or no gift cert — go through Stripe
    const remainingCents = subtotalCents - giftDiscountCents

    // Build line items
    const lineItems: CheckoutLineItem[] = []

    if (giftDiscountCents > 0 && validatedGiftCode) {
      // Single line item for the discounted total
      lineItems.push({
        name: items.length === 1
          ? `${items[0].workshopName} — ${items[0].firstName} ${items[0].lastName}`
          : `Workshop Registration (${items.length} attendees)`,
        description: referralPercent
          ? `Referral code ${validatedGiftCode} applied (${referralPercent}% off, -$${giftDiscountCents / 100} CAD)`
          : `Gift certificate ${validatedGiftCode} applied (-$${giftDiscountCents / 100} CAD)`,
        amountCents: remainingCents,
      })
    } else {
      const bundledItems = new Set([...bundles.values()].flat())
      for (const group of bundles.values()) {
        const first = group[0]
        lineItems.push({
          name: `${first.workshopName} — ${WORKSHOP_SERIES[first.workshopName].bundleLabel} — ${first.firstName} ${first.lastName} (Virtual)`,
          description: 'Western Dental Academy — Workshop Registration',
          amountCents: group.reduce((sum, i) => sum + Math.round(i.price * 100), 0),
        })
      }
      items.filter(item => !bundledItems.has(item)).forEach(item => {
        lineItems.push({
          name: `${item.workshopName} — ${item.firstName} ${item.lastName} (${item.deliveryMethod === 'virtual' ? 'Virtual' : 'In-Person'})`,
          description: 'Western Dental Academy — Workshop Registration',
          amountCents: Math.round(item.price * 100),
        })
      })
    }

    const session = await createCheckout({
      flow: 'workshops',
      customerEmail: primaryItem.email,
      customer: { firstName: primaryItem.firstName, lastName: primaryItem.lastName, phone: primaryItem.phone },
      lineItems,
      successUrl: `${siteUrl}/register/success?session_id={SESSION}&ids=${idsParam}`,
      cancelUrl: `${siteUrl}/register?cancelled=1`,
      metadata: {
        registrationIds: idsParam,
        count: String(items.length),
        primaryEmail: primaryItem.email,
        ...(validatedGiftCode ? {
          giftCode: validatedGiftCode,
          giftDiscountDollars: String(giftDiscountCents / 100),
          giftNewRemainingBalance: String(Math.max(0, (availableBalanceCents - giftDiscountCents) / 100)),
        } : {}),
      },
    })

    // Store session ID on all registration records
    await Promise.all(
      registrationIds.map(id =>
        client.patch(id).set({ stripeSessionId: session.sessionId, paymentProvider: session.provider }).commit()
      )
    )

    return Response.json({ url: session.url })
  } catch (error) {
    console.error('Workshop checkout error:', error)
    return Response.json({ error: String(error) }, { status: 500 })
  }
}
