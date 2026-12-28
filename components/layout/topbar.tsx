'use client'

import { Bell, Search, Plus, ChevronDown, Menu, Timer } from 'lucide-react'
import { useCommandPalette } from '@/components/command-palette'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn, getInitials, getDueDateStatus, getEffectiveTaskStatus } from '@/lib/utils'
import { useAuth } from '@/lib/auth-context'
import { useAppStore } from '@/lib/app-store'
import { formatClock, useFocus } from '@/lib/focus'
import { format } from 'date-fns'
import Link from 'next/link'

interface TopbarProps {
  onMobileMenuClick?: () => void
}

export function Topbar({ onMobileMenuClick }: TopbarProps) {
  const router = useRouter()
  const { profile, signOut } = useAuth()
  const { tasks } = useAppStore()
  const { timer, secondsLeft } = useFocus()
  const { open: openPalette } = useCommandPalette()
  const now = new Date()

  const urgentTasks = tasks.filter((task) => {
    if (!task.dueDate || task.status === 'completed') return false
    const status = getDueDateStatus(task.dueDate)
    return status === 'urgent' || status === 'overdue'
  })

  const displayName = profile?.name ?? 'Student'
  const displayEmail = profile?.email ?? ''
  const displayMajor = profile?.major ?? ''
  const displayYear = profile?.year_of_study ? `Year ${profile.year_of_study}` : ''

  async function handleSignOut() {
    await signOut()
    router.push('/login')
    router.refresh()
  }

  return (
    <header className="sticky top-0 z-40 flex h-16 items-center gap-3 border-b border-slate-100 bg-white/80 px-4 backdrop-blur-sm sm:gap-4 sm:px-6">
      {/* Hamburger — mobile only */}
      <button
        onClick={onMobileMenuClick}
        aria-label="Open menu"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden"
      >
        <Menu className="h-5 w-5" />
      </button>

      <div className="hidden xl:block">
        <p className="text-xs font-medium text-slate-500">
          {format(now, 'EEEE, MMMM d, yyyy')}
        </p>
      </div>

      <button
        type="button"
        onClick={() => openPalette('search')}
        aria-label="Search and commands"
        aria-keyshortcuts="Meta+K Control+K /"
        className="mx-auto flex h-9 min-w-0 max-w-sm flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-left text-xs text-slate-500 transition-colors hover:border-emerald-300 hover:bg-white"
      >
        <Search className="h-3.5 w-3.5 shrink-0" />
        <span className="flex-1 truncate">Search or jump to…</span>
        <kbd className="hidden rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-500 lg:block">⌘K</kbd>
      </button>

      <div className="ml-auto flex items-center gap-2">
        {timer && (
          <Link
            href="/focus"
            aria-label={`${timer.kind === 'focus' ? 'Focus' : 'Break'} timer, ${formatClock(secondsLeft)} left`}
            className="flex h-9 items-center gap-1.5 rounded-full bg-emerald-50 px-3 text-xs font-bold tabular-nums text-emerald-700"
          >
            <Timer className={cn('h-3.5 w-3.5', timer.endsAt === undefined && 'opacity-50')} />
            {formatClock(secondsLeft)}
          </Link>
        )}
        <Button
          variant="gradient"
          size="sm"
          className="hidden sm:flex h-8 text-xs gap-1.5"
          onClick={() => openPalette('task')}
          aria-keyshortcuts="N"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Task
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Notifications" className="relative h-10 w-10 text-slate-500">
              <Bell className="h-4 w-4" />
              {urgentTasks.length > 0 && (
                <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-emerald-600 px-1 text-[10px] font-bold leading-4 text-white">
                  {urgentTasks.length}
                </span>
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72">
            <DropdownMenuLabel>Notifications</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {urgentTasks.slice(0, 3).map((task) => (
              <DropdownMenuItem key={task.id} asChild>
                <Link href={getEffectiveTaskStatus(task) === 'overdue' ? '/tasks?filter=overdue' : '/tasks'} className="flex flex-col items-start">
                  <span className="text-xs font-semibold text-slate-800">{task.title}</span>
                  <span className="text-[11px] text-slate-500">
                    {getEffectiveTaskStatus(task) === 'overdue' ? 'Overdue' : 'Due within 24 hours'} · {task.courseCode ?? 'General'}
                  </span>
                </Link>
              </DropdownMenuItem>
            ))}
            {urgentTasks.length === 0 && (
              <DropdownMenuItem asChild>
                <Link href="/tasks" className="text-xs text-slate-500">No urgent alerts. View all tasks.</Link>
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/tasks" className="text-xs font-medium text-emerald-700">Open Task Center</Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" aria-label="Account menu" className="flex h-10 items-center gap-2 rounded-xl px-2">
              <Avatar className="h-7 w-7">
                {profile?.avatar_url && <AvatarImage src={profile.avatar_url} alt={displayName} />}
                <AvatarFallback className="text-[10px] bg-gradient-to-br from-emerald-500 to-green-500 text-white">
                  {getInitials(displayName)}
                </AvatarFallback>
              </Avatar>
              <div className="hidden text-left sm:block">
                <p className="text-xs font-semibold text-slate-700">{displayName}</p>
                <p className="text-[10px] text-slate-500">
                  {[displayYear, displayMajor].filter(Boolean).join(' · ') || 'Student'}
                </p>
              </div>
              <ChevronDown className="hidden h-3 w-3 text-slate-500 sm:block" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="font-normal">
              <div className="flex flex-col space-y-1">
                <p className="text-sm font-semibold text-slate-900">{displayName}</p>
                <p className="text-xs text-slate-500">{displayEmail}</p>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/settings">Profile &amp; Settings</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/grades">Academic Record</Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-rose-600 focus:text-rose-600"
              onClick={handleSignOut}
            >
              Sign Out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
