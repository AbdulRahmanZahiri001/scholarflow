'use client'

import { motion } from 'framer-motion'
import { format, formatDistanceToNow } from 'date-fns'
import {
  BookOpen, TrendingUp,
  ChevronRight,
  FileText, Clock, ArrowRight,
  AlertCircle, CheckCircle2, Sparkles, PlusCircle, Upload, Brain,
} from 'lucide-react'
import Link from 'next/link'
import { toast } from 'sonner'
import { GettingStarted, TodayPanel } from '@/components/dashboard/today-panel'
import { planToday } from '@/lib/today-plan'
import { formatMinutes } from '@/lib/study-stats'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { formatRelativeDate, getEffectiveTaskStatus, getGradeColor, cn, courseTextColor, percentToLetter } from '@/lib/utils'
import { useAppStore } from '@/lib/app-store'
import { useFocus } from '@/lib/focus'
import { useAuth } from '@/lib/auth-context'
import { calculateStreak } from '@/lib/streak'
import { detectConflicts } from '@/lib/conflicts'
import { Flame, AlertTriangle, CalendarRange, Timer } from 'lucide-react'

const fade = {
  hidden: { opacity: 0, y: 12 },
  show: (i: number) => ({ opacity: 1, y: 0, transition: { duration: 0.35, ease: 'easeOut', delay: i * 0.06 } }),
}


// One color per letter family, matching the legend under the chart
function gradeLetterAndColor(pct: number): { letter: string; barColor: string; textColor: string } {
  const letter = percentToLetter(pct)
  if (pct >= 80) return { letter, barColor: '#047857', textColor: 'text-emerald-600' }
  if (pct >= 65) return { letter, barColor: '#2563eb', textColor: 'text-blue-600' }
  if (pct >= 55) return { letter, barColor: '#b45309', textColor: 'text-amber-600' }
  if (pct >= 50) return { letter, barColor: '#c2410c', textColor: 'text-orange-600' }
  return { letter, barColor: '#be123c', textColor: 'text-rose-600' }
}

