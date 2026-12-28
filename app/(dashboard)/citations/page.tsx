'use client'

import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { BookOpen, Check, Copy, FileText, Globe, ListPlus, Newspaper, Quote, Trash2 } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/lib/auth-context'
import {
  formatCitation, parseAuthors, piecesToHtml, piecesToText, sortKey, STYLE_NAMES,
  type CitationStyle, type Piece, type Source, type SourceType,
} from '@/lib/citations'
import { cn } from '@/lib/utils'

interface SavedCitation {
  id: string
  source: Source
}

type Form = {
  authors: string
  title: string
  date: string
  publisher: string
  edition: string
  container: string
  volume: string
  issue: string
  pages: string
  doi: string
  url: string
  accessed: string
}

const EMPTY: Form = { authors: '', title: '', date: '', publisher: '', edition: '', container: '', volume: '', issue: '', pages: '', doi: '', url: '', accessed: '' }

const TYPES: Array<{ id: SourceType; label: string; icon: typeof BookOpen }> = [
  { id: 'book', label: 'Book', icon: BookOpen },
  { id: 'article', label: 'Journal article', icon: Newspaper },
  { id: 'website', label: 'Web page', icon: Globe },
]

const STYLES = Object.keys(STYLE_NAMES) as CitationStyle[]
const MAX_SAVED = 200

function storageKey(userId?: string) {
  return `sf-citations-${userId ?? 'demo'}`
}

function readSaved(key: string): SavedCitation[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? '[]') as SavedCitation[]
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.id === 'string' && item.source?.title) : []
  } catch {
    return []
  }
}

async function copyPieces(pieces: Piece[][]): Promise<boolean> {
  const text = pieces.map(piecesToText).join('\n\n')
  const html = pieces.map((entry) => `<p style="padding-left:0.5in;text-indent:-0.5in">${piecesToHtml(entry)}</p>`).join('')
  try {
    // HTML keeps the italics when pasted into Word or Google Docs
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
      await navigator.clipboard.write([new ClipboardItem({
        'text/plain': new Blob([text], { type: 'text/plain' }),
        'text/html': new Blob([html], { type: 'text/html' }),
      })])
    } else {
      await navigator.clipboard.writeText(text)
    }
    return true
  } catch {
    return false
  }
}

function Entry({ pieces, className }: { pieces: Piece[]; className?: string }) {
  return (
    <p className={cn('break-words pl-6 -indent-6 text-sm leading-relaxed text-slate-800', className)}>
      {pieces.map((piece, index) => (piece.italic ? <em key={index}>{piece.text}</em> : <span key={index}>{piece.text}</span>))}
    </p>
  )
}

