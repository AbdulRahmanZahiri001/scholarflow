'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ElementType } from 'react'
import { useRouter } from 'next/navigation'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { format } from 'date-fns'
import { toast } from 'sonner'
import {
  ArrowRight, BarChart3, BookOpen, BrainCircuit, CalendarDays, CalendarRange, CheckSquare, CornerDownLeft,
  FileText, GraduationCap, Headphones, Keyboard, LayoutDashboard, LifeBuoy, MessageSquare, Moon, Plus,
  Quote, Search, Settings, Sparkles, Sun, Timer, TrendingUp, Upload, Wand2,
} from 'lucide-react'
import { useAppStore } from '@/lib/app-store'
import { useAuth } from '@/lib/auth-context'
import { isDarkNow, setTheme } from '@/lib/preferences'
import { parseQuickAdd } from '@/lib/quick-add'
import type { Task } from '@/lib/types'
import { cn } from '@/lib/utils'

// ─── Pages ───────────────────────────────────────────────────────────────────

export interface AppPage {
  href: string
  label: string
  icon: ElementType
  /** Second key after "g" */
  key?: string
  keywords?: string
}

export const APP_PAGES: AppPage[] = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, key: 'd', keywords: 'home overview today' },
  { href: '/courses', label: 'Courses', icon: BookOpen, key: 'c', keywords: 'classes syllabus' },
  { href: '/tasks', label: 'Tasks', icon: CheckSquare, key: 't', keywords: 'assignments todo homework' },
  { href: '/calendar', label: 'Calendar', icon: CalendarDays, key: 'k', keywords: 'schedule events' },
  { href: '/grades', label: 'Grades', icon: BarChart3, key: 'g', keywords: 'gpa marks calculator' },
  { href: '/insights', label: 'Weekly Review', icon: TrendingUp, key: 'r', keywords: 'insights stats progress review' },
  { href: '/ai-assistant', label: 'AI Assistant', icon: Sparkles, key: 'a', keywords: 'chat ask help' },
  { href: '/study-planner', label: 'Study Planner', icon: CalendarRange, key: 'p', keywords: 'schedule plan conflicts' },
  { href: '/focus', label: 'Focus Timer', icon: Timer, key: 'f', keywords: 'pomodoro study timer' },
  { href: '/notes', label: 'Notes & Resources', icon: FileText, key: 'n', keywords: 'notes files resources' },
  { href: '/flashcards', label: 'Flashcards & Quiz', icon: BrainCircuit, key: 'l', keywords: 'cards quiz review' },
  { href: '/citations', label: 'Citation Builder', icon: Quote, key: 'b', keywords: 'apa mla chicago ieee reference bibliography' },
  { href: '/community', label: 'Community', icon: MessageSquare, key: 'm', keywords: 'chat rooms messages' },
  { href: '/planner', label: 'Academic Planner', icon: GraduationCap, keywords: 'degree program courses' },
  { href: '/audio', label: 'Audio Study', icon: Headphones, keywords: 'podcast listen' },
  { href: '/support', label: 'Help & Support', icon: LifeBuoy, keywords: 'help contact admin' },
  { href: '/settings', label: 'Settings', icon: Settings, key: 's', keywords: 'preferences theme account export' },
]

// ─── Shared open state ───────────────────────────────────────────────────────

type PaletteMode = 'search' | 'task'

interface PaletteContextValue {
  /** Opens the palette; `initialQuery` fills the box, such as a course code for a new task */
  open: (mode?: PaletteMode, initialQuery?: string) => void
  openShortcuts: () => void
}

const PaletteContext = createContext<PaletteContextValue | null>(null)

