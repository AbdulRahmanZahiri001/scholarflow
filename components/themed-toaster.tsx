'use client'

import { Toaster } from 'sonner'
import { useTheme } from '@/lib/preferences'

/** Toasts follow the app's light, dark or system theme */
export function ThemedToaster() {
  const [theme] = useTheme()
  return <Toaster theme={theme} richColors closeButton position="bottom-right" />
}
