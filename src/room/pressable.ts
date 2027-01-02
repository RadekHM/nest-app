import type { KeyboardEvent } from 'react'

/** Makes a drawing in the room a button: tap it, or focus it and press Enter or Space. */
export function pressable(onPress: () => void) {
  return {
    role: 'button' as const,
    tabIndex: 0,
    onClick: onPress,
    onKeyDown: keyPress(onPress),
  }
}

export const keyPress = (onPress: () => void) => (e: KeyboardEvent) => {
  if (e.key !== 'Enter' && e.key !== ' ') return
  e.preventDefault()
  onPress()
}
