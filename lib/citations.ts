/**
 * Reference list entries in APA 7, MLA 9, Chicago (bibliography) and IEEE.
 * An entry is a list of pieces so the page can show italics and copy them to a
 * word processor as formatted text.
 */

export type CitationStyle = 'apa' | 'mla' | 'chicago' | 'ieee'
export type SourceType = 'book' | 'article' | 'website'

export interface Person {
  first: string
  last: string
  /** A group such as "World Health Organization" */
  group?: boolean
}

export interface Source {
  type: SourceType
  authors: Person[]
  title: string
  /** Year, or year-month-day for websites */
  date?: string
  publisher?: string
  edition?: string
  container?: string
  volume?: string
  issue?: string
  pages?: string
  doi?: string
  url?: string
  accessed?: string
}

export interface Piece {
  text: string
  italic?: boolean
}

export const STYLE_NAMES: Record<CitationStyle, string> = {
  apa: 'APA 7',
  mla: 'MLA 9',
  chicago: 'Chicago',
  ieee: 'IEEE',
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MLA_MONTHS = ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.']
const IEEE_MONTHS = ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'Jun.', 'Jul.', 'Aug.', 'Sep.', 'Oct.', 'Nov.', 'Dec.']

/** "Ada Lovelace", "Lovelace, Ada" or "\"World Health Organization\"", one per line */
export function parseAuthors(text: string): Person[] {
  return text
    .split(/\n|;/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const quoted = line.match(/^["“](.+)["”]$/)
      if (quoted) return { first: '', last: quoted[1].trim(), group: true }
      if (line.includes(',')) {
        const [last, ...rest] = line.split(',')
        return { first: rest.join(',').trim(), last: last.trim() }
      }
      const parts = line.split(/\s+/)
      if (parts.length === 1) return { first: '', last: parts[0], group: true }
      return { first: parts.slice(0, -1).join(' '), last: parts[parts.length - 1] }
    })
}

function initials(first: string): string {
  return first
    .split(/[\s]+/)
    .filter(Boolean)
    .map((name) => name.split('-').map((part) => `${part[0].toUpperCase()}.`).join('-'))
    .join(' ')
}

function parseDate(value?: string): { year?: string; month?: number; day?: number } {
  if (!value) return {}
  const match = value.trim().match(/^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/)
  if (!match) return { year: value.trim() }
  return {
    year: match[1],
    month: match[2] ? Number(match[2]) - 1 : undefined,
    day: match[3] ? Number(match[3]) : undefined,
  }
}

function endWith(text: string, mark: string): string {
  const trimmed = text.trim()
  return /[.?!]$/.test(trimmed) ? trimmed : `${trimmed}${mark}`
}

function doiLink(doi?: string): string | undefined {
  if (!doi) return undefined
  const clean = doi.trim().replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, '')
  return `https://doi.org/${clean}`
}

function pageRange(pages?: string): string | undefined {
  return pages?.trim().replace(/\s*[-–]\s*/, '–') || undefined
}

function joinList(names: string[], conjunction: string, serialComma = true): string {
  if (names.length <= 1) return names[0] ?? ''
  if (names.length === 2) return `${names[0]}${serialComma && conjunction === '&' ? ',' : ''} ${conjunction} ${names[1]}`
  return `${names.slice(0, -1).join(', ')}, ${conjunction} ${names[names.length - 1]}`
}

// ─── APA 7 ───────────────────────────────────────────────────────────────────

function apaAuthors(authors: Person[]): string {
  const names = authors.map((person) => (person.group || !person.first ? person.last : `${person.last}, ${initials(person.first)}`))
  if (names.length > 20) return `${names.slice(0, 19).join(', ')}, . . . ${names[names.length - 1]}`
  return joinList(names, '&')
}

