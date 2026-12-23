'use client'

import { Card } from '@/components/ui/card'
import { SupportThread } from '@/components/support/support-thread'
import { useAuth } from '@/lib/auth-context'

export default function SupportPage() {
  const { user, loading } = useAuth()

  return (
    <div className="mx-auto flex h-[calc(100dvh-64px)] max-w-3xl flex-col p-4 sm:p-6">
      <h1 className="text-2xl font-bold text-slate-900">Help & Support</h1>
      <p className="mb-4 mt-1 text-sm text-slate-500">Chat with the ScholarFlow team. We reply here as soon as we can.</p>
      <Card className="min-h-0 flex-1 overflow-hidden">
        {user
          ? <SupportThread key={user.id} studentId={user.id} />
          : !loading && <p className="p-6 text-sm text-slate-500">Sign in to chat with support.</p>}
      </Card>
    </div>
  )
}
