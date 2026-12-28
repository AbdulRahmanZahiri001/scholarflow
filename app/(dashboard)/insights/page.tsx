'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { addDays, addWeeks, format, isSameDay, isSameWeek } from 'date-fns'
import {
  AlertTriangle, ArrowRight, CalendarClock, CheckCircle2, ChevronLeft, ChevronRight, Flame, NotebookPen, Target, Timer, Trophy,
} from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Textarea } from '@/components/ui/textarea'
import { BarChart } from '@/components/insights/bar-chart'
import { useAppStore } from '@/lib/app-store'
import { useAuth } from '@/lib/auth-context'
import { useFocus } from '@/lib/focus'
import { useWeeklyGoal } from '@/lib/preferences'
import { calculateStreak } from '@/lib/streak'
import { formatMinutes } from '@/lib/study-stats'
import { completedPerWeek, overdueNow, summarizeWeek, weekStart } from '@/lib/weekly-review'
import { cn, courseTextColor } from '@/lib/utils'

const PROMPTS = [
  { id: 'well', label: 'What went well this week?', placeholder: 'Finished the lab early, kept my focus streak…' },
  { id: 'hard', label: 'What got in the way?', placeholder: 'Too many late nights before the quiz…' },
  { id: 'next', label: 'One thing to do differently next week', placeholder: 'Start the essay on Monday, not Thursday…' },
] as const

type Reflection = Record<(typeof PROMPTS)[number]['id'], string>

function reflectionKey(userId: string | undefined, start: Date) {
  return `sf-reflection-${userId ?? 'demo'}-${format(start, 'yyyy-MM-dd')}`
}

function readReflection(key: string): Reflection {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<Reflection>
    return { well: saved.well ?? '', hard: saved.hard ?? '', next: saved.next ?? '' }
  } catch {
    return { well: '', hard: '', next: '' }
  }
}

