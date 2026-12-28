'use client'

import { Suspense, useCallback, useState, useRef, useEffect, useMemo } from 'react'
import dynamic from 'next/dynamic'
import { useSearchParams } from 'next/navigation'
import { motion } from 'framer-motion'
import {
  Sparkles, Send, BookOpen, FileText, BrainCircuit,
  ListChecks, Zap, Copy, AlertCircle, History, SquarePen, Trash2,
  Brain, FilePlus2, Layers, Paperclip, RotateCcw, Square, X, Loader2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { ScrollArea } from '@/components/ui/scroll-area'
import { getInitials, cn } from '@/lib/utils'
import { useAuth } from '@/lib/auth-context'
import { useAppStore } from '@/lib/app-store'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ProposedTasks } from '@/components/ai/proposed-tasks'
import { readProposedTasks } from '@/lib/ai-text'
import { extractDocumentText } from '@/lib/client-document-extractor'
import { createFlashcardDeck, deleteChat, loadChatMessages, loadSavedChats, saveChat } from '@/lib/supabase-data'
import type { AIMessage, Flashcard, SavedChat } from '@/lib/types'
import { toast } from 'sonner'
import { useUrlAction } from '@/lib/use-url-action'

// Older messages stay visible, but the AI only needs the recent ones
const MAX_SENT_MESSAGES = 20

const STATIC_PROMPTS = [
  { icon: BrainCircuit, label: 'Create a study plan for finals', color: 'text-green-600' },
  { icon: ListChecks, label: 'Generate quiz questions for my upcoming exam', color: 'text-blue-600' },
  { icon: BookOpen, label: 'Explain a concept I find difficult', color: 'text-sky-600' },
  { icon: Sparkles, label: 'Help me outline an essay', color: 'text-emerald-600' },
]

const WELCOME: AIMessage = {
  id: 'welcome',
  role: 'assistant',
  content: `Hi! I'm your study assistant. I know your courses, deadlines and grades, and I can read your notes.\n\nAsk me to explain something, quiz you, or plan your week. You can also attach a PDF or Word file and ask about it.`,
  timestamp: new Date(),
}

// The formatter with math support is large, so it loads after the page is ready
const Answer = dynamic(() => import('@/components/ai/answer'), {
  loading: () => <p className="text-slate-500">Loading...</p>,
})

interface AttachedFile {
  name: string
  text: string
}

export default function AIAssistantPage() {
  return <Suspense><AIAssistant /></Suspense>
}

