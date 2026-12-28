'use client'

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { mockAudioItems, mockCalendarEvents, mockCourses, mockNotes, mockTasks } from './mock-data'
import type { AudioStudyItem, CalendarEvent, Course, GradeEntry, Note, Task } from './types'
import { useAuth } from './auth-context'
import {
  createAudioItem,
  createAudioItems,
  createCalendarEvent,
  createCourse,
  createNote as createNoteRecord,
  createTasks,
  deleteCourseRecord,
  deleteNoteRecord,
  updateNoteRecord,
  deleteCalendarEventRecord,
  deleteTaskRecord,
  loadNoteContent,
  loadUserAppData,
  saveGradeScore,
  saveSyllabusImport as persistSyllabusImport,
  updateCourseRecord,
  updateTaskRecord,
  type SyllabusImportInput,
  type GradeScoreInput,
} from './supabase-data'

const STORAGE_KEY = 'sf-app-store-v4'

export type DataMode = 'database' | 'demo'

interface LocalSnapshot {
  tasks: Task[]
  courses: Course[]
  notes: Note[]
  calendarEvents: CalendarEvent[]
  audioItems: AudioStudyItem[]
}

function reviveDates<T>(obj: T): T {
  if (Array.isArray(obj)) return obj.map(reviveDates) as T
  if (obj && typeof obj === 'object') {
    return Object.fromEntries(
      Object.entries(obj as Record<string, unknown>).map(([key, value]) => {
        if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) return [key, new Date(value)]
        return [key, reviveDates(value)]
      })
    ) as T
  }
  return obj
}

function defaultSnapshot(): LocalSnapshot {
  return {
    tasks: mockTasks,
    courses: mockCourses,
    notes: mockNotes,
    calendarEvents: mockCalendarEvents,
    audioItems: mockAudioItems,
  }
}

function loadLocalSnapshot(): LocalSnapshot {
  if (typeof window === 'undefined') return defaultSnapshot()
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultSnapshot()
    const parsed = reviveDates(JSON.parse(raw)) as Partial<LocalSnapshot>
    return {
      tasks: parsed.tasks ?? mockTasks,
      courses: parsed.courses ?? mockCourses,
      notes: parsed.notes ?? mockNotes,
      calendarEvents: parsed.calendarEvents ?? mockCalendarEvents,
      audioItems: parsed.audioItems ?? mockAudioItems,
    }
  } catch {
    return defaultSnapshot()
  }
}

