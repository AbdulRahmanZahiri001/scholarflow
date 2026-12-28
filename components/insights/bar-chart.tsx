import { cn } from '@/lib/utils'

export interface Bar {
  key: string
  label: string
  /** A second, smaller line under the label, such as the month */
  sublabel?: string
  value: number
  /** Shown on hover and read by screen readers, such as "Monday: 45 min" */
  description: string
  highlight?: boolean
}

/**
 * One series of vertical bars in the brand green. Each bar shows its value on
 * hover or keyboard focus, and the same numbers sit in a table for screen readers.
 */
export function BarChart({ bars, caption, emptyText, height = 'h-40' }: { bars: Bar[]; caption: string; emptyText?: string; height?: string }) {
  const max = Math.max(1, ...bars.map((bar) => bar.value))
  const empty = bars.every((bar) => bar.value === 0)

  return (
    <figure>
      <div className={cn('relative flex items-end gap-1.5 border-b border-slate-200 sm:gap-2', height)} aria-hidden="true">
        {empty && emptyText && (
          <p className="absolute inset-0 flex items-center justify-center px-4 text-center text-xs text-slate-400">{emptyText}</p>
        )}
        {bars.map((bar, index) => (
          <div key={bar.key} className="group relative flex h-full flex-1 flex-col justify-end">
            <span
              className={cn(
                // Hidden until hover, and kept inside the chart at both ends
                'pointer-events-none absolute z-10 mb-1 hidden whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-medium text-white shadow group-hover:block',
                index === 0 ? 'left-0' : index === bars.length - 1 ? 'right-0' : 'left-1/2 -translate-x-1/2',
              )}
              style={{ bottom: `${Math.max(2, (bar.value / max) * 100)}%` }}
            >
              {bar.description}
            </span>
            <div
              className={cn(
                'mx-auto w-full max-w-10 rounded-t transition-colors',
                bar.value > 0 ? (bar.highlight ? 'bg-emerald-700' : 'bg-emerald-500 group-hover:bg-emerald-600') : 'bg-slate-100',
              )}
              style={{ height: bar.value > 0 ? `${Math.max(3, (bar.value / max) * 100)}%` : '3px' }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1.5 sm:gap-2" aria-hidden="true">
        {bars.map((bar) => (
          <span key={bar.key} className={cn('flex-1 text-center text-[10px] leading-tight text-slate-500', bar.highlight && 'font-bold text-slate-800')}>
            {bar.label}
            {bar.sublabel && <span className="block text-[9px] text-slate-400">{bar.sublabel}</span>}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{caption}</caption>
        <tbody>
          {bars.map((bar) => (
            <tr key={bar.key}><td>{bar.description}</td></tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}
