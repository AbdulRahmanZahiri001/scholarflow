/**
 * Reads a class schedule written the way people write it, such as
 * "Mon / Wed / Fri 9:00–9:50 AM" or "TTh 1:00–2:15 PM".
 */

// Maps day abbreviations to JS getDay() values (0=Sun … 6=Sat).
// Order matters: check 'Th'/'Tu'/'Su'/'Sa' before single letters.
const DAY_MAP: Record<string, number> = {
  Su: 0, M: 1, Mo: 1, Tu: 2, T: 2, W: 3, Th: 4, F: 5, Sa: 6, S: 6,
}
const DAY_PATTERN = /Th|Su|Sa|Tu|Mo|M|W|F|T|S/g

function toMinutes(time: string, meridiem: string | undefined): number {
  const [h, m] = time.split(':').map(Number)
  let hours = h
  if (meridiem?.toUpperCase() === 'PM' && hours < 12) hours += 12
  if (meridiem?.toUpperCase() === 'AM' && hours === 12) hours = 0
  return hours * 60 + m
}

function toClock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

export function parseSchedule(schedule: string): { days: number[]; startTime: string; endTime: string } | null {
  const timeRe = /(\d{1,2}:\d{2})\s*(AM|PM)?\s*[-–]\s*(\d{1,2}:\d{2})\s*(AM|PM)?/i
  const tm = schedule.match(timeRe)
  if (!tm) return null
  const dayPart = schedule.slice(0, tm.index)
  const days: number[] = []
  for (const match of dayPart.matchAll(DAY_PATTERN)) {
    const day = DAY_MAP[match[0]]
    if (day !== undefined && !days.includes(day)) days.push(day)
  }
  if (!days.length) return null

  const end = toMinutes(tm[3], tm[4] ?? tm[2])
  let start = toMinutes(tm[1], tm[2] ?? tm[4])
  // "11:00–12:15 PM" starts in the morning: a start after the end means the
  // shared AM/PM only belonged to the end time
  if (!tm[2] && start > end) start -= 12 * 60
  return { days, startTime: toClock(start), endTime: toClock(end) }
}
