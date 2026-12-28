'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { format, isPast } from 'date-fns'
import { toast } from 'sonner'
import {
  BarChart3, CalendarClock, Check, CheckCircle2, Clock, FileText, MapPin, Pencil, Plus, Timer, Upload, User,
} from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useCommandPalette } from '@/components/command-palette'
import { useAppStore } from '@/lib/app-store'
import type { Course } from '@/lib/types'
import { cn, courseTextColor, formatRelativeDate, getDueDateStatus, getEffectiveTaskStatus, percentToLetter } from '@/lib/utils'

const COLORS = ['#6366f1', '#8b5cf6', '#0ea5e9', '#10b981', '#f59e0b', '#f43f5e', '#ec4899', '#14b8a6']

interface CourseDetailProps {
  course: Course | null
  onClose: () => void
  onUploadSyllabus: (course: Course) => void
}

export function CourseDetail({ course, onClose, onUploadSyllabus }: CourseDetailProps) {
  return (
    <Dialog open={course !== null} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-w-2xl overflow-hidden p-0">
        {course && <CourseDetailBody key={course.id} course={course} onClose={onClose} onUploadSyllabus={onUploadSyllabus} />}
      </DialogContent>
    </Dialog>
  )
}

function CourseDetailBody({ course, onClose, onUploadSyllabus }: { course: Course; onClose: () => void; onUploadSyllabus: (course: Course) => void }) {
  const { tasks, notes, updateCourse } = useAppStore()
  const palette = useCommandPalette()
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({
    code: course.code,
    name: course.name,
    instructor: course.instructor ?? '',
    credits: String(course.credits),
    schedule: course.schedule ?? '',
    room: course.room ?? '',
    color: course.color,
    status: course.status,
  })

  const courseTasks = useMemo(() => tasks.filter((task) => task.courseId === course.id), [course.id, tasks])
  const openTasks = courseTasks
    .filter((task) => task.status !== 'completed')
    .sort((a, b) => (a.dueDate?.getTime() ?? Infinity) - (b.dueDate?.getTime() ?? Infinity))
  const doneCount = courseTasks.length - openTasks.length
  // Overdue work shows in the list above; the footer is for what comes next
  const nextDue = openTasks.find((task) => task.dueDate && !isPast(task.dueDate))
  const courseNotes = notes.filter((note) => note.courseId === course.id).slice(0, 4)
  const progress = courseTasks.length ? Math.round((doneCount / courseTasks.length) * 100) : 0

  function save() {
    const credits = Number.parseFloat(form.credits)
    if (!form.code.trim() || !form.name.trim()) return toast.error('A course needs a code and a name.')
    if (!Number.isFinite(credits) || credits < 0 || credits > 30) return toast.error('Credits must be a number from 0 to 30.')
    updateCourse(course.id, {
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      instructor: form.instructor.trim() || undefined,
      credits,
      schedule: form.schedule.trim() || undefined,
      room: form.room.trim() || undefined,
      color: form.color,
      status: form.status,
    })
    setEditing(false)
    toast.success('Course saved')
  }

  const header = (
    <div className="px-6 pb-4 pt-6" style={{ background: `linear-gradient(135deg, ${course.color}1f, transparent 70%)` }}>
      <div className="flex items-start justify-between gap-4 pr-8">
        <div className="min-w-0">
          <p className="text-xs font-extrabold tracking-wide" style={{ color: courseTextColor(course.color) }}>{course.code} · {course.credits} credits</p>
          <DialogTitle className="mt-1 text-xl font-bold text-slate-900">{course.name}</DialogTitle>
          <DialogDescription asChild>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
              {course.instructor && <span className="flex items-center gap-1"><User className="h-3.5 w-3.5" />{course.instructor}</span>}
              {course.schedule && <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{course.schedule}</span>}
              {course.room && <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{course.room}</span>}
              {course.status !== 'active' && <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold capitalize">{course.status}</span>}
            </div>
          </DialogDescription>
        </div>
        {course.currentGrade !== undefined && (
          <div className="shrink-0 text-right">
            <p className="text-3xl font-extrabold" style={{ color: courseTextColor(course.color) }}>{Math.round(course.currentGrade)}%</p>
            <p className="text-xs font-semibold text-slate-500">{percentToLetter(course.currentGrade)}</p>
          </div>
        )}
      </div>
      {!editing && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="sm" variant="gradient" className="gap-1.5" onClick={() => { onClose(); palette.open('task', `${course.code} `) }}>
            <Plus className="h-3.5 w-3.5" />Add task
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5" asChild>
            <Link href={`/focus?course=${course.id}`} onClick={onClose}><Timer className="h-3.5 w-3.5" />Focus on this</Link>
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5" asChild>
            <Link href="/grades" onClick={onClose}><BarChart3 className="h-3.5 w-3.5" />Grades</Link>
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => { onClose(); onUploadSyllabus(course) }}>
            <Upload className="h-3.5 w-3.5" />{course.syllabusUploaded ? 'Replace syllabus' : 'Upload syllabus'}
          </Button>
          <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => setEditing(true)}>
            <Pencil className="h-3.5 w-3.5" />Edit
          </Button>
        </div>
      )}
    </div>
  )

  if (editing) {
    return (
      <div>
        {header}
        <div className="space-y-4 border-t border-slate-100 px-6 py-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="course-code" className="mb-1.5 block text-xs">Code</Label>
              <Input id="course-code" value={form.code} onChange={(event) => setForm((f) => ({ ...f, code: event.target.value }))} maxLength={20} />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="course-name" className="mb-1.5 block text-xs">Name</Label>
              <Input id="course-name" value={form.name} onChange={(event) => setForm((f) => ({ ...f, name: event.target.value }))} maxLength={120} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Label htmlFor="course-instructor" className="mb-1.5 block text-xs">Instructor</Label>
              <Input id="course-instructor" value={form.instructor} onChange={(event) => setForm((f) => ({ ...f, instructor: event.target.value }))} maxLength={120} />
            </div>
            <div>
              <Label htmlFor="course-credits" className="mb-1.5 block text-xs">Credits</Label>
              <Input id="course-credits" type="number" min="0" max="30" step="0.5" value={form.credits} onChange={(event) => setForm((f) => ({ ...f, credits: event.target.value }))} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Label htmlFor="course-schedule" className="mb-1.5 block text-xs">Schedule</Label>
              <Input id="course-schedule" placeholder="Mon / Wed 10:00–11:15 AM" value={form.schedule} onChange={(event) => setForm((f) => ({ ...f, schedule: event.target.value }))} maxLength={120} />
            </div>
            <div>
              <Label htmlFor="course-room" className="mb-1.5 block text-xs">Room</Label>
              <Input id="course-room" value={form.room} onChange={(event) => setForm((f) => ({ ...f, room: event.target.value }))} maxLength={60} />
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <Label className="mb-1.5 block text-xs">Color</Label>
              <div className="flex gap-2">
                {COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Color ${color}`}
                    aria-pressed={form.color === color}
                    onClick={() => setForm((f) => ({ ...f, color }))}
                    className={cn('flex h-7 w-7 items-center justify-center rounded-full ring-offset-2 transition', form.color === color && 'ring-2 ring-slate-400')}
                    style={{ backgroundColor: color }}
                  >
                    {form.color === color && <Check className="h-3.5 w-3.5 text-white" />}
                  </button>
                ))}
              </div>
            </div>
            <div className="w-40">
              <Label className="mb-1.5 block text-xs">Status</Label>
              <Select value={form.status} onValueChange={(value) => setForm((f) => ({ ...f, status: value as Course['status'] }))}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                  <SelectItem value="dropped">Dropped</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex gap-2 pt-2">
            <Button variant="outline" size="sm" className="flex-1" onClick={() => setEditing(false)}>Cancel</Button>
            <Button variant="gradient" size="sm" className="flex-1" onClick={save}>Save course</Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div>
      {header}
      <div className="grid gap-6 border-t border-slate-100 px-6 py-5 md:grid-cols-2">
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800">Open work</h3>
            <span className="text-[11px] text-slate-500">{doneCount} of {courseTasks.length} done</span>
          </div>
          <Progress value={progress} className="mb-3 h-1.5" indicatorClassName="bg-emerald-500" />
          {openTasks.length === 0 ? (
            <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-3 text-xs text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />Nothing open for this course.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {openTasks.slice(0, 6).map((task) => {
                const overdue = getEffectiveTaskStatus(task) === 'overdue'
                const soon = task.dueDate && getDueDateStatus(task.dueDate) === 'urgent'
                return (
                  <li key={task.id}>
                    <Link href={`/tasks?task=${task.id}`} onClick={onClose} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-slate-50">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: course.color }} />
                      <span className="min-w-0 flex-1 truncate text-slate-700">{task.title}</span>
                      {task.dueDate && (
                        <span className={cn('shrink-0 font-medium', overdue ? 'text-rose-600' : soon ? 'text-amber-600' : 'text-slate-500')}>
                          {formatRelativeDate(task.dueDate)}
                        </span>
                      )}
                    </Link>
                  </li>
                )
              })}
              {openTasks.length > 6 && <li className="px-2 text-[11px] text-slate-500">and {openTasks.length - 6} more on the Tasks page</li>}
            </ul>
          )}
        </section>

        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-800">How the grade is made</h3>
          {course.gradingBreakdown && course.gradingBreakdown.length > 0 ? (
            <ul className="space-y-2">
              {course.gradingBreakdown.map((part) => (
                <li key={part.id ?? part.name} className="text-xs">
                  <div className="mb-1 flex justify-between text-slate-600"><span>{part.name}</span><span className="font-semibold">{part.weight}%</span></div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, part.weight)}%`, backgroundColor: course.color }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed border-slate-200 px-3 py-3 text-xs text-slate-500">
              Upload the syllabus to fill this in, or add categories on the Grades page.
            </p>
          )}

          <h3 className="mb-2 mt-5 text-sm font-semibold text-slate-800">Notes</h3>
          {courseNotes.length === 0 ? (
            <Link href="/notes?compose=1" onClick={onClose} className="text-xs font-medium text-emerald-700 hover:underline">Write the first note for this course</Link>
          ) : (
            <ul className="space-y-1">
              {courseNotes.map((note) => (
                <li key={note.id}>
                  <Link href={`/notes?note=${note.id}`} onClick={onClose} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-50">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">{note.title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {nextDue?.dueDate && (
        <div className="flex items-center gap-2 border-t border-slate-100 bg-slate-50 px-6 py-3 text-xs text-slate-600">
          <CalendarClock className="h-4 w-4 text-emerald-600" />
          <span className="min-w-0 truncate">
            Next due: <strong className="font-semibold text-slate-800">{nextDue.title}</strong>
            {` on ${format(nextDue.dueDate, 'EEE, MMM d')} at ${format(nextDue.dueDate, 'h:mm a')}`}
          </span>
        </div>
      )}
    </div>
  )
}
