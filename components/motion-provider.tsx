'use client'

import { MotionConfig } from 'framer-motion'
import { useReduceMotion } from '@/lib/preferences'

/** Framer Motion animations follow the Settings switch, or the system setting. */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  const [reduceMotion] = useReduceMotion()
  return <MotionConfig reducedMotion={reduceMotion ? 'always' : 'user'}>{children}</MotionConfig>
}
