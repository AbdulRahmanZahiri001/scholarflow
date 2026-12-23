import 'server-only'

import { NextResponse } from 'next/server'
import { getAuthenticatedServerClient } from './server-clients'

export async function requireApiUser() {
  try {
    const { client, user } = await getAuthenticatedServerClient()
    if (!user) {
      return { ok: false as const, response: NextResponse.json({ error: 'Sign in to use this feature.' }, { status: 401 }) }
    }

    return { ok: true as const, client, user }
  } catch {
    return { ok: false as const, response: NextResponse.json({ error: 'Authentication service is unavailable.' }, { status: 503 }) }
  }
}