export default function DashboardPage() {
  const { tasks, courses, updateTask } = useAppStore()
  const { profile } = useAuth()
  const { sessions } = useFocus()
  const streak = calculateStreak(tasks, sessions)
  const conflicts = detectConflicts(tasks)
  const now = new Date()
  const hour = now.getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

  const activeCourses = courses.filter((c) => c.status === 'active')
  const activeTasks = tasks.filter((t) => t.status !== 'completed')
  const overdueCount = tasks.filter((task) => getEffectiveTaskStatus(task) === 'overdue').length
  const completedCount = tasks.filter((t) => t.status === 'completed').length
  const completionRate = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0
  const gradedCourses = activeCourses.filter((course) => course.currentGrade !== undefined)
  const avgGrade = gradedCourses.length > 0
    ? gradedCourses.reduce((sum, course) => sum + (course.currentGrade ?? 0), 0) / gradedCourses.length
    : (profile?.gpa ?? 0) * 25
  const topCourses = [...gradedCourses]
    .sort((first, second) => (second.currentGrade ?? 0) - (first.currentGrade ?? 0))
    .slice(0, 4)
  const firstName = profile?.name?.trim().split(/\s+/)[0] || 'Student'

  function completeTask(id: string, title: string) {
    const before = tasks.find((task) => task.id === id)
    if (!before) return
    updateTask(id, { status: 'completed', completedAt: new Date() })
    toast.success(`Done: ${title}`, {
      action: { label: 'Undo', onClick: () => updateTask(id, { status: before.status, completedAt: before.completedAt }) },
    })
  }

  const plan = planToday(tasks, now)
  const plannedMinutes = plan.reduce((sum, item) => sum + item.minutes, 0)

  const upcomingTasks = activeTasks
    .filter((t) => t.dueDate)
    .sort((a, b) => a.dueDate!.getTime() - b.dueDate!.getTime())
    .slice(0, 5)

  const statCards = [
    {
      title: 'Active Courses',
      value: String(activeCourses.length),
      sub: profile?.semester || 'current term',
    },
    {
      title: 'Pending Tasks',
      value: String(activeTasks.length),
      sub: overdueCount > 0 ? `${overdueCount} overdue` : 'None overdue',
    },
    {
      title: 'Avg Grade',
      value: `${Math.round(avgGrade)}%`,
      sub: gradedCourses.length > 0 ? `${gradedCourses.length} course${gradedCourses.length > 1 ? 's' : ''} graded` : 'No grades yet',
    },
    {
      title: 'Completion',
      value: `${completionRate}%`,
      sub: `${completedCount} of ${tasks.length} tasks done`,
    },
  ]

  const recentActivities = [
    ...tasks
      .filter((task) => task.status === 'completed')
      .sort((first, second) => (second.completedAt?.getTime() ?? 0) - (first.completedAt?.getTime() ?? 0))
      .slice(0, 3)
      .map((task) => ({
        text: `Completed — ${task.title}`,
        time: task.completedAt ? `${formatDistanceToNow(task.completedAt)} ago` : task.courseCode || 'Task',
        icon: CheckCircle2,
        color: 'text-emerald-600',
        bg: 'bg-emerald-50',
      })),
    ...(overdueCount > 0 ? [{
      text: `${overdueCount} task${overdueCount > 1 ? 's are' : ' is'} overdue`,
      time: 'Needs attention',
      icon: AlertCircle,
      color: 'text-rose-600',
      bg: 'bg-rose-50',
    }] : []),
    ...activeTasks.slice(0, 2).map((task) => ({
      text: `Upcoming — ${task.title}`,
      time: task.dueDate ? formatRelativeDate(task.dueDate) : task.courseCode || 'Task',
      icon: Clock,
      color: 'text-amber-600',
      bg: 'bg-amber-50',
    })),
    ...activeCourses.filter((course) => course.syllabusUploaded).slice(0, 2).map((course) => ({
      text: `Syllabus imported — ${course.code}`,
      time: `${course.gradingBreakdown?.length ?? 0} grade categories`,
      icon: FileText,
      color: 'text-blue-600',
      bg: 'bg-blue-50',
    })),
  ].slice(0, 5)

  if (recentActivities.length === 0) {
    recentActivities.push({
      text: 'Add a course or task to get started',
      time: 'Your activity will appear here',
      icon: BookOpen,
      color: 'text-emerald-600',
      bg: 'bg-emerald-50',
    })
  }

  // Calendar: next 7 days, show which have tasks due
  const calDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() + i)
    const hasTasks = activeTasks.some((t) => t.dueDate && format(new Date(t.dueDate), 'yyyy-MM-dd') === format(d, 'yyyy-MM-dd'))
    return { d, hasTasks, isToday: i === 0 }
  })

  return (
    <div className="p-4 sm:p-6 lg:p-8">

      {/* ── Header ─────────────────────────────────────────────────── */}
      <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}
        className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {greeting}, {firstName}!
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {format(now, "MMMM d, yyyy")} · {profile?.semester || 'Current semester'}
          </p>
        </div>
        <div className="hidden items-center gap-2 sm:flex">
          <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-500 font-medium">
            {format(now, "MMM d")} — {format(new Date(now.getTime() + 7 * 86400000), "MMM d, yyyy")}
          </span>
        </div>
      </motion.div>

      {/* ── Get Started banner (new accounts only) ─────────────────── */}
      {activeCourses.length === 0 && (
        <motion.div custom={0} variants={fade} initial="hidden" animate="show"
          className="mb-6 overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-600 to-green-500 p-px shadow-lg shadow-emerald-500/20">
          <div className="rounded-[15px] bg-gradient-to-br from-emerald-600/90 to-green-500/90 px-6 py-5">
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/20">
                <Sparkles className="h-5 w-5 text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="text-base font-bold text-white">Welcome to ScholarFlow! Let&apos;s get you set up.</h2>
                <p className="mt-0.5 text-sm text-white/75">Add your courses, upload your syllabus, and let AI organize your semester in minutes.</p>
                <div className="mt-4 flex flex-wrap gap-2.5">
                  <Link href="/courses" className="flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-emerald-700 shadow hover:bg-emerald-50 transition-colors"><PlusCircle className="h-3.5 w-3.5" /> Add Courses</Link>
                  <Link href="/courses?import=1" className="flex items-center gap-1.5 rounded-lg bg-white/20 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/30 transition-colors"><Upload className="h-3.5 w-3.5" /> Import Syllabus</Link>
                  <Link href="/ai-assistant" className="flex items-center gap-1.5 rounded-lg bg-white/20 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/30 transition-colors"><Brain className="h-3.5 w-3.5" /> Ask AI Anything</Link>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      )}

      {/* ── Streak + conflict banners ───────────────────────────────── */}
      <div className="mb-4 flex flex-col gap-2">
        {streak > 0 && (
          <motion.div custom={0} variants={fade} initial="hidden" animate="show"
            className="flex items-center gap-3 rounded-2xl bg-gradient-to-r from-orange-500 to-amber-500 px-4 py-3 text-white">
            <Flame className="h-5 w-5 text-yellow-200 shrink-0" />
            <div className="flex-1 min-w-0">
              <span className="text-sm font-bold">{streak} day streak!</span>
              <span className="ml-2 text-xs text-white/70">Finish a task or a focus session every day to keep it.</span>
            </div>
            <Link href="/study-planner" className="shrink-0 flex items-center gap-1 rounded-lg bg-white/20 px-2.5 py-1 text-xs font-semibold hover:bg-white/30 transition-colors">
              View Planner <CalendarRange className="h-3 w-3" />
            </Link>
          </motion.div>
        )}
        {conflicts.length > 0 && (
          <motion.div custom={1} variants={fade} initial="hidden" animate="show"
            className="flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3">
            <AlertTriangle className="h-5 w-5 text-red-500 shrink-0" />
            <div className="flex-1 min-w-0">
              <span className="text-sm font-bold text-red-800">{conflicts.length} schedule conflict{conflicts.length > 1 ? 's' : ''} detected</span>
              <span className="ml-2 text-xs text-red-500">{conflicts[0].taskA.title} &amp; {conflicts[0].taskB.title} are too close.</span>
            </div>
            <Link href="/study-planner" className="shrink-0 flex items-center gap-1 rounded-lg bg-red-100 border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-200 transition-colors">
              Fix Schedule <CalendarRange className="h-3 w-3" />
            </Link>
          </motion.div>
        )}
      </div>

      {activeCourses.length > 0 && <GettingStarted />}
      <TodayPanel />

      {/* ── Stat Cards ──────────────────────────────────────────────── */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {statCards.map((s, i) => (
          <motion.div key={s.title} custom={i} variants={fade} initial="hidden" animate="show">
            <Card className="border border-slate-100 shadow-sm">
              <CardContent className="p-5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{s.title}</p>
                <p className="mt-2 text-3xl font-extrabold text-slate-900" style={{ fontVariantNumeric: 'tabular-nums' }}>{s.value}</p>
                <p className="mt-2 text-[11px] text-slate-500">{s.sub}</p>
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>

      {/* ── Main grid ───────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">

        {/* Course Grade Snapshot */}
        <motion.div custom={4} variants={fade} initial="hidden" animate="show" className="lg:col-span-2">
          <Card className="border border-slate-100 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-semibold text-slate-800">Course Grades</CardTitle>
              <Button asChild variant="ghost" size="sm" className="h-7 gap-1 text-xs text-emerald-600 hover:text-emerald-700 px-2">
                  <Link href="/grades">Calculator <ChevronRight className="h-3 w-3" /></Link>
                </Button>
            </CardHeader>
            <CardContent className="px-5 pb-5">
              {gradedCourses.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <TrendingUp className="h-8 w-8 text-slate-200 mb-2" />
                  <p className="text-xs font-medium text-slate-500">No grades recorded yet</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">Enter grades in the Grade Calculator to see your snapshot here.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {gradedCourses.map((course) => {
                    const pct = course.currentGrade ?? 0
                    const { letter, barColor, textColor } = gradeLetterAndColor(pct)
                    return (
                      <div key={course.id} className="flex items-center gap-3">
                        <div className="w-20 shrink-0 text-right">
                          <span className="text-[11px] font-bold text-slate-600 truncate">{course.code}</span>
                        </div>
                        <div className="flex-1 relative h-5 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="absolute inset-y-0 left-0 rounded-full transition-all duration-500"
                            style={{ width: `${pct}%`, backgroundColor: barColor }}
                          />
                          <span className="absolute inset-0 flex items-center pl-2.5 text-[10px] font-bold text-white">
                            {pct.toFixed(1)}%
                          </span>
                        </div>
                        <div className="w-9 shrink-0 text-center">
                          <span className={cn('text-[11px] font-extrabold', textColor)}>{letter}</span>
                        </div>
                      </div>
                    )
                  })}
                  <div className="mt-2 flex items-center gap-4 pt-2 border-t border-slate-50">
                    {[{ label: 'A', color: '#047857' }, { label: 'B', color: '#2563eb' }, { label: 'C', color: '#b45309' }, { label: 'D/F', color: '#be123c' }].map((g) => (
                      <span key={g.label} className="flex items-center gap-1 text-[10px] text-slate-500">
                        <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: g.color }} />
                        {g.label}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>

        {/* Recent Activities */}
        <motion.div custom={5} variants={fade} initial="hidden" animate="show">
          <Card className="border border-slate-100 shadow-sm h-full">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-semibold text-slate-800">Recent Activity</CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4 space-y-3">
              {recentActivities.map((a, i) => (
                <div key={i} className="flex items-start gap-3">
                  <div className={cn('mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg', a.bg)}>
                    <a.icon className={cn('h-3.5 w-3.5', a.color)} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-medium text-slate-700 leading-snug">{a.text}</p>
                    <p className="mt-0.5 text-[10px] text-slate-500">{a.time}</p>
                  </div>
                </div>
              ))}
              <Link href="/tasks" className="mt-1 block w-full text-center text-[11px] font-medium text-emerald-600 transition-colors hover:text-emerald-700">
                View All →
              </Link>
            </CardContent>
          </Card>
        </motion.div>

        {/* Top Courses / Grade Overview */}
        <motion.div custom={6} variants={fade} initial="hidden" animate="show" className="lg:col-span-1">
          <Card className="border border-slate-100 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-semibold text-slate-800">Top Courses</CardTitle>
              <Button asChild variant="ghost" size="sm" className="h-7 gap-1 text-xs text-emerald-600 hover:text-emerald-700 px-2">
                  <Link href="/grades">Details <ChevronRight className="h-3 w-3" /></Link>
                </Button>
            </CardHeader>
            <CardContent className="px-4 pb-4 space-y-3">
              {topCourses.map((course, i) => (
                <div key={course.id} className="flex items-center gap-3">
                  <span className="text-[11px] font-bold text-slate-500 w-4 flex-shrink-0">{i + 1}.</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[12px] font-semibold text-slate-700 truncate">{course.code}</span>
                      <span className={cn('text-[12px] font-bold ml-2 flex-shrink-0', getGradeColor(course.currentGrade ?? 0))}>{Math.round(course.currentGrade ?? 0)}%</span>
                    </div>
                    <Progress value={course.currentGrade ?? 0} className="h-1.5"
                      indicatorClassName={(course.currentGrade ?? 0) >= 85 ? 'bg-emerald-500' : (course.currentGrade ?? 0) >= 70 ? 'bg-blue-500' : 'bg-amber-500'} />
                  </div>
                </div>
              ))}
              {topCourses.length === 0 && (
                <p className="py-4 text-center text-xs text-slate-500">Add grades to see your strongest courses.</p>
              )}
            </CardContent>
          </Card>
        </motion.div>

        {/* Today's plan */}
        <motion.div custom={7} variants={fade} initial="hidden" animate="show" className="lg:col-span-1">
          <Card className="border border-slate-100 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div>
                <CardTitle className="text-sm font-semibold text-slate-800">Today&apos;s plan</CardTitle>
                {plan.length > 0 && <p className="mt-0.5 text-[10px] text-slate-500">About {formatMinutes(plannedMinutes)} of work</p>}
              </div>
              <Button asChild variant="ghost" size="sm" className="h-7 gap-1 text-xs text-emerald-600 hover:text-emerald-700 px-2">
                <Link href="/tasks">All tasks <ChevronRight className="h-3 w-3" /></Link>
              </Button>
            </CardHeader>
            <CardContent className="px-4 pb-4 space-y-2.5">
              {plan.map(({ task, minutes, reason }) => (
                <div key={task.id} className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => completeTask(task.id, task.title)}
                    aria-label={`Mark ${task.title} as done`}
                    className="mt-0.5 h-4 w-4 flex-shrink-0 rounded-full border-2 border-slate-300 transition-colors hover:border-emerald-500 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  />
                  <Link href={`/tasks?task=${task.id}`} className="flex-1 min-w-0 group">
                    <p className="text-[12px] font-medium text-slate-700 truncate group-hover:underline">{task.title}</p>
                    <p className="text-[10px] text-slate-500">
                      <span className={cn('font-semibold', reason === 'Overdue' ? 'text-rose-600' : reason === 'Due today' ? 'text-amber-600' : 'text-slate-600')}>{reason}</span>
                      {` · ${formatMinutes(minutes)}`}{task.courseCode ? ` · ${task.courseCode}` : ''}
                    </p>
                  </Link>
                  <Link
                    href={`/focus${task.courseId ? `?course=${task.courseId}` : ''}`}
                    aria-label={`Start a focus session for ${task.title}`}
                    className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-emerald-50 hover:text-emerald-700"
                  >
                    <Timer className="h-3.5 w-3.5" />
                  </Link>
                </div>
              ))}
              {plan.length === 0 && (
                <div className="py-4 text-center">
                  <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto mb-1" />
                  <p className="text-xs text-slate-500">All caught up!</p>
                </div>
              )}
              <Button asChild variant="ghost" size="sm" className="mt-1 w-full text-xs text-slate-500 hover:text-emerald-600 gap-1 h-7">
                <Link href="/tasks">Manage Tasks <ArrowRight className="h-3 w-3" /></Link>
              </Button>
            </CardContent>
          </Card>
        </motion.div>

        {/* Mini Calendar */}
        <motion.div custom={8} variants={fade} initial="hidden" animate="show" className="lg:col-span-1">
          <Card className="border border-slate-100 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-semibold text-slate-800">Calendar</CardTitle>
              <Button asChild variant="ghost" size="sm" className="h-7 gap-1 text-xs text-emerald-600 hover:text-emerald-700 px-2">
                  <Link href="/calendar">Open <ChevronRight className="h-3 w-3" /></Link>
                </Button>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              <p className="text-xs font-semibold text-slate-500 mb-3">{format(now, 'MMMM yyyy')}</p>
              {/* Week strip */}
              <div className="grid grid-cols-7 gap-1 mb-4">
                {calDays.map((cd, i) => (
                  <div key={i} className="text-center text-[10px] font-semibold text-slate-500">{format(cd.d, 'EEEEE')}</div>
                ))}
                {calDays.map((cd, i) => (
                  <Link key={i}
                    href={`/calendar?date=${format(cd.d, 'yyyy-MM-dd')}`}
                    aria-label={`${format(cd.d, 'EEEE, MMMM d')}${cd.hasTasks ? ', has work due' : ''}`}
                    className={cn(
                      'relative flex flex-col items-center justify-center h-8 rounded-lg text-[11px] font-medium transition-colors',
                      cd.isToday ? 'bg-emerald-700 text-white' : 'text-slate-600 hover:bg-slate-100',
                    )}>
                    {format(cd.d, 'd')}
                    {cd.hasTasks && (
                      <span className={cn('absolute bottom-1 h-1 w-1 rounded-full', cd.isToday ? 'bg-white' : 'bg-emerald-500')} />
                    )}
                  </Link>
                ))}
              </div>
              {/* Upcoming */}
              {upcomingTasks.filter((task) => task.dueDate! >= now).slice(0, 2).map((task) => (
                <Link key={task.id} href={`/tasks?task=${task.id}`} className="mb-2 flex items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-2 transition-colors hover:bg-slate-100">
                  <div className="h-1.5 w-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: task.courseColor }} />
                  <p className="text-[11px] font-medium text-slate-700 flex-1 truncate">{task.title}</p>
                  <p className="text-[10px] text-slate-500 flex-shrink-0">
                    {task.dueDate ? format(new Date(task.dueDate), 'MMM d') : '—'}
                  </p>
                </Link>
              ))}
            </CardContent>
          </Card>
        </motion.div>

        {/* My Courses */}
        <motion.div custom={9} variants={fade} initial="hidden" animate="show" className="lg:col-span-3">
          <Card className="border border-slate-100 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-semibold text-slate-800">My Courses</CardTitle>
              <Button asChild variant="ghost" size="sm" className="h-7 gap-1 text-xs text-emerald-600 hover:text-emerald-700 px-2">
                  <Link href="/courses">Manage <ChevronRight className="h-3 w-3" /></Link>
                </Button>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              {courses.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 text-center">
                  <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50">
                    <BookOpen className="h-6 w-6 text-emerald-500" />
                  </div>
                  <p className="text-sm font-semibold text-slate-700">No courses yet</p>
                  <p className="mt-1 text-xs text-slate-500">Add your courses and upload your syllabus to get started.</p>
                  <Button asChild size="sm" className="mt-4 gap-1.5 bg-emerald-700 text-white hover:bg-emerald-700 text-xs h-8">
                  <Link href="/courses"><PlusCircle className="h-3.5 w-3.5" /> Add Your First Course</Link>
                </Button>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {courses.map((course) => (
                    <Link key={course.id} href={`/courses?course=${course.id}`}>
                      <div className="group rounded-xl border border-slate-100 p-4 transition-all hover:shadow-md hover:-translate-y-0.5 cursor-pointer bg-white"
                        style={{ borderLeftColor: course.color, borderLeftWidth: 3 }}>
                        <div className="flex items-start justify-between mb-1.5">
                          <div>
                            <p className="text-[11px] font-bold" style={{ color: courseTextColor(course.color) }}>{course.code}</p>
                            <p className="text-[12px] font-semibold text-slate-800 leading-tight mt-0.5">{course.name}</p>
                          </div>
                          {course.currentGrade !== undefined && (
                            <span className={cn('text-sm font-bold', getGradeColor(course.currentGrade))}>{course.currentGrade}%</span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 mb-2">{course.instructor}</p>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {course.syllabusUploaded
                            ? <Badge variant="success" className="text-[9px] py-0">Syllabus ✓</Badge>
                            : <Badge variant="warning" className="text-[9px] py-0">No syllabus</Badge>}
                          <Badge variant="secondary" className="text-[9px] py-0">{course.credits} cr</Badge>
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>

      </div>
    </div>
  )
}
