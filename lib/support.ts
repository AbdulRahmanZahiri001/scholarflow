'use client'

import { useEffect, useState } from 'react'
import { isSupabaseReady, supabase } from './supabase'

export const MAX_SUPPORT_LENGTH = 2000

export interface SupportMessage {
  id: string
  student_id: string
  from_admin: boolean
  content: string
  created_at: string
  read_at: string | null
}

const COLUMNS = 'id, student_id, from_admin, content, created_at, read_at'

export async function loadSupportThread(studentId: string): Promise<SupportMessage[]> {
  const { data, error } = await supabase
    .from('support_messages')
    .select(COLUMNS)
    .eq('student_id', studentId)
    .order('created_at', { ascending: false })
    .limit(200)
  if (error) throw new Error(error.message)
  return ((data ?? []) as SupportMessage[]).reverse()
}

/** Newest messages of every student. The database only answers this for admins. */
export async function loadSupportInbox(): Promise<SupportMessage[]> {
  const { data, error } = await supabase
    .from('support_messages')
    .select(COLUMNS)
    .order('created_at', { ascending: false })
    .limit(1000)
  if (error) throw new Error(error.message)
  return (data ?? []) as SupportMessage[]
}

export async function sendSupportMessage(studentId: string, content: string, fromAdmin: boolean): Promise<SupportMessage> {
  const { data, error } = await supabase
    .from('support_messages')
    .insert({ student_id: studentId, from_admin: fromAdmin, content })
    .select(COLUMNS)
    .single()
  if (error) throw new Error(error.message)
  return data as SupportMessage
}

/** Marks the other side's messages as read. */
export async function markSupportRead(studentId: string, asAdmin: boolean): Promise<void> {
  await supabase
    .from('support_messages')
    .update({ read_at: new Date().toISOString() })
    .eq('student_id', studentId)
    .eq('from_admin', !asAdmin)
    .is('read_at', null)
}

let channelCount = 0

/** Calls onChange for every new or updated message this account may see. */
export function subscribeToSupport(onChange: () => void): () => void {
  channelCount += 1
  const channel = supabase
    .channel(`support-${channelCount}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'support_messages' }, onChange)
    .subscribe()
  return () => { void supabase.removeChannel(channel) }
}

/** Unread replies for a student, or unread questions for an admin. */
export function useUnreadSupport(userId: string | undefined, isAdmin: boolean): number {
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    if (!userId || !isSupabaseReady()) return
    let cancelled = false
    async function count() {
      let query = supabase
        .from('support_messages')
        .select('id', { count: 'exact', head: true })
        .eq('from_admin', !isAdmin)
        .is('read_at', null)
      if (!isAdmin) query = query.eq('student_id', userId)
      const { count: total, error } = await query
      if (!cancelled && !error) setUnread(total ?? 0)
    }
    void count()
    const stop = subscribeToSupport(() => { void count() })
    return () => { cancelled = true; stop() }
  }, [isAdmin, userId])

  return userId ? unread : 0
}
