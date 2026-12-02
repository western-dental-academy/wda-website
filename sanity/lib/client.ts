import { createClient } from 'next-sanity'

import { apiVersion, dataset, projectId } from '../env'

export const client = createClient({
  projectId,
  dataset,
  apiVersion,
  useCdn: true, // Set to false if statically generating pages, using ISR or tag-based revalidation
  // The dataset is private (student data), so server-side reads need a token.
  // These env vars are not NEXT_PUBLIC_, so the token never reaches the browser.
  token: process.env.SANITY_API_TOKEN || process.env.SANITY_API_READ_TOKEN,
})
