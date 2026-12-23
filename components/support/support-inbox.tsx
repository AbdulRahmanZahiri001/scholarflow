'use client'

import { useCallback, useEffect, useState } from 'react'
import { formatDistanceToNow } from 'date-fns'
import { ChevronLeft, LifeBuoy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { loadSupportInbox, subscribeToSupport, type SupportMessage } from '@/lib/support'
import { SupportThread } from './support-thread'

export function SupportInbox({ people }: { people: Array<{ id: string; name: string; email: string }> }) {
  const [messages, setMessages] = useState<SupportMessage[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [error, setError] = useState(false)

  const refresh = useCallback(async () => {
    try {
      setMessages(await loadSupportInbox())
      setError(false)
    } catch {
      setError(true)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh() }, 0)
    const stop = subscribeToSupport(() => { void refresh() })
    return () => { window.clearTimeout(timer); stop() }
  }, [refresh])

  // Messages arrive newest first, so the first one of each student is the latest
  const threads = new Map<string, { latest: SupportMessage; unread: number }>()
  for (const message of messages) {
    const thread = threads.get(message.student_id) ?? { latest: message, unread: 0 }
    if (!message.from_admin && !message.read_at) thread.unread += 1
    threads.set(message.student_id, thread)
  }
  const personOf = (id: string) => people.find((person) => person.id === id)
  const current = selected ? personOf(selected) : undefined

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
        <LifeBuoy className="h-4 w-4 text-emerald-600" />
        <h2 className="text-sm font-semibold text-slate-800">Support messages</h2>
      </div>
      {error && <p className="px-4 py-3 text-sm text-rose-600">Support messages could not load. Run the latest file in supabase/migrations first.</p>}
      <div className="grid h-[min(560px,75dvh)] grid-cols-1 md:grid-cols-[280px_1fr]">
        <ul className={cn('overflow-y-auto border-slate-100 md:block md:border-r', selected && 'hidden')}>
          {threads.size === 0 && <li className="p-4 text-sm text-slate-500">No one has written yet.</li>}
          {[...threads].map(([id, { latest, unread }]) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => setSelected(id)}
                className={cn('w-full border-b border-slate-50 px-4 py-3 text-left hover:bg-slate-50', selected === id && 'bg-emerald-50')}
              >
                <span className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{personOf(id)?.name ?? 'Student'}</span>
                  {unread > 0 && <span className="rounded-full bg-emerald-600 px-2 text-xs font-bold text-white" aria-label={`${unread} unread`}>{unread}</span>}
                </span>
                <span className="block truncate text-xs text-slate-500">{latest.from_admin && 'You: '}{latest.content}</span>
                <span className="text-[11px] text-slate-400">{formatDistanceToNow(new Date(latest.created_at), { addSuffix: true })}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className={cn('min-h-0 flex-col md:flex', selected ? 'flex' : 'hidden')}>
          {selected ? (
            <>
              <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2">
                <Button variant="ghost" size="icon" className="md:hidden" aria-label="Back to messages" onClick={() => setSelected(null)}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-800">{current?.name ?? 'Student'}</p>
                  <p className="truncate text-xs text-slate-500">{current?.email}</p>
                </div>
              </div>
              <div className="min-h-0 flex-1"><SupportThread key={selected} studentId={selected} asAdmin /></div>
            </>
          ) : (
            <p className="m-auto p-6 text-sm text-slate-500">Choose a conversation to reply.</p>
          )}
        </div>
      </div>
    </Card>
  )
}
