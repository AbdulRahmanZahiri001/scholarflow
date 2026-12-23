'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { format } from 'date-fns'
import { Loader2, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import {
  loadSupportThread, markSupportRead, MAX_SUPPORT_LENGTH, sendSupportMessage, subscribeToSupport,
  type SupportMessage,
} from '@/lib/support'

/** One private conversation between a student and support. Use a key per student. */
export function SupportThread({ studentId, asAdmin = false }: { studentId: string; asAdmin?: boolean }) {
  const [messages, setMessages] = useState<SupportMessage[] | null>(null)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const refresh = useCallback(async () => {
    try {
      const thread = await loadSupportThread(studentId)
      setMessages(thread)
      if (thread.some((message) => message.from_admin !== asAdmin && !message.read_at)) {
        await markSupportRead(studentId, asAdmin)
      }
    } catch {
      setMessages((previous) => previous ?? [])
      setError('Support chat could not load. Please try again in a moment.')
    }
  }, [asAdmin, studentId])

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh() }, 0)
    const stop = subscribeToSupport(() => { void refresh() })
    return () => { window.clearTimeout(timer); stop() }
  }, [refresh])

  const count = messages?.length ?? 0
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [count])

  async function send() {
    const content = text.trim()
    if (!content || sending) return
    setSending(true)
    setError(null)
    try {
      const sent = await sendSupportMessage(studentId, content, asAdmin)
      setMessages((previous) => previous?.some((message) => message.id === sent.id) ? previous : [...(previous ?? []), sent])
      setText('')
    } catch {
      setError('Your message was not sent. Please try again.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {messages === null && <Loader2 className="mx-auto mt-8 h-5 w-5 animate-spin text-slate-500" />}
        {messages?.length === 0 && (
          <p className="mx-auto mt-8 max-w-xs text-center text-sm text-slate-500">
            {asAdmin ? 'No messages yet.' : 'Ask a question or report a problem. Your messages are private between you and the ScholarFlow team.'}
          </p>
        )}
        {messages?.map((message) => {
          const mine = message.from_admin === asAdmin
          return (
            <div key={message.id} className={cn('flex flex-col', mine ? 'items-end' : 'items-start')}>
              <p className={cn(
                'max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm sm:max-w-[70%]',
                mine ? 'rounded-br-sm bg-emerald-700 text-white' : 'rounded-bl-sm bg-slate-100 text-slate-800',
              )}>
                {message.content}
              </p>
              <span className="mt-1 px-1 text-[11px] text-slate-500">
                {!mine && (asAdmin ? 'Student · ' : 'ScholarFlow support · ')}
                {format(new Date(message.created_at), 'MMM d, h:mm a')}
              </span>
            </div>
          )
        })}
      </div>
      {error && <p role="alert" className="px-4 pb-2 text-sm text-rose-600">{error}</p>}
      <form
        className="flex items-end gap-2 border-t border-slate-100 p-3"
        onSubmit={(event) => { event.preventDefault(); void send() }}
      >
        <Textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              void send()
            }
          }}
          maxLength={MAX_SUPPORT_LENGTH}
          rows={1}
          aria-label="Support message"
          placeholder={asAdmin ? 'Write a reply...' : 'Write your message...'}
          className="max-h-32 min-h-11 flex-1 resize-none text-sm"
        />
        <Button type="submit" variant="gradient" size="icon" className="h-11 w-11 shrink-0" aria-label="Send" disabled={sending || !text.trim()}>
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </Button>
      </form>
    </div>
  )
}
