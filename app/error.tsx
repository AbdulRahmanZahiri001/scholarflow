'use client'

import { ErrorPanel } from '@/components/feedback/error-panel'

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorPanel error={error} retry={retry} fullScreen />
}
