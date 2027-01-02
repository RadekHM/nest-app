export type Sky = 'morning' | 'day' | 'evening' | 'night'

/** What the window shows at this hour. */
export function skyAt(hour: number): Sky {
  if (hour < 6 || hour >= 21) return 'night'
  if (hour < 10) return 'morning'
  return hour < 17 ? 'day' : 'evening'
}

/** It snows outside from December to February. */
export const isWinter = (day: Date) => [11, 0, 1].includes(day.getMonth())

/** When lamps are on. */
export const isDark = (sky: Sky) => sky === 'evening' || sky === 'night'
