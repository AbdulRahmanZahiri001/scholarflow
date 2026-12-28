/**
 * Checks the sign-up form on the server. Every field has a type and a length
 * limit, so bad input gets a clear 400 instead of a crash or an oversized row.
 */

export interface SignupInput {
  email: string
  password: string
  name: string
  studentId: string | null
  university: string | null
  major: string | null
  year: string | null
  semester: string | null
  goals: string[]
}

type Result = { ok: true; value: SignupInput } | { ok: false; error: string }

const OPTIONAL_LIMITS = { studentId: 40, university: 150, major: 100, year: 30, semester: 50 } as const
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
// Supabase stores passwords with bcrypt, which reads only the first 72 bytes
const MAX_PASSWORD_BYTES = 72

function optionalText(value: unknown, limit: number, label: string): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null) return { ok: true, value: null }
  if (typeof value !== 'string') return { ok: false, error: `${label} must be text.` }
  const trimmed = value.trim()
  if (trimmed.length > limit) return { ok: false, error: `${label} can be at most ${limit} characters.` }
  return { ok: true, value: trimmed || null }
}

export function validateSignup(body: unknown): Result {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'Send the sign-up form as JSON.' }
  const input = body as Record<string, unknown>

  if (typeof input.email !== 'string' || typeof input.password !== 'string' || typeof input.name !== 'string') {
    return { ok: false, error: 'Email, password and name are required' }
  }
  const email = input.email.trim().toLowerCase()
  const name = input.name.trim()
  if (!email || !input.password || !name) return { ok: false, error: 'Email, password and name are required' }
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) return { ok: false, error: 'Enter a valid email address.' }
  if (name.length > 100) return { ok: false, error: 'Name can be at most 100 characters.' }
  if (input.password.length < 8) return { ok: false, error: 'Use a password with at least 8 characters.' }
  if (new TextEncoder().encode(input.password).length > MAX_PASSWORD_BYTES) {
    return { ok: false, error: 'Use a password of at most 72 characters.' }
  }

  const labels: Record<keyof typeof OPTIONAL_LIMITS, string> = {
    studentId: 'Student ID', university: 'University', major: 'Major', year: 'Year', semester: 'Semester',
  }
  const optional = {} as Record<keyof typeof OPTIONAL_LIMITS, string | null>
  for (const key of Object.keys(OPTIONAL_LIMITS) as Array<keyof typeof OPTIONAL_LIMITS>) {
    const result = optionalText(input[key], OPTIONAL_LIMITS[key], labels[key])
    if (!result.ok) return result
    optional[key] = result.value
  }

  let goals: string[] = []
  if (input.goals !== undefined && input.goals !== null) {
    if (!Array.isArray(input.goals) || input.goals.some((goal) => typeof goal !== 'string')) {
      return { ok: false, error: 'Goals must be a list of text.' }
    }
    goals = (input.goals as string[]).map((goal) => goal.trim()).filter(Boolean)
    if (goals.length > 10 || goals.some((goal) => goal.length > 100)) {
      return { ok: false, error: 'Choose at most 10 goals.' }
    }
  }

  return { ok: true, value: { email, password: input.password, name, ...optional, goals } }
}