function apa(source: Source): Piece[] {
  const { year, month, day } = parseDate(source.date)
  let dateText = year ?? 'n.d.'
  if (source.type === 'website' && year && month !== undefined) dateText += `, ${MONTHS[month]}${day ? ` ${day}` : ''}`
  const pieces: Piece[] = []
  const author = apaAuthors(source.authors)

  if (author) pieces.push({ text: `${endWith(author, '.')} (${dateText}). ` })

  if (source.type === 'article') {
    const title = endWith(source.title, '.')
    pieces.push({ text: author ? `${title} ` : `${title} (${dateText}). ` })
    if (source.container) {
      pieces.push({ text: source.container, italic: true })
      if (source.volume) {
        pieces.push({ text: ', ' })
        pieces.push({ text: source.volume, italic: true })
      }
      if (source.issue) pieces.push({ text: `(${source.issue})` })
      const pages = pageRange(source.pages)
      pieces.push({ text: pages ? `, ${pages}.` : '.' })
    }
  } else {
    let title = source.title.trim()
    if (source.type === 'book' && source.edition) {
      pieces.push({ text: title, italic: true })
      title = ''
      pieces.push({ text: ` (${source.edition} ed.).` })
    } else {
      pieces.push({ text: endWith(title, '.'), italic: true })
    }
    if (!author) pieces.push({ text: ` (${dateText}).` })
    const by = source.type === 'book' ? source.publisher : source.container
    if (by && !source.authors.some((person) => person.group && person.last === by)) pieces.push({ text: ` ${endWith(by, '.')}` })
  }

  const link = doiLink(source.doi) ?? source.url
  if (link) pieces.push({ text: ` ${link}` })
  return pieces
}

// ─── MLA 9 ───────────────────────────────────────────────────────────────────

function mlaAuthors(authors: Person[]): string {
  const display = (person: Person, inverted: boolean) =>
    person.group || !person.first ? person.last : inverted ? `${person.last}, ${person.first}` : `${person.first} ${person.last}`
  if (authors.length === 0) return ''
  if (authors.length === 1) return display(authors[0], true)
  if (authors.length === 2) return `${display(authors[0], true)}, and ${display(authors[1], false)}`
  return `${display(authors[0], true)}, et al`
}

function mlaDate(value?: string): string | undefined {
  const { year, month, day } = parseDate(value)
  if (!year) return undefined
  if (month === undefined) return year
  return `${day ? `${day} ` : ''}${MLA_MONTHS[month]} ${year}`
}

