import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
})

// 5 requests per 10 minutes per IP
export const applyRatelimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, '10 m'),
  prefix: 'wda:apply',
})

// 3 requests per 10 minutes per IP
export const subscribeRatelimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(3, '10 m'),
  prefix: 'wda:subscribe',
})

// 5 requests per 10 minutes per IP
export const tutoringRatelimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, '10 m'),
  prefix: 'wda:tutoring',
})


// Checks a rate limit but never blocks a real visitor if Redis is down or
// unreachable: the request is allowed and the error is logged.
export async function allowRequest(limiter: Ratelimit, key: string): Promise<boolean> {
  try {
    const { success } = await limiter.limit(key)
    return success
  } catch (err) {
    console.error('Rate limit unavailable, allowing request:', err)
    return true
  }
}
