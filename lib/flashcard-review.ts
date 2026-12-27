import type { CardReview, FlashcardDeck } from './types'

// Days until a card comes back, by box. A forgotten card returns to box 0.
const DAYS = [0, 1, 3, 7, 14, 30]

export function reviewCard(previous: CardReview | undefined, remembered: boolean, now = new Date()): CardReview {
  const box = remembered ? Math.min(DAYS.length - 1, (previous?.box ?? 0) + 1) : 0
  const due = new Date(now)
  due.setDate(due.getDate() + DAYS[box])
  // Cards become due at the start of a day, not at the exact minute of the last review
  if (box > 0) due.setHours(0, 0, 0, 0)
  return { box, due: due.toISOString() }
}

/** Positions of the cards to review now: new, forgotten, or past their date. */
export function dueCards(deck: FlashcardDeck, now = new Date()): number[] {
  return deck.cards.flatMap((_, index) => {
    const review = deck.reviews[index]
    return !review || new Date(review.due) <= now ? [index] : []
  })
}

export function knownCards(deck: FlashcardDeck): number {
  return deck.cards.filter((_, index) => (deck.reviews[index]?.box ?? 0) >= 3).length
}