export default function CitationsPage() {
  const { user } = useAuth()
  const key = storageKey(user?.id)
  const [style, setStyle] = useState<CitationStyle>('apa')
  const [type, setType] = useState<SourceType>('article')
  const [form, setForm] = useState<Form>(EMPTY)
  const [saved, setSaved] = useState<SavedCitation[]>([])
  const [copied, setCopied] = useState<string | null>(null)

  // Read after the first paint, so the server and browser draw the same page
  useEffect(() => {
    const timer = window.setTimeout(() => setSaved(readSaved(key)), 0)
    return () => window.clearTimeout(timer)
  }, [key])

  function persist(next: SavedCitation[]) {
    setSaved(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      toast.error('Your browser did not let us save the list.')
    }
  }

  const source: Source = useMemo(() => ({
    type,
    authors: parseAuthors(form.authors),
    title: form.title,
    date: form.date.trim() || undefined,
    publisher: form.publisher.trim() || undefined,
    edition: form.edition.trim() || undefined,
    container: form.container.trim() || undefined,
    volume: form.volume.trim() || undefined,
    issue: form.issue.trim() || undefined,
    pages: form.pages.trim() || undefined,
    doi: form.doi.trim() || undefined,
    url: form.url.trim() || undefined,
    accessed: form.accessed.trim() || undefined,
  }), [form, type])

  const preview = formatCitation(source, style)
  const sorted = useMemo(() => [...saved].sort((a, b) => sortKey(a.source).localeCompare(sortKey(b.source))), [saved])

  function field(name: keyof Form, label: string, options: { placeholder?: string; className?: string; hint?: string } = {}) {
    return (
      <div className={options.className}>
        <Label htmlFor={`cite-${name}`} className="mb-1.5 block text-xs font-medium text-slate-700">{label}</Label>
        <Input
          id={`cite-${name}`}
          value={form[name]}
          placeholder={options.placeholder}
          maxLength={500}
          onChange={(event) => setForm((current) => ({ ...current, [name]: event.target.value }))}
          className="h-9 text-sm"
        />
        {options.hint && <p className="mt-1 text-[11px] text-slate-500">{options.hint}</p>}
      </div>
    )
  }

  async function copy(id: string, entries: Piece[][]) {
    if (await copyPieces(entries)) {
      setCopied(id)
      window.setTimeout(() => setCopied((current) => (current === id ? null : current)), 1500)
    } else {
      toast.error('Copy did not work. Select the text and copy it instead.')
    }
  }

  function addToList() {
    if (!form.title.trim()) return toast.error('Add a title first.')
    if (saved.length >= MAX_SAVED) return toast.error(`The list holds up to ${MAX_SAVED} sources.`)
    persist([...saved, { id: crypto.randomUUID(), source }])
    setForm(EMPTY)
    toast.success('Added to your reference list')
  }

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6 lg:p-8">
      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><Quote className="h-6 w-6 text-emerald-600" />Citation Builder</h1>
        <p className="mt-1 text-sm text-slate-500">Fill in what you know about a source and copy a reference in APA, MLA, Chicago or IEEE.</p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardContent className="space-y-5 p-5">
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Source type">
              {TYPES.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={type === option.id}
                  onClick={() => setType(option.id)}
                  className={cn(
                    'flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-all',
                    type === option.id ? 'border-emerald-600 bg-emerald-700 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300',
                  )}
                >
                  <option.icon className="h-3.5 w-3.5" />{option.label}
                </button>
              ))}
            </div>

            <div>
              <Label htmlFor="cite-authors" className="mb-1.5 block text-xs font-medium text-slate-700">Authors</Label>
              <Textarea
                id="cite-authors"
                rows={3}
                value={form.authors}
                maxLength={2000}
                placeholder={'One per line, such as\nAda Lovelace\nTuring, Alan'}
                onChange={(event) => setForm((current) => ({ ...current, authors: event.target.value }))}
                className="resize-none text-sm"
              />
              <p className="mt-1 text-[11px] text-slate-500">Put a group in quotes: &quot;World Health Organization&quot;. Leave empty if there is no author.</p>
            </div>

            {field('title', type === 'article' ? 'Article title' : type === 'website' ? 'Page title' : 'Book title', {
              hint: style === 'apa' ? 'APA uses sentence case: only the first word and names start with a capital.' : undefined,
            })}

            <div className="grid gap-3 sm:grid-cols-2">
              {field('date', type === 'website' ? 'Published' : 'Year', { placeholder: type === 'website' ? '2026-10-31' : '2026', hint: type === 'website' ? 'Year, or year-month-day' : undefined })}
              {type === 'book' && field('edition', 'Edition', { placeholder: '2nd' })}
              {type === 'website' && field('accessed', 'Date you read it', { placeholder: '2026-12-28', hint: 'Used by MLA and IEEE' })}
              {type === 'article' && field('container', 'Journal', { placeholder: 'Journal of Human Capital' })}
            </div>

            {type === 'book' && field('publisher', 'Publisher', { placeholder: 'Oxford University Press' })}
            {type === 'website' && field('container', 'Website name', { placeholder: 'BBC News' })}

            {type === 'article' && (
              <div className="grid gap-3 sm:grid-cols-3">
                {field('volume', 'Volume', { placeholder: '11' })}
                {field('issue', 'Issue', { placeholder: '1' })}
                {field('pages', 'Pages', { placeholder: '1-34' })}
              </div>
            )}

            {type === 'website'
              ? field('url', 'Address (URL)', { placeholder: 'https://…' })
              : field('doi', 'DOI', { placeholder: '10.1086/690235', hint: 'Optional. A DOI is better than a link when there is one.' })}
          </CardContent>
        </Card>

        <div className="space-y-6 lg:col-span-2">
          <Card className="lg:sticky lg:top-4">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Citation style">
                {STYLES.map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={style === option}
                    onClick={() => setStyle(option)}
                    className={cn(
                      'rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors',
                      style === option ? 'bg-emerald-100 text-emerald-800' : 'text-slate-500 hover:bg-slate-100',
                    )}
                  >
                    {STYLE_NAMES[option]}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="px-5 pb-5">
              <div className="min-h-24 rounded-xl border border-slate-100 bg-slate-50 p-4" aria-live="polite">
                {form.title.trim() ? <Entry pieces={preview} /> : <p className="text-sm text-slate-400">Your reference appears here as you type.</p>}
              </div>
              <div className="mt-3 flex gap-2">
                <Button variant="outline" size="sm" className="flex-1 gap-1.5" disabled={!form.title.trim()} onClick={() => void copy('preview', [preview])}>
                  {copied === 'preview' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}Copy
                </Button>
                <Button variant="gradient" size="sm" className="flex-1 gap-1.5" disabled={!form.title.trim()} onClick={addToList}>
                  <ListPlus className="h-3.5 w-3.5" />Add to list
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <Card className="mt-6">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-sm">Reference list</CardTitle>
            <CardDescription>
              {sorted.length === 0 ? 'Sources you add appear here, in alphabetical order.' : `${sorted.length} ${sorted.length === 1 ? 'source' : 'sources'} in ${STYLE_NAMES[style]}. Kept on this device.`}
            </CardDescription>
          </div>
          {sorted.length > 0 && (
            <div className="flex gap-2">
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void copy('all', sorted.map((item) => formatCitation(item.source, style)))}>
                {copied === 'all' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}Copy all
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                onClick={() => {
                  if (window.confirm('Remove every source from the list?')) persist([])
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />Clear
              </Button>
            </div>
          )}
        </CardHeader>
        <CardContent className="px-5 pb-5">
          {sorted.length === 0 ? (
            <div className="flex flex-col items-center py-8 text-center">
              <FileText className="mb-2 h-8 w-8 text-slate-300" />
              <p className="text-xs text-slate-500">Build a reference above and press Add to list.</p>
            </div>
          ) : (
            <ol className="space-y-3">
              {sorted.map((item) => {
                const pieces = formatCitation(item.source, style)
                return (
                  <li key={item.id} className="group flex items-start gap-3 rounded-xl px-2 py-1.5 hover:bg-slate-50">
                    <Entry pieces={pieces} className="flex-1" />
                    <div className="flex shrink-0 gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                      <button type="button" aria-label="Copy this reference" onClick={() => void copy(item.id, [pieces])} className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-emerald-700">
                        {copied === item.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                      <button type="button" aria-label="Remove this reference" onClick={() => persist(saved.filter((entry) => entry.id !== item.id))} className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-rose-600">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ol>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
