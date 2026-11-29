import type { Profile } from '../../lib/api'
import type { Route } from '../../lib/route'

/** A page inside Games: #/m/games, #/m/games/doodle, #/m/games/sketchbook/<id>. */
export const gamesRoute = (sub: string[] = []): Route => ({ name: 'module', key: 'games', sub })

/** The other one of us, for "Didem is drawing". */
export function partnerName(members: Profile[], me: string): string {
  return members.find((m) => m.id !== me && !m.disabled)?.display_name ?? 'Your partner'
}