export default function InsightsPage() {
  const { tasks, courses } = useAppStore()
  const { sessions } = useFocus()
  const { user } = useAuth()
  const [goal] = useWeeklyGoal()
  const [offset, setOffset] = useState(0)

  const now = useMemo(() => new Date(), [])
  const start = useMemo(() => addWeeks(weekStart(now), offset), [now, offset])
  const isThisWeek = offset === 0
  const summary = useMemo(() => summarizeWeek(tasks, sessions, courses, start), [courses, sessions, start, tasks])
  const previous = useMemo(() => summarizeWeek(tasks, sessions, courses, addWeeks(start, -1)), [courses, sessions, start, tasks])
  const trend = useMemo(() => completedPerWeek(tasks, addWeeks(now, offset), 8), [now, offset, tasks])
  const overdue = overdueNow(tasks)
  const streak = calculateStreak(tasks, sessions)
  const goalPercent = goal > 0 ? Math.min(100, Math.round((summary.focusTotal / goal) * 100)) : 0
  const finishedDelta = summary.completed.length - previous.completed.length

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6 lg:p-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Weekly Review</h1>
          <p className="mt-1 text-sm text-slate-500">
            {format(summary.start, 'MMM d')} to {format(addDays(summary.end, -1), 'MMM d, yyyy')}
            {isThisWeek && ' · this week'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" className="h-9 w-9" aria-label="Previous week" onClick={() => setOffset((value) => value - 1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" className="h-9" disabled={isThisWeek} onClick={() => setOffset(0)}>This week</Button>
          <Button variant="outline" size="icon" className="h-9 w-9" aria-label="Next week" disabled={isThisWeek} onClick={() => setOffset((value) => value + 1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          icon={CheckCircle2}
          label="Tasks finished"
          value={String(summary.completed.length)}
          detail={finishedDelta === 0
            ? 'Same as the week before'
            : `${Math.abs(finishedDelta)} ${finishedDelta > 0 ? 'more' : 'fewer'} than the week before`}
        />
        <StatTile
          icon={Timer}
          label="Focus time"
          value={formatMinutes(summary.focusTotal)}
          detail={goal > 0 ? `${goalPercent}% of your ${formatMinutes(goal)} goal` : `${summary.sessionsCount} sessions`}
        />
        <StatTile
          icon={CalendarClock}
          label="Due next week"
          value={String(summary.dueNextWeek.length)}
          detail={summary.dueNextWeek.length ? `First: ${format(summary.dueNextWeek[0].dueDate!, 'EEE, MMM d')}` : 'Nothing scheduled yet'}
        />
        <StatTile
          icon={isThisWeek && overdue.length ? AlertTriangle : Flame}
          label={isThisWeek && overdue.length ? 'Overdue now' : 'Study streak'}
          value={isThisWeek && overdue.length ? String(overdue.length) : `${streak} ${streak === 1 ? 'day' : 'days'}`}
          detail={isThisWeek && overdue.length ? 'Open the overdue list' : 'Days in a row with study'}
          href={isThisWeek && overdue.length ? '/tasks?filter=overdue' : undefined}
          tone={isThisWeek && overdue.length ? 'warn' : 'normal'}
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Focus time by day</CardTitle>
            <CardDescription>Minutes from the Focus Timer</CardDescription>
          </CardHeader>
          <CardContent className="px-5 pb-5 pt-6">
            <BarChart
              caption="Focus minutes for each day of the week"
              emptyText="No focus sessions this week. Start one from the Focus Timer."
              bars={summary.focusByDay.map((minutes, index) => {
                const day = addDays(summary.start, index)
                return {
                  key: String(index),
                  label: format(day, 'EEE'),
                  value: minutes,
                  description: `${format(day, 'EEEE')}: ${formatMinutes(minutes)}`,
                  highlight: isSameDay(day, now),
                }
              })}
            />
            {goal > 0 && (
              <div className="mt-5">
                <div className="mb-1.5 flex justify-between text-xs">
                  <span className="flex items-center gap-1 font-medium text-slate-700"><Target className="h-3.5 w-3.5 text-emerald-600" />Weekly goal</span>
                  <span className="text-slate-500">{formatMinutes(summary.focusTotal)} of {formatMinutes(goal)}</span>
                </div>
                <Progress value={goalPercent} className="h-2" indicatorClassName={goalPercent >= 100 ? 'bg-amber-500' : 'bg-emerald-600'} />
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Tasks finished per week</CardTitle>
            <CardDescription>The last 8 weeks</CardDescription>
          </CardHeader>
          <CardContent className="px-5 pb-5 pt-6">
            <BarChart
              caption="Tasks finished in each of the last 8 weeks"
              emptyText="Finished tasks will show here."
              bars={trend.map((week, index) => ({
                key: week.start.toISOString(),
                label: format(week.start, 'd'),
                // The month shows on the first bar and where it changes
                sublabel: index === 0 || week.start.getMonth() !== trend[index - 1].start.getMonth() ? format(week.start, 'MMM') : undefined,
                value: week.count,
                description: `Week of ${format(week.start, 'MMM d')}: ${week.count} ${week.count === 1 ? 'task' : 'tasks'}`,
                highlight: isSameWeek(week.start, summary.start, { weekStartsOn: 1 }),
              }))}
            />
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">By course</CardTitle>
          </CardHeader>
          <CardContent className="px-5 pb-5">
            {summary.byCourse.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">No course activity this week.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-500">
                      <th className="py-2 pr-3 font-semibold">Course</th>
                      <th className="py-2 pr-3 text-right font-semibold">Finished</th>
                      <th className="py-2 pr-3 text-right font-semibold">Still open</th>
                      <th className="py-2 text-right font-semibold">Focus</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.byCourse.map((row) => (
                      <tr key={row.course.id} className="border-b border-slate-50 last:border-0">
                        <td className="py-2.5 pr-3">
                          <Link href={`/courses?course=${row.course.id}`} className="flex items-center gap-2 hover:underline">
                            <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: row.course.color }} />
                            <span className="whitespace-nowrap font-semibold" style={{ color: courseTextColor(row.course.color) }}>{row.course.code}</span>
                            <span className="hidden truncate text-slate-500 sm:inline">{row.course.name}</span>
                          </Link>
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-slate-700">{row.completed}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-slate-700">{row.open}</td>
                        <td className="py-2.5 text-right tabular-nums text-slate-700">{row.focusMinutes ? formatMinutes(row.focusMinutes) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm"><Trophy className="h-4 w-4 text-amber-500" />Wins</CardTitle>
          </CardHeader>
          <CardContent className="px-5 pb-5">
            {summary.completed.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">Nothing finished yet. One small task counts.</p>
            ) : (
              <ul className="space-y-2">
                {summary.completed.slice(0, 8).map((task) => (
                  <li key={task.id} className="flex items-start gap-2 text-xs">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span className="min-w-0">
                      <span className="block truncate text-slate-700">{task.title}</span>
                      <span className="text-[10px] text-slate-500">{task.courseCode ?? 'General'} · {format(new Date(task.completedAt!), 'EEE')}</span>
                    </span>
                  </li>
                ))}
                {summary.completed.length > 8 && <li className="text-[11px] text-slate-500">and {summary.completed.length - 8} more</li>}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Coming up the week after</CardTitle>
            <CardDescription>{format(summary.end, 'MMM d')} to {format(addDays(summary.end, 6), 'MMM d')}</CardDescription>
          </CardHeader>
          <CardContent className="px-5 pb-5">
            {summary.stillOpen.length + summary.dueNextWeek.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">Nothing due. A good week to get ahead.</p>
            ) : (
              <ul className="space-y-1">
                {summary.stillOpen.length > 0 && (
                  <li className="pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wide text-rose-600">{isThisWeek ? 'Still due this week' : 'Was due this week, not done'}</li>
                )}
                {summary.stillOpen.map((task) => <TaskLine key={task.id} task={task} />)}
                {summary.dueNextWeek.length > 0 && summary.stillOpen.length > 0 && (
                  <li className="pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Next week</li>
                )}
                {summary.dueNextWeek.map((task) => <TaskLine key={task.id} task={task} />)}
              </ul>
            )}
          </CardContent>
        </Card>

        <ReflectionCard key={reflectionKey(user?.id, summary.start)} storageKey={reflectionKey(user?.id, summary.start)} />
      </div>
    </div>
  )
}

function StatTile({ icon: Icon, label, value, detail, href, tone = 'normal' }: {
  icon: typeof Timer
  label: string
  value: string
  detail: string
  href?: string
  tone?: 'normal' | 'warn'
}) {
  const body = (
    <Card className={cn('h-full transition-shadow', href && 'hover:shadow-md', tone === 'warn' && 'border-rose-200 bg-rose-50/40')}>
      <CardContent className="p-4">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          <Icon className={cn('h-3.5 w-3.5', tone === 'warn' ? 'text-rose-600' : 'text-emerald-600')} />{label}
        </div>
        <p className={cn('mt-2 text-2xl font-extrabold', tone === 'warn' ? 'text-rose-700' : 'text-slate-900')}>{value}</p>
        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">{detail}{href && <ArrowRight className="h-3 w-3" />}</p>
      </CardContent>
    </Card>
  )
  return href ? <Link href={href} className="block h-full">{body}</Link> : body
}

function TaskLine({ task }: { task: { id: string; title: string; courseCode?: string; courseColor?: string; dueDate?: Date } }) {
  return (
    <li>
      <Link href={`/tasks?task=${task.id}`} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-slate-50">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: task.courseColor ?? '#94a3b8' }} />
        <span className="min-w-0 flex-1 truncate text-slate-700">{task.title}</span>
        <span className="shrink-0 text-slate-500">{task.courseCode}</span>
        {task.dueDate && <span className="w-16 shrink-0 text-right font-medium text-slate-600">{format(task.dueDate, 'EEE d')}</span>}
      </Link>
    </li>
  )
}

function ReflectionCard({ storageKey }: { storageKey: string }) {
  const [values, setValues] = useState<Reflection>({ well: '', hard: '', next: '' })
  const [saved, setSaved] = useState(false)

  // Read after the first paint, so the server and browser draw the same page
  useEffect(() => {
    const timer = window.setTimeout(() => setValues(readReflection(storageKey)), 0)
    return () => window.clearTimeout(timer)
  }, [storageKey])

  function update(id: keyof Reflection, text: string) {
    const next = { ...values, [id]: text.slice(0, 1000) }
    setValues(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
      setSaved(true)
    } catch {
      setSaved(false)
    }
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm"><NotebookPen className="h-4 w-4 text-emerald-600" />Reflection</CardTitle>
        <CardDescription>Three short answers. They stay on this device{saved ? ' and are saved as you type' : ''}.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 px-5 pb-5">
        {PROMPTS.map((prompt) => (
          <div key={prompt.id}>
            <label htmlFor={`reflect-${prompt.id}`} className="mb-1 block text-xs font-medium text-slate-700">{prompt.label}</label>
            <Textarea
              id={`reflect-${prompt.id}`}
              rows={2}
              value={values[prompt.id]}
              placeholder={prompt.placeholder}
              onChange={(event) => update(prompt.id, event.target.value)}
              className="resize-none text-sm"
            />
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
