import { useState } from 'react'
import { BirdAvatar } from '../../components/birds'
import type { Profile } from '../../lib/api'
import {
  DEFAULT_TILES,
  HINT_NAMES,
  TRAIT_NAMES,
  duration,
  outcomeLine,
  pickTiles,
  portraitUrl,
  tileLabel,
  tileText,
  type ChampGuessShown,
  type ChampOutcome,
  type ChampSide,
  type Tile,
  type Trait,
} from '../../lib/champ'

const ARROWS: Record<NonNullable<Tile['arrow']>, string> = {
  later: ' ↑',
  higher: ' ↑',
  bigger: ' ↑',
  older: ' ↑',
  earlier: ' ↓',
  lower: ' ↓',
  smaller: ' ↓',
  younger: ' ↓',
}

// Where a long word may break on a narrow tile ("Marks-man", not "Marksma n").
const SOFT_BREAKS: [RegExp, string][] = [
  [/Marksman/g, 'Marks\u00ADman'],
  [/Difficulty/g, 'Diffi\u00ADculty'],
  [/Cooldown/g, 'Cool\u00ADdown'],
  [/cooldown/g, 'cool\u00ADdown'],
  [/Teleport/g, 'Tele\u00ADport'],
  [/Chemically/g, 'Chemi\u00ADcally'],
  [/Magically/g, 'Magi\u00ADcally'],
]
const soft = (text: string) => SOFT_BREAKS.reduce((t, [word, broken]) => t.replace(word, broken), text)

/** A champion's square portrait from Riot's servers, or their initial if it can't load. */
export function Portrait({ version, ddId, name, size = 44 }: { version?: string; ddId: string; name: string; size?: number }) {
  const [broken, setBroken] = useState(false)
  if (broken) {
    return (
      <span className="portrait portrait--empty" style={{ width: size, height: size }} aria-hidden="true">
        {name.slice(0, 1)}
      </span>
    )
  }
  return (
    <img
      className="portrait"
      src={portraitUrl(version, ddId)}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      onError={() => setBroken(true)}
    />
  )
}

function TileView({ tile }: { tile: Tile }) {
  return (
    <li className={`tile tile--${tile.missing ? 'missing' : tile.match}`} aria-label={tileLabel(tile)}>
      <small>{soft(TRAIT_NAMES[tile.trait])}</small>
      <span>
        {soft(tileText(tile))}
        {tile.arrow && (
          <b className="tile__arrow" aria-hidden="true">
            {ARROWS[tile.arrow]}
          </b>
        )}
      </span>
    </li>
  )
}

/** One guess: who it was, and the tiles picked (eight of them). */
export function GuessCard({
  shown,
  version,
  fresh = false,
  tiles = DEFAULT_TILES,
}: {
  shown: ChampGuessShown
  version?: string
  fresh?: boolean
  tiles?: readonly Trait[]
}) {
  const right = shown.tiles.every((t) => t.match === 'exact')
  return (
    <li className={`champ-guess ${fresh ? 'champ-guess--fresh' : ''} ${right ? 'champ-guess--right' : ''}`}>
      <div className="champ-guess__who">
        <Portrait version={version} ddId={shown.dd_id} name={shown.name} size={40} />
        <strong>{shown.name}</strong>
      </div>
      <ul className="tiles" aria-label={`${shown.name}'s clues`}>
        {pickTiles(shown.tiles, tiles).map((t) => (
          <TileView key={t.trait} tile={t} />
        ))}
      </ul>
    </li>
  )
}

/** "Radek: 4 guesses, 1:05, opened the title". */
function SideLine({ side, member, me }: { side: ChampSide; member?: Profile; me: string }) {
  const name = side.player === me ? 'You' : (member?.display_name ?? 'Your partner')
  let detail: string
  if (!side.started) detail = 'not started'
  else if (side.guesses === undefined) detail = side.solved ? 'found it' : side.out ? 'ran out of guesses' : 'playing'
  else if (side.out) detail = `ran out of guesses (${side.guesses})`
  else if (!side.solved) detail = `didn't find it in ${side.guesses}`
  else detail = `${side.guesses} ${side.guesses === 1 ? 'guess' : 'guesses'} · ${duration(side.seconds)}`
  const hints = (side.hints ?? []).filter((h) => h in HINT_NAMES).map((h) => HINT_NAMES[h].toLowerCase())
  return (
    <li className="duel__side">
      {member && <BirdAvatar bird={member.avatar} size={34} decorative />}
      <span>
        <strong>{name}</strong>
        <span>{detail}</span>
        {hints.length > 0 && <small>Hints: {hints.join(', ')}</small>}
      </span>
    </li>
  )
}

/** The duel for one day: who did what, and who won. */
export function DuelCard({
  title,
  outcome,
  sides,
  members,
  me,
  champion,
  version,
}: {
  title: string
  outcome?: ChampOutcome
  sides: ChampSide[]
  members: Profile[]
  me: string
  champion?: { dd_id: string; name: string; title?: string }
  version?: string
}) {
  const names = Object.fromEntries(members.map((m) => [m.id, m.display_name]))
  const won = outcome?.result === 'won' && outcome.winner === me
  return (
    <section className={`panel duel ${won ? 'duel--won' : ''}`} aria-label={title}>
      <div className="duel__head">
        <span className="panel__label">{title}</span>
        <strong>{outcomeLine(outcome, me, names)}</strong>
      </div>
      {champion && (
        <div className="duel__champ">
          <Portrait version={version} ddId={champion.dd_id} name={champion.name} size={36} />
          <span>
            <strong>{champion.name}</strong>
            {champion.title && <small>{champion.title}</small>}
          </span>
        </div>
      )}
      <ul className="duel__sides">
        {sides.map((s) => (
          <SideLine key={s.player} side={s} member={members.find((m) => m.id === s.player)} me={me} />
        ))}
      </ul>
    </section>
  )
}
