// Pure helpers for AI input and output, covered by npm test.

/** A careful estimate: real tokens are usually a little fewer. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.5)
}

/** Removes a model's private thinking, also when the answer was cut off inside it. */
export function stripThinking(text: string): string {
  return text.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '').trimStart()
}

/** The same for streams, where a tag can be split over several pieces. */
export function createThinkingFilter(): (piece: string, last?: boolean) => string {
  let buffer = ''
  let thinking = false
  return (piece, last = false) => {
    buffer += piece
    let output = ''
    while (buffer) {
      const tag = thinking ? '</think>' : '<think>'
      const at = buffer.toLowerCase().indexOf(tag)
      if (at >= 0) {
        if (!thinking) output += buffer.slice(0, at)
        buffer = buffer.slice(at + tag.length)
        thinking = !thinking
        continue
      }
      // Keep a possible half tag for the next piece
      let keep = 0
      if (!last) {
        for (let size = Math.min(tag.length - 1, buffer.length); size > 0; size--) {
          if (tag.startsWith(buffer.slice(-size).toLowerCase())) { keep = size; break }
        }
      }
      if (!thinking) output += buffer.slice(0, buffer.length - keep)
      buffer = buffer.slice(buffer.length - keep)
      break
    }
    return output
  }
}

/** Reads the JSON object from an answer, even with code fences or text around it. */
export function parseJsonObject(raw: string): Record<string, unknown> {
  const text = stripThinking(raw)
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('The AI returned no JSON')
  const value: unknown = JSON.parse(text.slice(start, end + 1))
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('The AI returned no JSON object')
  return value as Record<string, unknown>
}

/** Shortens a long text by taking equal parts from start to end, so nothing is only from page one. */
export function spreadText(text: string, maxLength: number, parts = 6): string {
  if (text.length <= maxLength) return text
  const gap = '\n[...]\n'
  const size = Math.floor((maxLength - gap.length * (parts - 1)) / parts)
  const step = (text.length - size) / (parts - 1)
  return Array.from({ length: parts }, (_, index) => {
    const start = Math.round(index * step)
    return text.slice(start, start + size)
  }).join(gap)
}

const COMMON_WORDS = new Set('about after again also been before being could does doing each explain from give have help into just know like make more most much need only other over please question should show some such tell than that their them then there these they this those through using very want what when where which while will with would your'.split(' '))

export function keywords(text: string): string[] {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []
  return [...new Set(words.filter((word) => !COMMON_WORDS.has(word)))].slice(0, 12)
}

/** The passages of a long document that fit a question best, in their original order. */
export function relevantPassages(text: string, question: string, maxLength: number): string {
  if (text.length <= maxLength) return text
  const words = keywords(question)
  const size = 900
  const passages: Array<{ index: number; text: string; score: number }> = []
  for (let start = 0, index = 0; start < text.length; start += size, index++) {
    const passage = text.slice(start, start + size)
    const lower = passage.toLowerCase()
    passages.push({ index, text: passage, score: words.filter((word) => lower.includes(word)).length })
  }
  if (!passages.some((passage) => passage.score > 0)) return spreadText(text, maxLength)
  const chosen: typeof passages = []
  let length = 0
  for (const passage of [...passages].sort((a, b) => b.score - a.score || a.index - b.index)) {
    if (length + passage.text.length + 8 > maxLength) break
    chosen.push(passage)
    length += passage.text.length + 8
  }
  chosen.sort((a, b) => a.index - b.index)
  return chosen.map((passage, position) => (
    position > 0 && chosen[position - 1].index !== passage.index - 1 ? `\n[...]\n${passage.text}` : passage.text
  )).join('')
}

const SYLLABUS_LINE = /\d{1,2}[/-]\d{1,2}|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\d\s*%|\b(?:assignment|homework|quiz|test|exam|midterm|final|project|lab|paper|essay|presentation|report|reading|due|deadline|week|instructor|professor|office|textbook|grading|weight)/i

/** Keeps the lines of a long syllabus that can hold dates, grading or contact details. */
export function condenseSyllabus(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text
  const lines = text.split('\n')
  const keep = lines.map((line, index) => index < 15 || SYLLABUS_LINE.test(line))
  // A date often stands on the line below its title
  const useful = lines.filter((_, index) => keep[index] || keep[index + 1] || keep[index - 1]).join('\n')
  if (useful.length <= maxLength) return useful
  return spreadText(lines.filter((_, index) => keep[index]).join('\n'), maxLength, 8)
}

export interface ProposedTask {
  title: string
  due?: string
  type: 'assignment' | 'quiz' | 'exam' | 'project' | 'reading' | 'lab' | 'other'
  course?: string
  hours?: number
}

const TASK_BLOCK = /```tasks\s*\n([\s\S]*?)(?:```|$)/i
const TASK_TYPES = ['assignment', 'quiz', 'exam', 'project', 'reading', 'lab', 'other'] as const

/** Splits an answer into its text and the tasks it proposes. Nothing is added without the student. */
export function readProposedTasks(answer: string): { text: string; tasks: ProposedTask[]; unfinished: boolean } {
  const match = answer.match(TASK_BLOCK)
  if (!match) return { text: answer, tasks: [], unfinished: false }
  const text = answer.replace(TASK_BLOCK, '').trim()
  const unfinished = !match[0].trimEnd().endsWith('```') || match[0].trim().length < 12
  let rows: unknown = []
  try { rows = JSON.parse(match[1]) } catch { return { text, tasks: [], unfinished } }
  const tasks = (Array.isArray(rows) ? rows : []).slice(0, 20).flatMap((row): ProposedTask[] => {
    if (!row || typeof row !== 'object') return []
    const item = row as Record<string, unknown>
    const title = typeof item.title === 'string' ? item.title.trim().slice(0, 200) : ''
    if (!title) return []
    const due = typeof item.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.due) && !Number.isNaN(Date.parse(item.due)) ? item.due : undefined
    const hours = Number(item.hours)
    return [{
      title,
      due,
      type: TASK_TYPES.find((type) => type === item.type) ?? 'other',
      course: typeof item.course === 'string' ? item.course.trim().slice(0, 60) : undefined,
      hours: Number.isFinite(hours) && hours > 0 && hours <= 100 ? Math.round(hours * 10) / 10 : undefined,
    }]
  })
  return { text, tasks, unfinished }
}
