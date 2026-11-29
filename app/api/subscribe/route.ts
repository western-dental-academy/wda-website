import { NextRequest } from 'next/server'
import { createClient } from '@sanity/client'
import { allowRequest, subscribeRatelimit } from '@/lib/ratelimit'
import { sendWelcomeEmail } from '@/lib/newsletter/send'

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
  dataset: process.env.NEXT_PUBLIC_SANITY_DATASET!,
  token: process.env.SANITY_API_TOKEN!,
  apiVersion: '2024-01-01',
  useCdn: false,
})

export async function POST(req: NextRequest) {
  
  
  // Rate limiting
  const ip = req.headers.get('x-forwarded-for') ?? '127.0.0.1'
  if (!(await allowRequest(subscribeRatelimit, ip))) {
    return Response.json(
      { error: 'Too many requests. Please try again in a few minutes.' },
      { status: 429 }
    )
  }
  
  try {
    const { email } = await req.json()

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return Response.json({ error: 'Valid email required' }, { status: 400 })
    }

    // Check if already subscribed
    const existing = await client.fetch(
      `*[_type == "subscriber" && !(_id in path("drafts.**")) && lower(email) == lower($email)][0]{ _id, active }`,
      { email }
    )

    if (existing) {
      // Someone who unsubscribed and signs up again is opted back in
      if (existing.active === false) {
        await client.patch(existing._id).set({ active: true, subscribedAt: new Date().toISOString() }).unset(['unsubscribedAt']).commit()
      }
      return Response.json({ success: true, alreadySubscribed: existing.active !== false, message: 'Already subscribed' })
    }

    await client.create({
      _type: 'subscriber',
      email,
      subscribedAt: new Date().toISOString(),
      source: 'website',
      active: true,
    })

    // Welcome email (never blocks the signup if it fails)
    await sendWelcomeEmail(email)

    return Response.json({ success: true, message: 'Subscribed successfully' })
  } catch (error) {
    console.error('Subscribe error:', error)
    return Response.json({ error: 'Sorry, we could not subscribe you right now. Please try again, or email info@westerndentalacademy.com.' }, { status: 500 })
  }
}