function AIAssistant() {
  const { user, profile, loading: authLoading } = useAuth()
  const userId = user?.id
  const linkedChatId = useSearchParams().get('chat')
  const chatIdRef = useRef<string | null>(null)
  const [chats, setChats] = useState<SavedChat[]>([])
  const [showChats, setShowChats] = useState(false)
  const { courses, addNote } = useAppStore()

  const quickPrompts = useMemo(() => {
    const activeCourses = courses.filter((c) => c.status === 'active')
    if (activeCourses.length === 0) return STATIC_PROMPTS
    const n = activeCourses.length
    const c1 = activeCourses[0]
    const c2 = activeCourses[n > 1 ? 1 : 0]
    const c3 = activeCourses[n > 2 ? 2 : 0]
    return [
      { icon: ListChecks, label: 'What should I work on first this week?', color: 'text-emerald-600' },
      { icon: BrainCircuit, label: 'Make a study plan for my next exam and add it to my tasks', color: 'text-green-600' },
      { icon: FileText, label: `Summarize my ${c1.code || c1.name} notes`, color: 'text-blue-600' },
      { icon: Zap, label: `Quiz me on ${c2.code || c2.name}, one question at a time`, color: 'text-amber-600' },
      { icon: BookOpen, label: `Explain a hard idea from ${c3.code || c3.name} in simple words`, color: 'text-sky-600' },
      { icon: Sparkles, label: 'Help me outline an essay', color: 'text-emerald-600' },
    ]
  }, [courses])

  const [messages, setMessages] = useState<AIMessage[]>([WELCOME])
  const [input, setInput] = useState('')
  // "Ask the AI" in search links here with ?q=<question>; it waits for Send
  useUrlAction('q', (question) => {
    setInput(question.slice(0, 2000))
    return true
  })
  const [loading, setLoading] = useState(false)
  // Also true while the answer is still being written
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [think, setThink] = useState(false)
  const [file, setFile] = useState<AttachedFile | null>(null)
  const [readingFile, setReadingFile] = useState(false)
  const [workingOn, setWorkingOn] = useState<string | null>(null)
  const [unanswered, setUnanswered] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  // Leaving the page stops the answer, so it does not use up the daily limit for nothing
  useEffect(() => () => abortRef.current?.abort(), [])
  const bottomRef = useRef<HTMLDivElement>(null)

  // The address keeps the open chat, so a refresh or a bookmark brings it back
  const showChatInAddress = useCallback((id: string | null) => {
    window.history.replaceState(null, '', id ? `/ai-assistant?chat=${id}` : '/ai-assistant')
  }, [])

  const openChat = useCallback(async (id: string) => {
    try {
      const saved = await loadChatMessages(id)
      if (!saved) throw new Error('This chat no longer exists.')
      chatIdRef.current = id
      setMessages([WELCOME, ...saved])
      setError(null)
      setShowChats(false)
      showChatInAddress(id)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not open this chat')
      if (!chatIdRef.current) showChatInAddress(null)
    }
  }, [showChatInAddress])

  useEffect(() => {
    if (authLoading || !userId) return
    let cancelled = false
    loadSavedChats()
      .then((saved) => { if (!cancelled) setChats(saved) })
      .catch((err) => console.error(err))
    return () => { cancelled = true }
  }, [authLoading, userId])

  useEffect(() => {
    if (!userId || !linkedChatId || linkedChatId === chatIdRef.current) return
    const timer = window.setTimeout(() => { void openChat(linkedChatId) }, 0)
    return () => window.clearTimeout(timer)
  }, [linkedChatId, openChat, userId])

  function newChat() {
    setFile(null)
    setUnanswered(null)
    chatIdRef.current = null
    setMessages([WELCOME])
    setError(null)
    setShowChats(false)
    showChatInAddress(null)
  }

  async function removeChat(chat: SavedChat) {
    if (!window.confirm(`Delete "${chat.title}"? This cannot be undone.`)) return
    try {
      await deleteChat(chat.id)
      setChats((previous) => previous.filter((item) => item.id !== chat.id))
      if (chatIdRef.current === chat.id) newChat()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete this chat')
    }
  }

  async function persist(conversation: AIMessage[]) {
    if (!userId) return
    const id = chatIdRef.current ?? crypto.randomUUID()
    const firstQuestion = conversation.find((message) => message.role === 'user')?.content ?? 'Chat'
    const title = firstQuestion.replace(/\s+/g, ' ').trim().slice(0, 80) || 'Chat'
    try {
      await saveChat(id, title, conversation, userId)
      chatIdRef.current = id
      showChatInAddress(id)
      setChats((previous) => [{ id, title, updatedAt: new Date() }, ...previous.filter((item) => item.id !== id)])
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save this chat')
    }
  }

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  async function sendMessage(text?: string, previous: AIMessage[] = messages) {
    const content = (text ?? input).trim()
    if (!content || busy || readingFile) return

    const userMsg: AIMessage = { id: `msg-${crypto.randomUUID()}`, role: 'user', content, timestamp: new Date() }
    const conversation = [...previous, userMsg].filter((message) => message.id !== 'welcome' && message.content.trim())
    const aiMsgId = `msg-${crypto.randomUUID()}-ai`
    const abort = new AbortController()
    abortRef.current = abort
    let answer = ''

    setMessages([...previous, userMsg])
    if (text === undefined) setInput('')
    setBusy(true)
    setLoading(true)
    setError(null)
    setUnanswered(null)

    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: abort.signal,
        body: JSON.stringify({
          messages: conversation.slice(-MAX_SENT_MESSAGES).map((message) => ({ role: message.role, content: message.content })),
          document: file ?? undefined,
          think,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      })
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({})) as { error?: string }
        throw new Error(data.error || 'The AI is not available right now. Please try again soon.')
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        answer += decoder.decode(value, { stream: true })
        if (!answer.trim()) continue
        setLoading(false)
        const snapshot = answer
        setMessages([...previous, userMsg, { id: aiMsgId, role: 'assistant', content: snapshot, timestamp: new Date() }])
      }
      if (!answer.trim()) throw new Error('The AI did not answer. Please try again.')
    } catch (err) {
      if (!abort.signal.aborted) {
        const message = err instanceof Error ? err.message : ''
        setError(answer.trim()
          ? 'The connection stopped before the answer was finished.'
          : message === 'Failed to fetch' || !message ? 'Cannot reach the server. Check your internet connection.' : message)
        setUnanswered(content)
      }
    } finally {
      setLoading(false)
      setBusy(false)
      if (abortRef.current === abort) abortRef.current = null
    }
    if (answer.trim()) await persist([...conversation, { id: aiMsgId, role: 'assistant', content: answer, timestamp: new Date() }])
  }

  /** Asks the last question again, without the old answer. */
  function retry() {
    const index = messages.findLastIndex((message) => message.role === 'user')
    if (index >= 0) void sendMessage(messages[index].content, messages.slice(0, index))
  }

  async function attach(selected: File | undefined) {
    if (!selected) return
    setReadingFile(true)
    setError(null)
    try {
      const { text } = await extractDocumentText(selected)
      setFile({ name: selected.name, text: text.slice(0, 200_000) })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'This file could not be read.')
    } finally {
      setReadingFile(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  function saveAsNote(message: AIMessage) {
    const { text } = readProposedTasks(message.content)
    const question = messages[messages.findIndex((item) => item.id === message.id) - 1]?.content ?? 'AI answer'
    addNote({
      id: crypto.randomUUID(), authorId: user?.id ?? 'student-001', authorName: profile?.name ?? 'Student',
      title: question.replace(/\s+/g, ' ').slice(0, 100), content: text, excerpt: text.slice(0, 160),
      type: 'personal', tags: ['ai'], status: 'draft', isVerified: false, viewCount: 0, downloadCount: 0,
      createdAt: new Date(), updatedAt: new Date(),
    })
    toast.success('Saved to your notes')
  }

  async function makeFlashcards(message: AIMessage) {
    if (!userId) return
    setWorkingOn(message.id)
    try {
      const title = (messages[messages.findIndex((item) => item.id === message.id) - 1]?.content ?? 'AI answer').replace(/\s+/g, ' ').slice(0, 80)
      const res = await fetch('/api/flashcards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: readProposedTasks(message.content).text, title, count: 8 }),
      })
      const data = await res.json().catch(() => ({})) as { cards?: Flashcard[]; error?: string }
      if (!res.ok || !data.cards?.length) throw new Error(data.error || 'Could not make flashcards. Please try again.')
      await createFlashcardDeck({ id: crypto.randomUUID(), title, cards: data.cards, reviews: {}, createdAt: new Date() }, userId)
      toast.success(`${data.cards.length} flashcards saved. Find them in Flashcards & Quiz.`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not make flashcards')
    } finally {
      setWorkingOn(null)
    }
  }

  async function copyMessage(content: string, id: string) {
    await navigator.clipboard.writeText(content)
    setCopied(id)
    setTimeout(() => setCopied(null), 2000)
  }

  return (
    <div className="flex h-[calc(100dvh-64px)] flex-col">
      {/* Header */}
      <div className="shrink-0 border-b border-slate-100 bg-white px-4 py-3 sm:px-6 sm:py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-green-500 shadow-md">
            <Sparkles className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold text-slate-900">AI Assistant</h1>
            <p className="hidden text-xs text-slate-500 sm:block">Knows your courses, deadlines and notes</p>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            {userId && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setShowChats(true)} disabled={busy}>
                <History className="h-3.5 w-3.5" /><span className="hidden sm:inline">History</span><span className="sr-only sm:hidden">History</span>
              </Button>
            )}
            {messages.length > 1 && (
              <Button variant="gradient" size="sm" className="gap-1.5" onClick={newChat} disabled={busy}>
                <SquarePen className="h-3.5 w-3.5" />New chat
              </Button>
            )}
          </div>
        </div>
      </div>

      <Dialog open={showChats} onOpenChange={setShowChats}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Your chats</DialogTitle>
            <DialogDescription>Saved in your account. Only you can see them.</DialogDescription>
          </DialogHeader>
          {chats.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">Your chats will appear here after the first answer.</p>
          ) : (
            <ul className="max-h-[60dvh] space-y-1 overflow-y-auto">
              {chats.map((chat) => (
                <li key={chat.id} className="flex items-center gap-1">
                  <button type="button" onClick={() => void openChat(chat.id)} className="min-w-0 flex-1 rounded-lg px-3 py-2 text-left hover:bg-slate-50">
                    <span className="block truncate text-sm font-medium text-slate-700">{chat.title}</span>
                    <span className="text-xs text-slate-500">{chat.updatedAt.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
                  </button>
                  <Button variant="ghost" size="icon" aria-label={`Delete ${chat.title}`} onClick={() => void removeChat(chat)}>
                    <Trash2 className="h-4 w-4 text-slate-500" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>

      {/* Messages */}
      <ScrollArea className="flex-1 px-4 py-4 md:px-8">
        <div className="mx-auto max-w-3xl space-y-6 pb-4">

          {/* Quick prompts — only when first message */}
          {messages.length <= 1 && (
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mb-6">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Quick Actions</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {quickPrompts.map((p) => (
                  <button
                    key={p.label}
                    onClick={() => sendMessage(p.label)}
                    disabled={busy}
                    className="flex items-center gap-2 rounded-xl border border-slate-100 bg-white p-3 text-left text-xs font-medium text-slate-600 shadow-sm transition-all hover:border-emerald-200 hover:shadow-md hover:-translate-y-0.5 disabled:opacity-50"
                  >
                    <p.icon className={`h-4 w-4 shrink-0 ${p.color}`} />
                    {p.label}
                  </button>
                ))}
              </div>
            </motion.div>
          )}

          {/* Messages */}
          {messages.map((msg, index) => {
            const mine = msg.role === 'user'
            const writing = busy && index === messages.length - 1
            const { text, tasks, unfinished } = mine ? { text: msg.content, tasks: [], unfinished: false } : readProposedTasks(msg.content)
            return (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={cn('flex gap-3', mine ? 'flex-row-reverse' : 'flex-row')}
              >
                <Avatar className="hidden h-8 w-8 shrink-0 sm:block">
                  <AvatarFallback className="bg-gradient-to-br from-emerald-600 to-emerald-700 text-[10px] text-white">
                    {mine ? getInitials(profile?.name || 'Student') : 'AI'}
                  </AvatarFallback>
                </Avatar>

                <div className={cn('flex min-w-0 flex-col gap-1', mine ? 'max-w-[85%] items-end' : 'w-full max-w-full items-start sm:max-w-[85%]')}>
                  <div className={cn(
                    'min-w-0 max-w-full rounded-2xl px-4 py-3 text-sm leading-relaxed',
                    mine
                      ? 'whitespace-pre-wrap break-words rounded-tr-sm bg-gradient-to-br from-emerald-700 to-emerald-600 text-white'
                      : 'rounded-tl-sm border border-slate-100 bg-white shadow-sm',
                  )}>
                    {mine ? msg.content : <Answer text={text} />}
                    {writing && unfinished && <p className="mt-2 text-slate-500">Preparing tasks...</p>}
                  </div>
                  {tasks.length > 0 && !writing && <ProposedTasks tasks={tasks} />}

                  {!mine && msg.id !== 'welcome' && !writing && (
                    <div className="flex flex-wrap items-center gap-1">
                      <Button variant="ghost" size="sm" className="h-8 gap-1.5 px-2 text-slate-500" onClick={() => void copyMessage(text, msg.id)}>
                        <Copy className="h-3.5 w-3.5" />{copied === msg.id ? 'Copied' : 'Copy'}
                      </Button>
                      <Button variant="ghost" size="sm" className="h-8 gap-1.5 px-2 text-slate-500" onClick={() => saveAsNote(msg)}>
                        <FilePlus2 className="h-3.5 w-3.5" />Save as note
                      </Button>
                      {userId && text.length > 80 && (
                        <Button variant="ghost" size="sm" className="h-8 gap-1.5 px-2 text-slate-500" onClick={() => void makeFlashcards(msg)} disabled={workingOn !== null}>
                          {workingOn === msg.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Layers className="h-3.5 w-3.5" />}Make flashcards
                        </Button>
                      )}
                      {index === messages.length - 1 && (
                        <Button variant="ghost" size="sm" className="h-8 gap-1.5 px-2 text-slate-500" onClick={retry}>
                          <RotateCcw className="h-3.5 w-3.5" />Try again
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </motion.div>
            )
          })}

          {/* Loading indicator */}
          {loading && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex gap-3">
              <Avatar className="h-8 w-8 shrink-0">
                <AvatarFallback className="bg-gradient-to-br from-emerald-500 to-emerald-700 text-white text-[10px]">AI</AvatarFallback>
              </Avatar>
              <div className="flex items-center gap-1.5 rounded-2xl rounded-tl-sm bg-white border border-slate-100 px-4 py-3 shadow-sm">
                <div className="h-2 w-2 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                <div className="h-2 w-2 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                <div className="h-2 w-2 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            </motion.div>
          )}

          {/* Error */}
          {error && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center gap-2 rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-600">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span className="flex-1">{error}</span>
              {unanswered && <Button variant="outline" size="sm" onClick={retry}>Try again</Button>}
            </motion.div>
          )}

          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      {/* Input box */}
      <div className="shrink-0 border-t border-slate-100 bg-white p-4 md:px-8">
        <div className="mx-auto max-w-3xl">
          {(file || readingFile) && (
            <div className="mb-2 flex w-fit max-w-full items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800">
              {readingFile ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" /> : <FileText className="h-3.5 w-3.5 shrink-0" />}
              <span className="truncate">{readingFile ? 'Reading file...' : file?.name}</span>
              {file && !readingFile && (
                <button type="button" onClick={() => setFile(null)} aria-label="Remove file" className="rounded p-0.5 hover:bg-emerald-100"><X className="h-3.5 w-3.5" /></button>
              )}
            </div>
          )}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 transition-all focus-within:border-emerald-300 focus-within:bg-white">
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void sendMessage()
                }
              }}
              maxLength={8000}
              aria-label="Your question"
              placeholder={file ? 'Ask about this file...' : 'Ask about your courses, deadlines, notes, or any topic...'}
              className="max-h-40 min-h-[44px] w-full resize-none border-0 bg-transparent p-0 text-sm placeholder:text-slate-400 focus-visible:ring-0 focus-visible:ring-offset-0"
            />
            <div className="mt-2 flex items-center gap-1.5">
              <input ref={fileInputRef} type="file" accept=".pdf,.docx,.txt,.md" className="hidden" onChange={(e) => void attach(e.target.files?.[0])} />
              <Button variant="ghost" size="sm" className="h-9 gap-1.5 px-2 text-slate-500" onClick={() => fileInputRef.current?.click()} disabled={busy || readingFile}>
                <Paperclip className="h-4 w-4" />Attach
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-pressed={think}
                title="Slower, better answers for hard questions"
                className={cn('h-9 gap-1.5 px-2', think ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-100' : 'text-slate-500')}
                onClick={() => setThink((value) => !value)}
              >
                <Brain className="h-4 w-4" />Think deeper
              </Button>
              {busy ? (
                <Button variant="outline" size="icon" className="ml-auto h-9 w-9 rounded-xl" onClick={() => abortRef.current?.abort()} aria-label="Stop answer">
                  <Square className="h-3.5 w-3.5" />
                </Button>
              ) : (
                <Button variant="gradient" size="icon" className="ml-auto h-9 w-9 rounded-xl" onClick={() => void sendMessage()} disabled={!input.trim() || readingFile} aria-label="Send">
                  <Send className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
          <p className="mt-2 text-center text-[10px] text-slate-500">
            AI can make mistakes. Check important information with your instructor.
          </p>
        </div>
      </div>
    </div>
  )
}
