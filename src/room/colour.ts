/** Mixes a #rrggbb colour with white (by 0 to 1) or with black (by 0 to -1). */
export function mix(hex: string, by: number): string {
  const n = parseInt(hex.slice(1), 16)
  const to = by < 0 ? 0 : 255
  const part = (shift: number) => {
    const v = (n >> shift) & 255
    return Math.round(v + (to - v) * Math.abs(by))
      .toString(16)
      .padStart(2, '0')
  }
  return `#${part(16)}${part(8)}${part(0)}`
}

/** The darkest ink in the drawings: eyes, clock hands. */
export const INK = '#23302a'
