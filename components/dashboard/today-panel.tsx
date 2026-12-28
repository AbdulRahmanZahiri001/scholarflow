'use client'

import Link from 'next/link'
import { differenceInCalendarDays, format } from 'date-fns'
import { ArrowRight, BookOpen, CheckCircle2, Circle, GraduationCap, Target, Timer, Upload, X } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { useAppStore } from '@/lib/app-store'
import { useFocus } from '@/lib/focus'
import { PREFERENCE_KEYS, useBooleanPreference, useWeeklyGoal } from '@/lib/preferences'
import { formatMinutes, minutesThisWeek } from '@/lib/study-stats'
import { cn } from '@/lib/utils'

/** Days left until the next exam or quiz, and this week's focus time against the goal */
export function TodayPanel() {
  const { tasks } = useAppStore()
  const { sessions } = useFocus()
  const [goal] = useWeeklyGoal()
  const now = new Date()

  const nextExam = tasks
    .filter((task) => (task.type === 'exam' || task.type === 'quiz') && task.status !== 'completed' && task.dueDate && task.dueDate >= now)
    .sort((first, second) => first.dueDate!.getTime() - second.dueDate!.getTime())[0]
  const daysLeft = nextExam?.dueDate ? differenceInCalendarDays(nextExam.dueDate, now) : null
  const focused = minutesThisWeek(sessions, now)
  const goalPercent = goal > 0 ? Math.min(100, Math.round((focused / goal) * 100)) : 0

  return (
    <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Card className="border border-slate-100 shadow-sm">
        <CardContent className="flex items-center gap-4 p-4">
          {nextExam && daysLeft !== null ? (
            <>
              <div
                className={cn(
                  'flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl',
                  daysLeft <= 2 ? 'bg-rose-50 text-rose-700' : daysLeft <= 7 ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700',
                )}
              >
                <span className="text-xl font-extrabold leading-none">{daysLeft}</span>
                <span className="mt-0.5 text-[9px] font-semibold uppercase">{daysLeft === 1 ? 'day' : 'days'}</span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {daysLeft === 0 ? `${nextExam.type === 'quiz' ? 'Quiz' : 'Exam'} today` : `Next ${nextExam.type === 'quiz' ? 'quiz' : 'exam'}`}
                </p>
                <Link href={`/tasks?task=${nextExam.id}`} className="block truncate text-sm font-semibold text-slate-800 hover:underline">
                  {nextExam.title}
                </Link>
                <p className="text-[11px] text-slate-500">
                  {nextExam.courseCode ? `${nextExam.courseCode} · ` : ''}{format(nextExam.dueDate!, 'EEE, MMM d · h:mm a')}
                </p>
              </div>
              <Link
                href={`/focus${nextExam.courseId ? `?course=${nextExam.courseId}` : ''}`}
                className="hidden shrink-0 items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-emerald-800 sm:flex"
              >
                <Timer className="h-3 w-3" />Study
              </Link>
            </>
          ) : (
            <>
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                <GraduationCap className="h-6 w-6" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Next exam</p>
                <p className="text-sm font-semibold text-slate-800">No exams coming up</p>
                <p className="text-[11px] text-slate-500">Import a syllabus to add exam dates.</p>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card className="border border-slate-100 shadow-sm">
        <CardContent className="flex items-center gap-4 p-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
            <Target className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Focus this week</p>
              <p className="text-[11px] text-slate-500">{goal > 0 ? `${goalPercent}%` : ''}</p>
            </div>
            <p className="text-sm font-semibold text-slate-800">
              {formatMinutes(focused)}{goal > 0 && <span className="font-normal text-slate-500"> of {formatMinutes(goal)}</span>}
            </p>
            {goal > 0 ? (
              <Progress value={goalPercent} className="mt-1.5 h-1.5" indicatorClassName={goalPercent >= 100 ? 'bg-amber-500' : 'bg-emerald-600'} />
            ) : (
              <Link href="/settings" className="text-[11px] text-emerald-700 hover:underline">Set a weekly goal</Link>
            )}
          </div>
          <Link href="/insights" className="hidden shrink-0 items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline sm:flex">
            Review <ArrowRight className="h-3 w-3" />
          </Link>
        </CardContent>
      </Card>
    </div>
  )
}

/** The first steps for a new account. Hidden once all are done, or when dismissed. */
export function GettingStarted() {
  const { courses, tasks, notes } = useAppStore()
  const { sessions } = useFocus()
  const [dismissed, setDismissed] = useBooleanPreference(PREFERENCE_KEYS.checklistDismissed)

  const steps = [
    { done: courses.length > 0, label: 'Add a course', href: '/courses', icon: BookOpen },
    { done: courses.some((course) => course.syllabusUploaded), label: 'Import a syllabus', href: '/courses?import=1', icon: Upload },
    { done: tasks.length > 0, label: 'Add a task', href: '/tasks?compose=1', icon: CheckCircle2 },
    { done: sessions.length > 0, label: 'Finish a focus session', href: '/focus', icon: Timer },
    { done: notes.length > 0, label: 'Write a note', href: '/notes?compose=1', icon: BookOpen },
  ]
  const doneCount = steps.filter((step) => step.done).length
  if (dismissed || doneCount === steps.length) return null

  return (
    <Card className="mb-6 border border-emerald-100 bg-emerald-50/40 shadow-sm">
      <CardContent className="p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-slate-800">Getting started</p>
            <p className="text-[11px] text-slate-500">{doneCount} of {steps.length} done</p>
          </div>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Hide getting started"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <Progress value={(doneCount / steps.length) * 100} className="mb-3 h-1.5" indicatorClassName="bg-emerald-600" />
        <ul className="flex flex-wrap gap-1.5">
          {steps.map((step) => (
            <li key={step.label}>
              <Link
                href={step.href}
                className={cn(
                  'flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                  step.done ? 'border-transparent text-slate-500' : 'border-emerald-200 bg-white text-slate-800 shadow-sm hover:border-emerald-400',
                )}
              >
                {step.done ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" /> : <Circle className="h-3.5 w-3.5 shrink-0 text-slate-300" />}
                <span className={cn(step.done && 'line-through decoration-slate-300')}>{step.label}</span>
                {step.done && <span className="sr-only">(done)</span>}
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
