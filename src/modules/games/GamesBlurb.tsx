import { useGamesToday } from './useGamesToday'

/** The lines in Everything: what's waiting in each game that's on. */
export function GamesBlurb() {
  const { doodle, champ } = useGamesToday()
  if (!doodle && !champ) return <>Little games for the two of us</>
  return (
    <>
      {doodle && <span className="games-blurb__line">Doodle: {doodle.line}</span>}
      {champ && <span className="games-blurb__line">Daily Champ: {champ.line}</span>}
    </>
  )
}
