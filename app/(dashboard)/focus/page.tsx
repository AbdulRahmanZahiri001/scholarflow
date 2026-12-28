'use client'

import { Suspense, useState } from 'react'
import Link from 'next/link'
import { format, startOfDay, subDays } from 'date-fns'
import { Coffee, Pause, Play, Square, Target, Timer, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useAppStore } from '@/lib/app-store'
import { formatClock, useFocus } from '@/lib/focus'
import { cn } from '@/lib/utils'
import { useWeeklyGoal } from '@/lib/preferences'
import { formatMinutes, minutesThisWeek } from '@/lib/study-stats'
import { useUrlAction } from '@/lib/use-url-action'
import { Progress } from '@/components/ui/progress'

const LENGTHS = [15, 25, 45, 60]
const NO_COURSE = 'none'
const RING = 2 * Math.PI * 90

export default function FocusPage() {
  return (
    <Suspense fallback={<div className="p-4 text-sm text-slate-500 sm:p-6 lg:p-8">Loading focus timer…</div>}>
      <FocusPageContent />
    </Suspense>
  )
}

function FocusPageContent() {
  const { courses, dataMode } = useAppStore()
  const [goal] = useWeeklyGoal()
  const { timer, secondsLeft, sessions, start, pause, resume, finish, cancel } = useFocus()
  const [minutes, setMinutes] = useState(25)
  const [courseId, setCourseId] = useState(NO_COURSE)

  // A course page links here with ?course=<id> to pick that course
  useUrlAction('course', (id) => {
    if (courses.some((item) => item.id === id)) setCourseId(id)
    return true
  })

  const running = timer?.endsAt !== undefined
  const total = (timer?.minutes ?? minutes) * 60
  const shown = timer ? secondsLeft : total
  const course = courses.find((item) => item.id === timer?.courseId)

  const today = startOfDay(new Date())
  const week = Array.from({ length: 7 }, (_, index) => {
    const day = subDays(today, 6 - index)
    const key = format(day, 'yyyy-MM-dd')
    return {
      key,
      day,
      minutes: sessions.filter((session) => format(session.startedAt, 'yyyy-MM-dd') === key).reduce((sum, session) => sum + session.minutes, 0),
    }
  })
  const weekTotal = week.reduce((sum, day) => sum + day.minutes, 0)
  const sinceMonday = minutesThisWeek(sessions)
  const goalPercent = goal > 0 ? Math.min(100, Math.round((sinceMonday / goal) * 100)) : 0
  const longest = Math.max(1, ...week.map((day) => day.minutes))

  const weekStart = subDays(today, 6)
  const byCourse = new Map<string, number>()
  for (const session of sessions) {
    if (session.startedAt < weekStart) continue
    const name = courses.find((item) => item.id === session.courseId)?.code ?? 'Other study'
    byCourse.set(name, (byCourse.get(name) ?? 0) + session.minutes)
  }

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8">
      <h1 className="text-2xl font-bold text-slate-900">Focus Timer</h1>
      <p className="mt-1 text-sm text-slate-500">Study without distractions, then take a short break. Your study time counts toward your streak.</p>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardContent className="flex flex-col items-center p-6">
            <div className="relative h-56 w-56">
              <svg viewBox="0 0 200 200" className="h-full w-full -rotate-90" aria-hidden="true">
                <circle cx="100" cy="100" r="90" fill="none" strokeWidth="10" className="stroke-slate-100 dark:stroke-slate-700" />
                <circle
                  cx="100" cy="100" r="90" fill="none" strokeWidth="10" strokeLinecap="round"
                  className={cn('transition-[stroke-dashoffset] duration-500', timer?.kind === 'break' ? 'stroke-amber-500' : 'stroke-emerald-600')}
                  strokeDasharray={RING}
                  strokeDashoffset={RING * (1 - shown / total)}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-5xl font-bold tabular-nums text-slate-900" role="timer">{formatClock(shown)}</span>
                <span className="mt-1 max-w-36 truncate text-sm text-slate-500">
                  {!timer ? 'Ready' : !running ? 'Paused' : timer.kind === 'break' ? 'Break' : course?.code ?? 'Focus'}
                </span>
              </div>
            </div>

            {timer ? (
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                <Button variant="gradient" className="h-11 gap-2 px-6" onClick={running ? pause : resume}>
                  {running ? <><Pause />Pause</> : <><Play />Continue</>}
                </Button>
                {timer.kind === 'focus' && (
                  <Button variant="outline" className="h-11 gap-2" onClick={finish}><Square />Finish and save</Button>
                )}
                <Button
                  variant="ghost"
                  className="h-11 gap-2"
                  onClick={() => {
                    if (timer.kind === 'break' || window.confirm('Stop this timer without saving the time?')) cancel()
                  }}
                >
                  <X />{timer.kind === 'break' ? 'Skip break' : 'Discard'}
                </Button>
              </div>
            ) : (
              <div className="mt-6 w-full max-w-sm space-y-4">
                <div>
                  <p className="mb-1.5 text-xs font-medium text-slate-600">Length</p>
                  <div className="grid grid-cols-4 gap-2">
                    {LENGTHS.map((length) => (
                      <Button key={length} variant={minutes === length ? 'default' : 'outline'} className="h-10 px-0" aria-pressed={minutes === length} onClick={() => setMinutes(length)}>
                        {length} min
                      </Button>
                    ))}
                  </div>
                </div>
                <div>
                  <Label htmlFor="focus-course" className="mb-1.5 block text-xs font-medium">Course</Label>
                  <Select value={courseId} onValueChange={setCourseId}>
                    <SelectTrigger id="focus-course" className="h-10"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_COURSE}>No course</SelectItem>
                      {courses.filter((item) => item.status === 'active').map((item) => (
                        <SelectItem key={item.id} value={item.id}>{item.code}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex gap-2">
                  <Button variant="gradient" className="h-11 flex-1 gap-2" onClick={() => start(minutes, courseId === NO_COURSE ? undefined : courseId)}>
                    <Play />Start focus
                  </Button>
                  <Button variant="outline" className="h-11 gap-2" onClick={() => start(5, undefined, 'break')}><Coffee />5 min break</Button>
                </div>
              </div>
            )}
            <p className="mt-4 text-center text-xs text-slate-500">You can open other pages or refresh. The timer keeps going.</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <h2 className="text-sm font-semibold text-slate-800">Last 7 days</h2>
            <div className="mt-3 flex gap-8">
              <div><p className="text-2xl font-bold text-slate-900">{formatMinutes(week[6].minutes)}</p><p className="text-xs text-slate-500">Today</p></div>
              <div><p className="text-2xl font-bold text-slate-900">{formatMinutes(weekTotal)}</p><p className="text-xs text-slate-500">This week</p></div>
            </div>
            <ul className="mt-6 flex h-36 items-end gap-2">
              {week.map(({ key, day, minutes: studied }) => (
                <li key={key} className="flex h-full flex-1 flex-col items-center justify-end gap-1" aria-label={`${format(day, 'EEEE')}: ${formatMinutes(studied)}`}>
                  <span className="text-[11px] tabular-nums text-slate-500">{studied || ''}</span>
                  <span
                    className={cn('w-full max-w-10 rounded-t-md', studied ? 'bg-emerald-600' : 'bg-slate-100')}
                    style={{ height: `${Math.max(3, (studied / longest) * 75)}%` }}
                  />
                  <span className="text-[11px] text-slate-500">{format(day, 'EEEEEE')}</span>
                </li>
              ))}
            </ul>
            {byCourse.size > 0 ? (
              <ul className="mt-6 space-y-2 border-t border-slate-100 pt-4">
                {[...byCourse].sort((a, b) => b[1] - a[1]).map(([name, studied]) => (
                  <li key={name} className="flex justify-between text-sm">
                    <span className="truncate text-slate-600">{name}</span>
                    <span className="font-semibold text-slate-800">{formatMinutes(studied)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-6 flex items-center gap-2 border-t border-slate-100 pt-4 text-sm text-slate-500">
                <Timer className="h-4 w-4 shrink-0" />Finish your first focus session to see your study time.
              </p>
            )}
            <div className="mt-6 rounded-xl border border-slate-100 p-4">
              <div className="mb-2 flex items-center justify-between gap-2 text-sm">
                <span className="flex items-center gap-1.5 font-semibold text-slate-800"><Target className="h-4 w-4 text-emerald-600" />Weekly goal</span>
                {goal > 0
                  ? <span className="text-xs text-slate-500">{formatMinutes(sinceMonday)} of {formatMinutes(goal)} since Monday</span>
                  : <Link href="/settings" className="text-xs font-medium text-emerald-700 hover:underline">Set a goal</Link>}
              </div>
              {goal > 0 && (
                <>
                  <Progress value={goalPercent} className="h-2" indicatorClassName={goalPercent >= 100 ? 'bg-amber-500' : 'bg-emerald-600'} />
                  <p className="mt-2 text-xs text-slate-500">
                    {goalPercent >= 100 ? 'Goal reached this week. Nice work.' : `${formatMinutes(Math.max(0, goal - sinceMonday))} to go.`}
                    {' '}<Link href="/settings" className="font-medium text-emerald-700 hover:underline">Change</Link>
                  </p>
                </>
              )}
            </div>
            {dataMode === 'demo' && <p className="mt-4 text-xs text-slate-500">Sign in to save your study time.</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