function mla(source: Source): Piece[] {
  const pieces: Piece[] = []
  const author = mlaAuthors(source.authors)
  if (author) pieces.push({ text: `${endWith(author, '.')} ` })
  const date = mlaDate(source.date)

  if (source.type === 'book') {
    pieces.push({ text: endWith(source.title, '.'), italic: true })
    const parts = [source.edition ? `${source.edition} ed.` : '', source.publisher ?? '', date ?? ''].filter(Boolean)
    if (parts.length) pieces.push({ text: ` ${parts.join(', ')}.` })
  } else {
    pieces.push({ text: `“${endWith(source.title, '.')}” ` })
    if (source.container) {
      pieces.push({ text: source.container, italic: true })
      const parts = [
        source.volume ? `vol. ${source.volume}` : '',
        source.issue ? `no. ${source.issue}` : '',
        date ?? '',
        source.pages ? `${source.pages.includes('-') || source.pages.includes('–') ? 'pp.' : 'p.'} ${source.pages.replace('–', '-')}` : '',
      ].filter(Boolean)
      pieces.push({ text: parts.length ? `, ${parts.join(', ')}` : '' })
    } else if (date) {
      pieces.push({ text: date })
    }
    const link = doiLink(source.doi) ?? source.url?.replace(/^https?:\/\//, '')
    pieces.push({ text: link ? `, ${link}.` : '.' })
    if (source.type === 'website' && source.accessed) pieces.push({ text: ` Accessed ${mlaDate(source.accessed)}.` })
  }
  return pieces
}

// ─── Chicago (bibliography) ─────────────────────────────────────────────────

function chicagoAuthors(authors: Person[]): string {
  const display = (person: Person, inverted: boolean) =>
    person.group || !person.first ? person.last : inverted ? `${person.last}, ${person.first}` : `${person.first} ${person.last}`
  if (authors.length === 0) return ''
  const shown = authors.length > 10 ? authors.slice(0, 7) : authors
  const names = shown.map((person, index) => display(person, index === 0))
  if (authors.length > 10) return `${names.join(', ')}, et al`
  if (names.length === 2) return `${names[0]}, and ${names[1]}`
  return joinList(names, 'and')
}

function chicago(source: Source): Piece[] {
  const pieces: Piece[] = []
  const author = chicagoAuthors(source.authors)
  if (author) pieces.push({ text: `${endWith(author, '.')} ` })
  const { year, month, day } = parseDate(source.date)

  if (source.type === 'book') {
    pieces.push({ text: endWith(source.title, '.'), italic: true })
    if (source.edition) pieces.push({ text: ` ${source.edition} ed.` })
    const parts = [source.publisher, year].filter(Boolean)
    if (parts.length) pieces.push({ text: ` ${parts.join(', ')}.` })
  } else if (source.type === 'article') {
    pieces.push({ text: `“${endWith(source.title, '.')}” ` })
    if (source.container) pieces.push({ text: source.container, italic: true })
    const volume = [source.volume, source.issue ? `no. ${source.issue}` : ''].filter(Boolean).join(', ')
    pieces.push({ text: `${volume ? ` ${volume}` : ''}${year ? ` (${year})` : ''}${source.pages ? `: ${pageRange(source.pages)}` : ''}.` })
  } else {
    pieces.push({ text: `“${endWith(source.title, '.')}” ` })
    if (source.container) pieces.push({ text: `${endWith(source.container, '.')} ` })
    if (year) pieces.push({ text: `${month !== undefined ? `${MONTHS[month]} ${day ? `${day}, ` : ''}` : ''}${year}. ` })
  }
  const link = doiLink(source.doi) ?? source.url
  if (link) pieces.push({ text: `${source.type === 'website' ? '' : ' '}${link}.` })
  return pieces.map((piece, index) => (index === pieces.length - 1 ? { ...piece, text: piece.text.trimEnd() } : piece))
}

// ─── IEEE ────────────────────────────────────────────────────────────────────

function ieeeAuthors(authors: Person[]): string {
  const names = authors.map((person) => (person.group || !person.first ? person.last : `${initials(person.first)} ${person.last}`))
  if (names.length > 6) return `${names[0]} et al.`
  if (names.length === 2) return `${names[0]} and ${names[1]}`
  return joinList(names, 'and')
}

function ieee(source: Source): Piece[] {
  const pieces: Piece[] = []
  const author = ieeeAuthors(source.authors)
  const { year, month, day } = parseDate(source.date)
  if (author) pieces.push({ text: `${author}, ` })

  if (source.type === 'book') {
    pieces.push({ text: source.title.trim(), italic: true })
    const published = [source.publisher, year].filter(Boolean).join(', ')
    pieces.push({ text: `${source.edition ? `, ${source.edition} ed.` : '.'}${published ? ` ${published}.` : ''}` })
  } else if (source.type === 'article') {
    pieces.push({ text: `“${source.title.trim()},” ` })
    if (source.container) pieces.push({ text: source.container, italic: true })
    const parts = [
      source.volume ? `vol. ${source.volume}` : '',
      source.issue ? `no. ${source.issue}` : '',
      source.pages ? `pp. ${pageRange(source.pages)}` : '',
      year ? `${month !== undefined ? `${IEEE_MONTHS[month]} ` : ''}${year}` : '',
    ].filter(Boolean)
    pieces.push({ text: parts.length ? `, ${parts.join(', ')}` : '' })
    const doi = source.doi?.trim().replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, '')
    pieces.push({ text: doi ? `, doi: ${doi}.` : '.' })
  } else {
    pieces.push({ text: `“${source.title.trim()},” ` })
    if (source.container) pieces.push({ text: `${source.container}. ` })
    const accessed = parseDate(source.accessed)
    if (accessed.year) {
      pieces.push({ text: `Accessed: ${accessed.month !== undefined ? `${IEEE_MONTHS[accessed.month]} ` : ''}${accessed.day ? `${accessed.day}, ` : ''}${accessed.year}. ` })
    } else if (year) {
      pieces.push({ text: `${month !== undefined ? `${IEEE_MONTHS[month]} ${day ? `${day}, ` : ''}` : ''}${year}. ` })
    }
    if (source.url) pieces.push({ text: `[Online]. Available: ${source.url}` })
  }
  return pieces.map((piece, index) => (index === pieces.length - 1 ? { ...piece, text: piece.text.trimEnd() } : piece))
}

export function formatCitation(source: Source, style: CitationStyle): Piece[] {
  const clean: Source = { ...source, title: source.title.trim() || 'Untitled' }
  if (style === 'apa') return apa(clean)
  if (style === 'mla') return mla(clean)
  if (style === 'chicago') return chicago(clean)
  return ieee(clean)
}

export function piecesToText(pieces: Piece[]): string {
  return pieces.map((piece) => piece.text).join('').replace(/\s+/g, ' ').trim()
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function piecesToHtml(pieces: Piece[]): string {
  return pieces.map((piece) => (piece.italic ? `<i>${escapeHtml(piece.text)}</i>` : escapeHtml(piece.text))).join('')
}

/** The word the reference list is sorted by */
export function sortKey(source: Source): string {
  return (source.authors[0]?.last || source.title).toLowerCase().replace(/^(the|a|an)\s+/, '')
}
