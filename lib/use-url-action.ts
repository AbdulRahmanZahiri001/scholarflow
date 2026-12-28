'use client'

import { useEffect, useRef } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

/**
 * Runs `handler` once for a link such as /tasks?task=123, then takes the parameter
 * out of the address so a refresh or the back button does not run it again.
 * `handler` returns false while it cannot act yet (data still loading); it is
 * called again on the next render. The page must sit inside a Suspense boundary.
 */
export function useUrlAction(param: string, handler: (value: string) => boolean) {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const value = searchParams.get(param)
  const handled = useRef<string | null>(null)
  const handlerRef = useRef(handler)

  useEffect(() => {
    handlerRef.current = handler
  })

  useEffect(() => {
    if (!value || handled.current === value) return
    // Runs after paint, so a dialog opened here is not undone by the same render
    const timer = window.setTimeout(() => {
      if (!handlerRef.current(value)) return
      handled.current = value
      const next = new URLSearchParams(searchParams.toString())
      next.delete(param)
      const query = next.toString()
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
    }, 0)
    return () => window.clearTimeout(timer)
  })
}
