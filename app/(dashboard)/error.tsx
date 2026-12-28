'use client'

import { ErrorPanel } from '@/components/feedback/error-panel'

// Keeps the sidebar and top bar on screen when one page fails
export default function DashboardError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorPanel error={error} retry={retry} />
}