export function useCommandPalette() {
  const context = useContext(PaletteContext)
  if (!context) throw new Error('useCommandPalette must be used inside CommandPaletteProvider')
  return context
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

// ─── Items ───────────────────────────────────────────────────────────────────

interface PaletteItem {
  id: string
  group: string
  label: string
  hint?: string
  icon: ElementType
  run: () => void
  chips?: string[]
}

function matches(term: string, ...fields: Array<string | undefined>): boolean {
  const haystack = fields.filter(Boolean).join(' ').toLowerCase()
  return term.split(/\s+/).every((word) => haystack.includes(word))
}

export function CommandPaletteProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const { tasks, courses, notes, calendarEvents, addTasks, deleteTask } = useAppStore()
  const { user } = useAuth()
  const [isOpen, setIsOpen] = useState(false)
  const [mode, setMode] = useState<PaletteMode>('search')
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const pendingG = useRef<number | null>(null)

  const open = useCallback((nextMode: PaletteMode = 'search', initialQuery = '') => {
    setMode(nextMode)
    setQuery(initialQuery)
    setActive(0)
    setIsOpen(true)
  }, [])

  const close = useCallback(() => setIsOpen(false), [])

  const go = useCallback((href: string) => {
    setIsOpen(false)
    router.push(href)
  }, [router])

  const createTask = useCallback((text: string) => {
    const parsed = parseQuickAdd(text, courses)
    if (!parsed.title) return
    const course = courses.find((item) => item.id === parsed.courseId)
    const task: Task = {
      id: crypto.randomUUID(),
      studentId: user?.id ?? '',
      title: parsed.title,
      courseId: course?.id,
      courseCode: course?.code,
      courseColor: course?.color,
      courseName: course?.name,
      type: parsed.type,
      status: 'not_started',
      priority: parsed.priority,
      dueDate: parsed.dueDate,
      estimatedHours: parsed.estimatedHours,
      tags: [],
    }
    addTasks([task])
    setIsOpen(false)
    toast.success(`Added "${task.title}"`, {
      description: task.dueDate ? `Due ${format(task.dueDate, 'EEE, MMM d · h:mm a')}` : undefined,
      action: { label: 'Undo', onClick: () => deleteTask(task.id) },
    })
  }, [addTasks, courses, deleteTask, user?.id])

  // Global keys: ⌘K, /, n, ?, and "g" then a letter
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (isOpen) close()
        else open('search')
        return
      }
      if (isOpen || shortcutsOpen || event.metaKey || event.ctrlKey || event.altKey) return
      if (isTypingTarget(event.target) || document.querySelector('[role="dialog"]')) return

      if (pendingG.current !== null) {
        window.clearTimeout(pendingG.current)
        pendingG.current = null
        const page = APP_PAGES.find((item) => item.key === event.key.toLowerCase())
        if (page) {
          event.preventDefault()
          router.push(page.href)
        }
        return
      }

      if (event.key === '/') { event.preventDefault(); open('search') }
      else if (event.key === 'n') { event.preventDefault(); open('task') }
      else if (event.key === '?') { event.preventDefault(); setShortcutsOpen(true) }
      else if (event.key === 'g') {
        pendingG.current = window.setTimeout(() => { pendingG.current = null }, 1200)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [close, isOpen, open, router, shortcutsOpen])

  const items = useMemo<PaletteItem[]>(() => {
    const term = query.trim().toLowerCase()
    const result: PaletteItem[] = []

    const quickAdd = (): PaletteItem[] => {
      const parsed = parseQuickAdd(query, courses)
      if (!parsed.title) return []
      return [{
        id: 'quick-add',
        group: 'Create',
        label: `Add task: ${parsed.title}`,
        icon: Plus,
        chips: parsed.understood,
        run: () => createTask(query),
      }]
    }
    if (mode === 'task') return quickAdd()

    const actions: PaletteItem[] = [
      { id: 'a-task', group: 'Actions', label: 'New task', hint: 'N', icon: Plus, run: () => { setMode('task'); setQuery('') } },
      { id: 'a-note', group: 'Actions', label: 'New note', icon: FileText, run: () => go('/notes?compose=1') },
      { id: 'a-focus', group: 'Actions', label: 'Start a focus session', icon: Timer, run: () => go('/focus') },
      { id: 'a-event', group: 'Actions', label: 'Add a calendar event', icon: CalendarDays, run: () => go('/calendar?compose=1') },
      { id: 'a-syllabus', group: 'Actions', label: 'Import a syllabus', icon: Upload, run: () => go('/courses?import=1') },
      { id: 'a-cards', group: 'Actions', label: 'Make flashcards', icon: BrainCircuit, run: () => go('/flashcards') },
      { id: 'a-cite', group: 'Actions', label: 'Cite a source', icon: Quote, run: () => go('/citations') },
      {
        id: 'a-theme', group: 'Actions', label: 'Switch light or dark mode', icon: isDarkNow() ? Sun : Moon,
        run: () => { setTheme(isDarkNow() ? 'light' : 'dark'); setIsOpen(false) },
      },
      { id: 'a-keys', group: 'Actions', label: 'Keyboard shortcuts', hint: '?', icon: Keyboard, run: () => { setIsOpen(false); setShortcutsOpen(true) } },
    ]

    result.push(...actions.filter((item) => !term || matches(term, item.label)))
    result.push(...APP_PAGES
      .filter((page) => !term || matches(term, page.label, page.keywords))
      .map((page) => ({
        id: `page-${page.href}`,
        group: 'Go to',
        label: page.label,
        hint: page.key ? `G ${page.key.toUpperCase()}` : undefined,
        icon: page.icon,
        run: () => go(page.href),
      })))

    if (term) {
      result.push(...courses
        .filter((course) => matches(term, course.code, course.name, course.instructor))
        .slice(0, 4)
        .map((course) => ({
          id: `course-${course.id}`, group: 'Courses', label: `${course.code} · ${course.name}`,
          hint: course.instructor, icon: BookOpen, run: () => go(`/courses?course=${course.id}`),
        })))
      result.push(...tasks
        .filter((task) => matches(term, task.title, task.courseCode, task.description))
        .slice(0, 6)
        .map((task) => ({
          id: `task-${task.id}`, group: 'Tasks', label: task.title,
          hint: [task.courseCode, task.dueDate ? format(task.dueDate, 'MMM d') : undefined].filter(Boolean).join(' · '),
          icon: CheckSquare, run: () => go(`/tasks?task=${task.id}`),
        })))
      result.push(...notes
        .filter((note) => matches(term, note.title, note.courseCode, (note.tags ?? []).join(' '), note.excerpt))
        .slice(0, 5)
        .map((note) => ({
          id: `note-${note.id}`, group: 'Notes', label: note.title, hint: note.courseCode,
          icon: FileText, run: () => go(`/notes?note=${note.id}`),
        })))
      result.push(...calendarEvents
        .filter((event) => matches(term, event.title, event.courseCode, event.location))
        .slice(0, 4)
        .map((event) => ({
          id: `event-${event.id}`, group: 'Calendar', label: event.title,
          hint: format(event.startDate, 'EEE, MMM d'), icon: CalendarDays,
          run: () => go(`/calendar?date=${format(event.startDate, 'yyyy-MM-dd')}`),
        })))

      // Creating comes last, so Enter on a search never makes a task by surprise
      result.push(...quickAdd())
      result.push({
        id: 'ask-ai',
        group: 'Create',
        label: `Ask the AI: ${query.trim()}`,
        icon: Wand2,
        run: () => go(`/ai-assistant?q=${encodeURIComponent(query.trim().slice(0, 500))}`),
      })
    }

    return result
  }, [calendarEvents, courses, createTask, go, mode, notes, query, tasks])

  const safeActive = Math.min(active, Math.max(items.length - 1, 0))

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${safeActive}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [safeActive])

  function onInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((index) => (items.length ? (Math.min(index, items.length - 1) + 1) % items.length : 0))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((index) => (items.length ? (Math.min(index, items.length - 1) - 1 + items.length) % items.length : 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      items[safeActive]?.run()
    } else if (event.key === 'Backspace' && !query && mode === 'task') {
      setMode('search')
    }
  }

  let lastGroup = ''

  return (
    <PaletteContext.Provider value={{ open, openShortcuts: () => setShortcutsOpen(true) }}>
      {children}

      <DialogPrimitive.Root open={isOpen} onOpenChange={setIsOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[2px]" />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            className="fixed left-1/2 top-[12vh] z-50 w-[calc(100vw-1.5rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <DialogPrimitive.Title className="sr-only">
              {mode === 'task' ? 'Add a task' : 'Search and commands'}
            </DialogPrimitive.Title>
            <div className="flex items-center gap-3 border-b border-slate-100 px-4">
              {mode === 'task'
                ? <Plus className="h-4 w-4 shrink-0 text-emerald-600" />
                : <Search className="h-4 w-4 shrink-0 text-slate-400" />}
              <input
                autoFocus
                value={query}
                onChange={(event) => { setQuery(event.target.value); setActive(0) }}
                onKeyDown={onInputKeyDown}
                placeholder={mode === 'task'
                  ? 'Essay draft ENGL 1110 due fri 5pm !high 2h'
                  : 'Search, jump to a page, or type a task…'}
                aria-label={mode === 'task' ? 'New task' : 'Search and commands'}
                role="combobox"
                aria-expanded
                aria-controls="command-palette-list"
                aria-activedescendant={items[safeActive] ? `cmd-${items[safeActive].id}` : undefined}
                className="h-14 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
              />
              <kbd className="hidden rounded border border-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 sm:block">Esc</kbd>
            </div>

            <div ref={listRef} id="command-palette-list" role="listbox" className="max-h-[min(60vh,420px)] overflow-y-auto p-2">
              {mode === 'task' && !query && (
                <div className="px-3 py-6 text-center">
                  <p className="text-sm font-medium text-slate-700">Type the task the way you would say it</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Add a course code, a day like <em>fri</em> or <em>jan 15</em>, a time like <em>5pm</em>,
                    {' '}<em>!high</em> for priority and <em>2h</em> for time needed.
                  </p>
                </div>
              )}
              {items.length === 0 && query && (
                <p className="px-3 py-8 text-center text-sm text-slate-500">Nothing matches “{query}”.</p>
              )}
              {items.map((item, index) => {
                const header = item.group !== lastGroup ? item.group : null
                lastGroup = item.group
                return (
                  <div key={item.id}>
                    {header && <p className="px-3 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{header}</p>}
                    <button
                      type="button"
                      id={`cmd-${item.id}`}
                      role="option"
                      aria-selected={index === safeActive}
                      data-index={index}
                      onMouseMove={() => setActive(index)}
                      onClick={() => item.run()}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors',
                        index === safeActive ? 'bg-emerald-50 text-emerald-900' : 'text-slate-700',
                      )}
                    >
                      <span className={cn(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                        index === safeActive ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-500',
                      )}>
                        <item.icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{item.label}</span>
                        {item.chips && item.chips.length > 0 && (
                          <span className="mt-1 flex flex-wrap gap-1">
                            {item.chips.map((chip) => (
                              <span key={chip} className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">{chip}</span>
                            ))}
                          </span>
                        )}
                      </span>
                      {item.hint && <span className="shrink-0 text-[11px] text-slate-400">{item.hint}</span>}
                      {index === safeActive && (item.id === 'quick-add'
                        ? <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        : <ArrowRight className="h-3.5 w-3.5 shrink-0 text-emerald-600" />)}
                    </button>
                  </div>
                )
              })}
            </div>

            <div className="hidden items-center gap-4 border-t border-slate-100 bg-slate-50 px-4 py-2 text-[11px] text-slate-500 sm:flex">
              <span><kbd className="font-sans font-semibold">↑↓</kbd> move</span>
              <span><kbd className="font-sans font-semibold">Enter</kbd> open</span>
              <span><kbd className="font-sans font-semibold">?</kbd> all shortcuts</span>
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </PaletteContext.Provider>
  )
}

// ─── Shortcut list ───────────────────────────────────────────────────────────

function Key({ children }: { children: React.ReactNode }) {
  return <kbd className="inline-flex min-w-6 items-center justify-center rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 shadow-sm">{children}</kbd>
}

function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const general: Array<[React.ReactNode, string]> = [
    [<><Key>⌘</Key><Key>K</Key></>, 'Search and commands'],
    [<Key key="slash">/</Key>, 'Search and commands'],
    [<Key key="n">N</Key>, 'New task in plain words'],
    [<Key key="q">?</Key>, 'This list'],
    [<Key key="esc">Esc</Key>, 'Close a window'],
  ]

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[calc(100vw-1.5rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
        >
          <DialogPrimitive.Title className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Keyboard className="h-4 w-4 text-emerald-600" />Keyboard shortcuts
          </DialogPrimitive.Title>
          <p className="mt-1 text-xs text-slate-500">Shortcuts work anywhere except while you type in a field.</p>
          <div className="mt-5 grid gap-6 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">General</p>
              <ul className="space-y-2">
                {general.map(([keys, label]) => (
                  <li key={label + String(keys)} className="flex items-center justify-between gap-3 text-xs text-slate-700">
                    <span>{label}</span><span className="flex gap-1">{keys}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Go to (press G, then)</p>
              <ul className="space-y-2">
                {APP_PAGES.filter((page) => page.key).map((page) => (
                  <li key={page.href} className="flex items-center justify-between gap-3 text-xs text-slate-700">
                    <span>{page.label}</span><Key>{page.key!.toUpperCase()}</Key>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <DialogPrimitive.Close className="mt-6 w-full rounded-xl border border-slate-200 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50">
            Close
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
