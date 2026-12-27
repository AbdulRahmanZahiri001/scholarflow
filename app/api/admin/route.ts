import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

// ─── Layer 2: Server-side admin guard ─────────────────────────────────────────
// The page has a client-side guard; this independent server check ensures a
// direct API call from a non-admin is rejected before data is returned.

export async function GET(req: NextRequest) {
  const cookieStore = await cookies()

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return cookieStore.getAll() },
        setAll() {},                              // read-only in Route Handlers
      },
    }
  )

  // Must be authenticated
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Must be admin (RLS + explicit check)
  const { data: self } = await supabase
    .from('student_profiles')
    .select('is_admin')
    .eq('id', user.id)
    .single()

  if (!self?.is_admin) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  // Quotes and separators have a meaning in the filter, so only plain text is allowed
  const search = (req.nextUrl.searchParams.get('q') ?? '').replace(/[^\p{L}\p{N}@._\- ]/gu, '').trim().slice(0, 80)
  let list = supabase
    .from('student_profiles')
    .select('id, name, email, university_name, major, year_of_study, gpa, is_admin, created_at')
    .order('created_at', { ascending: false })
    .limit(100)
  if (search) {
    list = list.or(['name', 'email', 'university_name', 'major'].map((column) => `${column}.ilike."%${search}%"`).join(','))
  }

  const [{ data: users, error: usersError }, { data: stats, error: statsError }] = await Promise.all([
    list,
    supabase.rpc('admin_overview'),
  ])
  if (usersError || statsError) {
    return NextResponse.json({ error: 'Failed to fetch users' }, { status: 500 })
  }

  return NextResponse.json({ users: users ?? [], stats })
}
