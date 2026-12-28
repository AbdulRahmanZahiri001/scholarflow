'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** What a page shows when it crashes: a plain message, Try again, and the error code to quote */
export function ErrorPanel({ error, retry, fullScreen = false }: { error: unknown; retry: () => void; fullScreen?: boolean }) {
  useEffect(() => {
    console.error(error)
  }, [error])

  const digest = error instanceof Error && 'digest' in error && typeof error.digest === 'string' ? error.digest : undefined

  return (
    <div className={fullScreen ? 'flex min-h-screen items-center justify-center bg-slate-50 px-4' : 'flex min-h-[60vh] items-center justify-center px-4 py-12'}>
      <div className="max-w-sm text-center" role="alert">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-50">
          <AlertTriangle className="h-8 w-8 text-rose-500" />
        </div>
        <h2 className="text-xl font-extrabold text-slate-900">This page hit a problem</h2>
        <p className="mt-2 text-sm text-slate-500">
          Nothing you saved is lost. Try again, and if it keeps happening, reload the page.
        </p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Button onClick={() => retry()} variant="gradient">
            <RefreshCw className="mr-1.5 h-4 w-4" />Try again
          </Button>
          <Button asChild variant="outline">
            <Link href="/dashboard">Go to Dashboard</Link>
          </Button>
        </div>
        {digest && <p className="mt-6 text-[11px] text-slate-400">Error code: {digest}</p>}
      </div>
    </div>
  )
}
