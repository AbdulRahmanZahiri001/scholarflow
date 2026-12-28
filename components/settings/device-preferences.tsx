'use client'

import { Download, FileJson, FileSpreadsheet, Monitor, Moon, Sun, Target, Type, Wind } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { useAppStore } from '@/lib/app-store'
import { useAuth } from '@/lib/auth-context'
import { buildFullExport, downloadFile, exportFileName, gradesToCsv, tasksToCsv } from '@/lib/export-data'
import { useReduceMotion, useTextSize, useTheme, useWeeklyGoal, type TextSize, type ThemeMode } from '@/lib/preferences'
import { cn } from '@/lib/utils'

const THEME_OPTIONS: Array<{ id: ThemeMode; label: string; icon: typeof Sun; swatch: string }> = [
  { id: 'light', label: 'Light', icon: Sun, swatch: 'bg-white border-slate-200' },
  { id: 'dark', label: 'Dark', icon: Moon, swatch: 'bg-slate-900 border-slate-700' },
  { id: 'system', label: 'System', icon: Monitor, swatch: 'bg-gradient-to-r from-white to-slate-900 border-slate-300' },
]

const TEXT_OPTIONS: Array<{ id: TextSize; label: string; sample: string }> = [
  { id: 'normal', label: 'Default', sample: 'text-sm' },
  { id: 'large', label: 'Large', sample: 'text-base' },
  { id: 'larger', label: 'Larger', sample: 'text-lg' },
]

const GOAL_OPTIONS = [0, 300, 600, 900, 1200, 1800]

function goalLabel(minutes: number): string {
  if (minutes === 0) return 'Off'
  return `${minutes / 60}h`
}

export function AppearancePreferences() {
  const [theme, setTheme] = useTheme()
  const [textSize, setTextSize] = useTextSize()
  const [reduceMotion, setReduceMotion] = useReduceMotion()

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">Appearance</CardTitle>
        <CardDescription>Saved on this device and applied right away</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6 px-5 pb-5">
        <div>
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Theme</p>
          <div className="grid grid-cols-3 gap-3" role="radiogroup" aria-label="Theme">
            {THEME_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={theme === option.id}
                onClick={() => setTheme(option.id)}
                className={cn(
                  'rounded-xl border-2 p-3 text-left transition-all',
                  theme === option.id ? 'border-emerald-500 shadow-md' : 'border-slate-200 hover:border-emerald-300',
                )}
              >
                <div className={cn('mb-2 h-10 rounded-lg border', option.swatch)} />
                <span className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                  <option.icon className="h-3.5 w-3.5" />{option.label}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <Type className="h-3.5 w-3.5" />Text size
          </p>
          <div className="grid grid-cols-3 gap-3" role="radiogroup" aria-label="Text size">
            {TEXT_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={textSize === option.id}
                onClick={() => setTextSize(option.id)}
                className={cn(
                  'rounded-xl border-2 px-3 py-2.5 transition-all',
                  textSize === option.id ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200 hover:border-emerald-300',
                )}
              >
                <span className={cn('block font-semibold text-slate-800', option.sample)}>Aa</span>
                <span className="text-[11px] text-slate-500">{option.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-100 p-3">
          <div className="flex items-start gap-3">
            <Wind className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
            <div>
              <p className="text-sm font-medium text-slate-800">Reduce motion</p>
              <p className="text-xs text-slate-500">Turns off page animations and moving effects</p>
            </div>
          </div>
          <Switch checked={reduceMotion} onCheckedChange={setReduceMotion} aria-label="Reduce motion" />
        </div>
      </CardContent>
    </Card>
  )
}

export function StudyGoalPreference() {
  const [goal, setGoal] = useWeeklyGoal()

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm"><Target className="h-4 w-4 text-emerald-600" />Weekly focus goal</CardTitle>
        <CardDescription>How much focused study you aim for each week. The dashboard and Focus Timer track it.</CardDescription>
      </CardHeader>
      <CardContent className="px-5 pb-5">
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Weekly focus goal">
          {GOAL_OPTIONS.map((minutes) => (
            <button
              key={minutes}
              type="button"
              role="radio"
              aria-checked={goal === minutes}
              onClick={() => setGoal(minutes)}
              className={cn(
                'min-w-14 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all',
                goal === minutes
                  ? 'border-emerald-600 bg-emerald-700 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:text-emerald-700',
              )}
            >
              {goalLabel(minutes)}
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

export function DataExport() {
  const { tasks, courses, notes, calendarEvents, gradeEntries, dataMode } = useAppStore()
  const { user } = useAuth()

  function exportAll() {
    downloadFile(
      exportFileName('backup', 'json'),
      buildFullExport({ tasks, courses, notes, calendarEvents, gradeEntries, authorId: user?.id }),
      'application/json',
    )
    toast.success('Your data was downloaded')
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm"><Download className="h-4 w-4 text-emerald-600" />Download your data</CardTitle>
        <CardDescription>
          {dataMode === 'demo'
            ? 'Download the demo data to see what an export contains.'
            : 'A copy of your courses, tasks, grades, events and notes. Files stay on your device.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2 px-5 pb-5 sm:grid-cols-3">
        <Button variant="outline" size="sm" className="justify-start gap-2" onClick={exportAll}>
          <FileJson className="h-4 w-4 text-emerald-600" />Everything (JSON)
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="justify-start gap-2"
          onClick={() => downloadFile(exportFileName('tasks', 'csv'), tasksToCsv(tasks), 'text/csv;charset=utf-8')}
        >
          <FileSpreadsheet className="h-4 w-4 text-emerald-600" />Tasks (CSV)
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="justify-start gap-2"
          disabled={gradeEntries.length === 0}
          onClick={() => downloadFile(exportFileName('grades', 'csv'), gradesToCsv(courses, gradeEntries), 'text/csv;charset=utf-8')}
        >
          <FileSpreadsheet className="h-4 w-4 text-emerald-600" />Grades (CSV)
        </Button>
      </CardContent>
    </Card>
  )
}
