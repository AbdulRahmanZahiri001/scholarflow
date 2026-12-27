'use client'

import { useState } from 'react'
import { CheckSquare, ListPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import type { ProposedTask } from '@/lib/ai-text'
import { useAppStore } from '@/lib/app-store'
import type { Task } from '@/lib/types'
import { parseLocalDate } from '@/lib/utils'

/** Tasks the assistant suggests. They are added only when the student agrees. */
export function ProposedTasks({ tasks }: { tasks: ProposedTask[] }) {
  const { courses, tasks: existing, addTasks } = useAppStore()
  const [removed, setRemoved] = useState<Set<number>>(() => new Set())

  const rows = tasks.map((task, index) => {
    const course = courses.find((item) => item.code.replace(/\s/g, '').toLowerCase() === task.course?.replace(/\s/g, '').toLowerCase())
    const dueDate = task.due ? parseLocalDate(task.due) : undefined
    const added = existing.some((item) => item.title === task.title && item.dueDate?.getTime() === dueDate?.getTime())
    return { task, index, course, dueDate, added }
  })
  const open = rows.filter((row) => !row.added && !removed.has(row.index))

  function add() {
    addTasks(open.map(({ task, course, dueDate }): Task => ({
      id: crypto.randomUUID(),
      studentId: '',
      courseId: course?.id,
      courseCode: course?.code,
      courseColor: course?.color,
      courseName: course?.name,
      title: task.title,
      type: task.type,
      status: 'not_started',
      priority: task.type === 'exam' || task.type === 'project' ? 'high' : 'medium',
      dueDate,
      estimatedHours: task.hours,
      tags: ['ai'],
    })))
    toast.success(`${open.length} task${open.length === 1 ? '' : 's'} added`)
  }

  return (
    <div className="mt-2 w-full rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
      <p className="mb-2 text-xs font-semibold text-emerald-800">Suggested tasks</p>
      <ul className="space-y-1.5">
        {rows.map(({ task, index, course, dueDate, added }) => (
          <li key={index} className="flex items-start gap-2 text-sm text-slate-700">
            {added ? (
              <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-label="Added" />
            ) : (
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"
                aria-label={`Include ${task.title}`}
                checked={!removed.has(index)}
                onChange={() => setRemoved((previous) => {
                  const next = new Set(previous)
                  if (!next.delete(index)) next.add(index)
                  return next
                })}
              />
            )}
            <span className="min-w-0">
              {task.title}
              <span className="block text-xs text-slate-500">
                {[dueDate?.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }), course?.code, task.hours && `${task.hours} h`].filter(Boolean).join(' · ')}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {open.length > 0 && (
        <Button variant="gradient" size="sm" className="mt-3 gap-1.5" onClick={add}>
          <ListPlus />Add {open.length} task{open.length === 1 ? '' : 's'}
        </Button>
      )}
    </div>
  )
}
