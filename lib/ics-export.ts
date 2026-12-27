import { addDays, format } from 'date-fns'
import type { CalendarEvent } from './types'

function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,')
}

function utc(date: Date): string {
  return date.toISOString().replace(/[-:]|\.\d{3}/g, '')
}

/** Calendar files allow 75 bytes per line; longer lines continue after a space. */
function fold(line: string): string {
  const encoder = new TextEncoder()
  const parts: string[] = []
  let current = ''
  let size = 0
  for (const character of line) {
    const bytes = encoder.encode(character).length
    if (size + bytes > 74) {
      parts.push(current)
      current = ''
      size = 0
    }
    current += character
    size += bytes
  }
  return [...parts, current].join('\r\n ')
}

export function buildICS(events: CalendarEvent[], now = new Date()): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ScholarFlow//Calendar//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:ScholarFlow']
  for (const event of events) {
    // The id stays the same, so importing again updates events in most calendars
    lines.push('BEGIN:VEVENT', `UID:${event.id}@scholarflow`, `DTSTAMP:${utc(now)}`)
    if (event.allDay) {
      lines.push(
        `DTSTART;VALUE=DATE:${format(event.startDate, 'yyyyMMdd')}`,
        `DTEND;VALUE=DATE:${format(addDays(event.endDate ?? event.startDate, 1), 'yyyyMMdd')}`,
      )
    } else {
      const end = event.endDate ?? new Date(event.startDate.getTime() + 60 * 60 * 1000)
      lines.push(`DTSTART:${utc(event.startDate)}`, `DTEND:${utc(end)}`)
    }
    const title = event.courseCode && !event.title.includes(event.courseCode) ? `${event.courseCode}: ${event.title}` : event.title
    lines.push(`SUMMARY:${escapeText(title)}`)
    if (event.location) lines.push(`LOCATION:${escapeText(event.location)}`)
    if (event.description) lines.push(`DESCRIPTION:${escapeText(event.description)}`)
    lines.push('END:VEVENT')
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n'
}
