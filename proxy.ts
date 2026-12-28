import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

// ---------------------------------------------------------------------------
// Rate limiter — in-memory sliding-window (resets on cold start / redeploy)
// ---------------------------------------------------------------------------
const RATE_LIMIT_WINDOW_MS = 60_000  // 1 minute
// A whole campus can share one IP address, so these only stop floods. AI requests
// are limited per student in lib/api-auth.ts.
const RATE_LIMIT_MAX_API    = 600     // API calls per IP per minute
const RATE_LIMIT_MAX_SIGNUP = 60      // new accounts per IP per minute
const RATE_LIMIT_MAX_PAGE   = 1_500   // page loads per IP per minute
const RATE_LIMIT_MAX_LINK   = 60_000  // background link fetches (1500 page loads x 40)

interface Window { count: number; resetAt: number }
const rateLimitStore = new Map<string, Window>()

function getRateLimitKey(req: NextRequest, prefix: string): string {
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    req.headers.get('x-real-ip') ??
    'unknown'
  return `${prefix}:${ip}`
}

function isRateLimited(key: string, max: number): boolean {
  const now = Date.now()
  const entry = rateLimitStore.get(key)

  if (!entry || now >= entry.resetAt) {
    rateLimitStore.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS })
    return false
  }

  entry.count += 1
  if (entry.count > max) return true

  return false
}

// Prune stale entries every ~500 requests to avoid unbounded memory growth
let pruneCounter = 0
function maybePrune() {
  if (++pruneCounter < 500) return
  pruneCounter = 0
  const now = Date.now()
  for (const [key, win] of rateLimitStore) {
    if (now >= win.resetAt) rateLimitStore.delete(key)
  }
}

// ---------------------------------------------------------------------------
// Proxy
// ---------------------------------------------------------------------------
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  maybePrune()

  // Rate-limit API routes more aggressively
  if (pathname.startsWith('/api/')) {
    const isSignup = pathname === '/api/auth/signup'
    const key = getRateLimitKey(request, isSignup ? 'signup' : 'api')
    if (isRateLimited(key, isSignup ? RATE_LIMIT_MAX_SIGNUP : RATE_LIMIT_MAX_API)) {
      return new NextResponse(
        JSON.stringify({ error: 'Too many requests. Please slow down.' }),
        {
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            'Retry-After': '60',
          },
        }
      )
    }
  } else {
    // Light rate limit on page loads to blunt scraping / brute-force.
    // One dashboard page makes Next.js fetch every sidebar link in the background
    // (25 to 40 requests), so those are counted apart from real page loads.
    // Next.js hides its own prefetch headers here; browsers mark fetches as 'empty'.
    const isLinkFetch = request.headers.get('sec-fetch-dest') === 'empty'
    const key = getRateLimitKey(request, isLinkFetch ? 'link' : 'page')
    if (isRateLimited(key, isLinkFetch ? RATE_LIMIT_MAX_LINK : RATE_LIMIT_MAX_PAGE)) {
      return new NextResponse('Too many requests', { status: 429 })
    }
  }

  // ---------------------------------------------------------------------------
  // Supabase auth session refresh
  // ---------------------------------------------------------------------------
  let supabaseResponse = NextResponse.next({ request })

  const supabaseUrl  = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseKey  = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  // Skip auth refresh if Supabase isn't configured (local dev without .env)
  if (supabaseUrl && supabaseKey) {
    const supabase = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options as Parameters<typeof supabaseResponse.cookies.set>[2])
          )
        },
      },
    })

    // Race the session check against an 800 ms timeout.
    // getSession() can make a network call to refresh expired tokens — if the
    // Supabase project is paused (free-tier dormancy), that call hangs and
    // can stall request handling. If we time out, we let the
    // request through; the page-level components handle auth gracefully.
    type RaceResult = { user: { email?: string } | null; confirmed: boolean }
    const timeoutResult: RaceResult = { user: null, confirmed: false }

    const { user, confirmed } = await Promise.race<RaceResult>([
      supabase.auth.getSession()
        .then(({ data }) => ({ user: data.session?.user ?? null, confirmed: true }))
        .catch(() => ({ user: null, confirmed: true })),
      new Promise<RaceResult>(resolve =>
        setTimeout(() => resolve(timeoutResult), 800)
      ),
    ])

    const isRealUser = !!user?.email

    const dashboardRoutes = [
      '/dashboard', '/courses', '/tasks', '/calendar', '/grades',
      '/notes', '/ai-assistant', '/study-planner', '/community',
      '/planner', '/audio', '/settings', '/admin', '/flashcards', '/status', '/support', '/focus',
      '/insights', '/citations',
    ]
    const isDashboardRoute = dashboardRoutes.some(r => pathname === r || pathname.startsWith(r + '/'))

    if (confirmed) {
      // Logged-in: send away from auth pages
      if (isRealUser && (pathname === '/login' || pathname === '/onboarding')) {
        const url = request.nextUrl.clone()
        url.pathname = '/dashboard'
        return NextResponse.redirect(url)
      }
      // Not logged in: redirect dashboard routes to login
      if (!isRealUser && isDashboardRoute) {
        const url = request.nextUrl.clone()
        url.pathname = '/login'
        return NextResponse.redirect(url)
      }
    }
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