function uuid(): string {
  return crypto.randomUUID()
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

interface AppStore {
  tasks: Task[]
  courses: Course[]
  notes: Note[]
  calendarEvents: CalendarEvent[]
  gradeEntries: GradeEntry[]
  audioItems: AudioStudyItem[]
  dataMode: DataMode
  loading: boolean
  syncError: string | null
  refresh: () => Promise<void>
  clearSyncError: () => void
  addTasks: (tasks: Task[]) => void
  updateTask: (id: string, patch: Partial<Task>) => void
  deleteTask: (id: string) => void
  /** Resolves to false when the course could not be saved. */
  addCourse: (course: Course) => Promise<boolean>
  deleteCourse: (id: string) => void
  updateCourse: (id: string, patch: Partial<Course>) => void
  saveGrade: (input: GradeScoreInput) => Promise<void>
  addCalendarEvent: (event: CalendarEvent) => void
  deleteCalendarEvent: (id: string) => void
  addNote: (note: Note, file?: File) => void
  updateNote: (id: string, patch: Partial<Pick<Note, 'title' | 'content' | 'courseId' | 'courseCode' | 'tags' | 'excerpt'>>) => void
  deleteNote: (id: string) => void
  /** The full text of a note, loading it first when needed. */
  getNoteContent: (note: Note) => Promise<string>
  addAudioItem: (item: AudioStudyItem) => void
  addAudioItems: (items: AudioStudyItem[]) => Promise<void>
  saveSyllabusImport: (input: SyllabusImportInput) => Promise<void>
}

const AppContext = createContext<AppStore | null>(null)

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { user, profile, loading: authLoading } = useAuth()
  const initial = useMemo(() => defaultSnapshot(), [])
  const [tasks, setTasks] = useState<Task[]>(initial.tasks)
  const [courses, setCourses] = useState<Course[]>(initial.courses)
  const [notes, setNotes] = useState<Note[]>(initial.notes)
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>(initial.calendarEvents)
  const [gradeEntries, setGradeEntries] = useState<GradeEntry[]>([])
  const [audioItems, setAudioItems] = useState<AudioStudyItem[]>(initial.audioItems)
  const [loading, setLoading] = useState(true)
  const [syncError, setSyncError] = useState<string | null>(null)
  const loadedUserRef = useRef<string | null>(null)
  // True only while the state holds demo data, so account data never reaches localStorage
  const [holdsDemoData, setHoldsDemoData] = useState(false)
  const dataMode: DataMode = user ? 'database' : 'demo'
  const profileName = profile?.name

  const refresh = useCallback(async () => {
    await Promise.resolve()

    if (!user) {
      loadedUserRef.current = null
      const local = loadLocalSnapshot()
      setTasks(local.tasks)
      setCourses(local.courses)
      setNotes(local.notes)
      setCalendarEvents(local.calendarEvents)
      setAudioItems(local.audioItems)
      setGradeEntries([])
      setSyncError(null)
      setLoading(false)
      setHoldsDemoData(true)
      return
    }

    setHoldsDemoData(false)
    if (loadedUserRef.current !== user.id) {
      loadedUserRef.current = user.id
      setCourses([])
      setTasks([])
      setNotes([])
      setCalendarEvents([])
      setGradeEntries([])
      setAudioItems([])
    }

    setLoading(true)
    try {
      const data = await loadUserAppData(user.id, profileName ?? user.email?.split('@')[0] ?? 'Student')
      setCourses(data.courses)
      setTasks(data.tasks)
      setNotes(data.notes)
      setCalendarEvents(data.calendarEvents)
      setGradeEntries(data.gradeEntries)
      setAudioItems(data.audioItems)
      setSyncError(null)
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : 'Could not synchronize with Supabase')
    } finally {
      setLoading(false)
    }
  }, [profileName, user])

  useEffect(() => {
    if (authLoading) return
    const timer = window.setTimeout(() => { void refresh() }, 0)
    return () => window.clearTimeout(timer)
  }, [authLoading, refresh])

  useEffect(() => {
    if (authLoading || user || loading || !holdsDemoData) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        tasks,
        courses,
        notes,
        calendarEvents,
        audioItems,
      }))
    } catch {
      const timer = window.setTimeout(() => {
        setSyncError('Browser storage is full. Demo changes may not survive a refresh.')
      }, 0)
      return () => window.clearTimeout(timer)
    }
  }, [audioItems, authLoading, calendarEvents, courses, holdsDemoData, loading, notes, tasks, user])

  const handlePersistenceError = useCallback((error: unknown) => {
    setSyncError(error instanceof Error ? error.message : 'A database operation failed')
    if (user) void refresh()
  }, [refresh, user])

  const addTasks = useCallback((incoming: Task[]) => {
    const normalized = incoming.map((task) => ({
      ...task,
      id: isUuid(task.id) ? task.id : uuid(),
      studentId: user?.id ?? task.studentId,
    }))
    setTasks((previous) => {
      const existingIds = new Set(previous.map((task) => task.id))
      return [...previous, ...normalized.filter((task) => !existingIds.has(task.id))]
    })
    if (user) void createTasks(normalized, user.id).catch(handlePersistenceError)
  }, [handlePersistenceError, user])

  const updateTask = useCallback((id: string, patch: Partial<Task>) => {
    setTasks((previous) => previous.map((task) => task.id === id ? { ...task, ...patch } : task))
    if (user) void updateTaskRecord(id, patch).catch(handlePersistenceError)
  }, [handlePersistenceError, user])

  const deleteTask = useCallback((id: string) => {
    setTasks((previous) => previous.filter((task) => task.id !== id))
    if (user) void deleteTaskRecord(id).catch(handlePersistenceError)
  }, [handlePersistenceError, user])

  const addCourse = useCallback(async (incoming: Course) => {
    const course = {
      ...incoming,
      id: isUuid(incoming.id) ? incoming.id : uuid(),
      studentId: user?.id ?? incoming.studentId,
    }
    setCourses((previous) => [...previous, course])
    if (!user) return true
    try {
      await createCourse(course, user.id)
      return true
    } catch (error) {
      handlePersistenceError(error)
      return false
    }
  }, [handlePersistenceError, user])

  const deleteCourse = useCallback((id: string) => {
    setCourses((previous) => previous.filter((course) => course.id !== id))
    // Same as the database: grades go, the rest stays without a course
    const unlink = { courseId: undefined, courseCode: undefined, courseColor: undefined, courseName: undefined }
    setTasks((previous) => previous.map((task) => task.courseId === id ? { ...task, ...unlink } : task))
    setCalendarEvents((previous) => previous.map((event) => event.courseId === id ? { ...event, courseId: undefined, courseCode: undefined } : event))
    setNotes((previous) => previous.map((note) => note.courseId === id ? { ...note, courseId: undefined, courseCode: undefined } : note))
    setGradeEntries((previous) => previous.filter((entry) => entry.courseId !== id))
    if (user) void deleteCourseRecord(id).catch(handlePersistenceError)
  }, [handlePersistenceError, user])

  const updateCourse = useCallback((id: string, patch: Partial<Course>) => {
    setCourses((previous) => previous.map((course) => course.id === id ? { ...course, ...patch } : course))
    // Tasks, events and notes keep a copy of the code and color for display
    if (patch.code !== undefined || patch.color !== undefined || patch.name !== undefined) {
      setTasks((previous) => previous.map((task) => task.courseId === id ? {
        ...task,
        courseCode: patch.code ?? task.courseCode,
        courseColor: patch.color ?? task.courseColor,
        courseName: patch.name ?? task.courseName,
      } : task))
      setCalendarEvents((previous) => previous.map((event) => event.courseId === id ? {
        ...event,
        courseCode: patch.code ?? event.courseCode,
        color: patch.color ?? event.color,
      } : event))
      if (patch.code !== undefined) {
        setNotes((previous) => previous.map((note) => note.courseId === id ? { ...note, courseCode: patch.code } : note))
      }
    }
    if (user) void updateCourseRecord(id, patch).catch(handlePersistenceError)
  }, [handlePersistenceError, user])

  const saveGrade = useCallback(async (input: GradeScoreInput) => {
    if (user) {
      try {
        await saveGradeScore(input, user.id)
        await refresh()
        setSyncError(null)
      } catch (error) {
        handlePersistenceError(error)
        throw error
      }
      return
    }

    setGradeEntries((previous) => {
      const matching = previous.find((entry) =>
        entry.courseId === input.courseId
        && entry.categoryName.toLowerCase() === input.categoryName.toLowerCase()
      )
      if (input.score === null) return matching ? previous.filter((entry) => entry.id !== matching.id) : previous

      const entry: GradeEntry = {
        id: matching?.id ?? uuid(),
        studentId: matching?.studentId ?? 'demo-student',
        courseId: input.courseId,
        categoryId: matching?.categoryId ?? input.categoryId ?? uuid(),
        categoryName: input.categoryName,
        title: input.categoryName,
        score: Math.max(0, Math.min(100, input.score)),
        maxScore: 100,
        weight: input.weight,
        gradedAt: new Date(),
      }
      return matching
        ? previous.map((item) => item.id === matching.id ? entry : item)
        : [...previous, entry]
    })
  }, [handlePersistenceError, refresh, user])

  const addCalendarEvent = useCallback((incoming: CalendarEvent) => {
    const event = {
      ...incoming,
      id: isUuid(incoming.id) ? incoming.id : uuid(),
      studentId: user?.id ?? incoming.studentId,
    }
    // Importing the same syllabus twice must not add its dates twice
    if (calendarEvents.some((existing) => existing.courseId === event.courseId
      && existing.title === event.title
      && existing.startDate.getTime() === event.startDate.getTime())) return
    setCalendarEvents((previous) => [...previous, event])
    if (user) void createCalendarEvent(event, user.id).catch(handlePersistenceError)
  }, [calendarEvents, handlePersistenceError, user])

  const deleteCalendarEvent = useCallback((id: string) => {
    setCalendarEvents((previous) => previous.filter((event) => event.id !== id))
    if (user) void deleteCalendarEventRecord(id).catch(handlePersistenceError)
  }, [handlePersistenceError, user])

  const addNote = useCallback((incoming: Note, file?: File) => {
    const note = {
      ...incoming,
      id: isUuid(incoming.id) ? incoming.id : uuid(),
      authorId: user?.id ?? incoming.authorId,
      authorName: profile?.name ?? incoming.authorName,
    }
    setNotes((previous) => [note, ...previous])
    if (user) {
      void createNoteRecord(note, user.id, file)
        .then((saved) => setNotes((previous) => previous.map((item) => item.id === note.id ? saved : item)))
        .catch(handlePersistenceError)
    }
  }, [handlePersistenceError, profile?.name, user])

  const updateNote = useCallback((id: string, patch: Partial<Pick<Note, 'title' | 'content' | 'courseId' | 'courseCode' | 'tags' | 'excerpt'>>) => {
    setNotes((previous) => previous.map((item) => item.id === id ? {
      ...item,
      ...patch,
      excerpt: patch.content ? patch.content.slice(0, 160) : item.excerpt,
      updatedAt: new Date(),
    } : item))
    if (user) void updateNoteRecord(id, patch).catch(handlePersistenceError)
  }, [handlePersistenceError, user])

  const deleteNote = useCallback((id: string) => {
    const note = notes.find((item) => item.id === id)
    setNotes((previous) => previous.filter((item) => item.id !== id))
    if (user && note) void deleteNoteRecord(note).catch(handlePersistenceError)
  }, [handlePersistenceError, notes, user])

  const getNoteContent = useCallback(async (note: Note) => {
    if (!note.contentPending) return note.content || note.excerpt || ''
    const content = await loadNoteContent(note.id)
    setNotes((previous) => previous.map((item) => item.id === note.id ? { ...item, content, contentPending: false } : item))
    return content
  }, [])

  const addAudioItem = useCallback((incoming: AudioStudyItem) => {
    const item = { ...incoming, id: isUuid(incoming.id) ? incoming.id : uuid() }
    setAudioItems((previous) => [item, ...previous])
    if (user) void createAudioItem(item, user.id).catch(handlePersistenceError)
  }, [handlePersistenceError, user])

  const addAudioItems = useCallback(async (incoming: AudioStudyItem[]) => {
    const items = incoming.map((item) => ({
      ...item,
      id: isUuid(item.id) ? item.id : uuid(),
    }))
    setAudioItems((previous) => [...items, ...previous])

    if (!user) return

    try {
      await createAudioItems(items, user.id)
      setSyncError(null)
    } catch (error) {
      handlePersistenceError(error)
      throw error
    }
  }, [handlePersistenceError, user])

  const saveSyllabusImport = useCallback(async (input: SyllabusImportInput) => {
    const normalizedTasks = input.tasks.map((task) => ({
      ...task,
      id: isUuid(task.id) ? task.id : uuid(),
      studentId: user?.id ?? task.studentId,
    }))

    // Same rule as the database function: finished and graded work stays
    const replaced = (task: Task) => task.courseId === input.courseId
      && Boolean(task.tags?.includes('syllabus-import'))
      && task.status !== 'completed'
      && task.score === undefined
    const applyLocally = () => {
      setCourses((previous) => previous.map((course) => course.id === input.courseId
        ? {
            ...course,
            syllabusUploaded: true,
            gradingBreakdown: input.gradingBreakdown,
            instructor: typeof input.extractedData.instructor === 'string'
              ? input.extractedData.instructor
              : course.instructor,
          }
        : course
      ))
      setTasks((previous) => [
        ...previous.filter((task) => !replaced(task)),
        ...normalizedTasks.filter((task) => !previous.some((kept) => !replaced(kept)
          && kept.courseId === input.courseId
          && kept.title.toLowerCase() === task.title.toLowerCase()
          && kept.dueDate?.getTime() === task.dueDate?.getTime())),
      ])
    }

    if (user) {
      try {
        await persistSyllabusImport({ ...input, tasks: normalizedTasks }, user.id)
        await refresh()
        setSyncError(null)
      } catch (error) {
        handlePersistenceError(error)
        throw error
      }
      return
    }

    applyLocally()
  }, [handlePersistenceError, refresh, user])

  return (
    <AppContext.Provider value={{
      tasks,
      courses,
      notes,
      calendarEvents,
      gradeEntries,
      audioItems,
      dataMode,
      loading,
      syncError,
      refresh,
      clearSyncError: () => setSyncError(null),
      addTasks,
      updateTask,
      deleteTask,
      addCourse,
      deleteCourse,
      updateCourse,
      saveGrade,
      addCalendarEvent,
      deleteCalendarEvent,
      addNote,
      updateNote,
      deleteNote,
      getNoteContent,
      addAudioItem,
      addAudioItems,
      saveSyllabusImport,
    }}>
      {children}
    </AppContext.Provider>
  )
}

export function useAppStore() {
  const context = useContext(AppContext)
  if (!context) throw new Error('useAppStore must be used inside AppProvider')
  return context
}
