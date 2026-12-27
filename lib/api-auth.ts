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

/** A signed-in student who still has AI requests left. */
export async function requireAiUser() {
  const access = await requireApiUser()
  if (!access.ok) return access

  const { data, error } = await access.client.rpc('use_ai_request')
  // A counting problem must not take AI away from everyone
  if (error) console.error('[ai-limit]', error.message)
  if (data === 'minute' || data === 'day') {
    const message = data === 'day'
      ? 'You have reached today\'s AI limit. It resets tomorrow.'
      : 'You are sending AI requests too fast. Please wait a minute.'
    return { ok: false as const, response: NextResponse.json({ error: message }, { status: 429 }) }
  }
  return access
}
