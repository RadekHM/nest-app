import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CoinIcon } from '../components/Coins'
import { coinText } from '../lib/coins'
import type { SketchbookPage } from '../lib/games'
import { moduleName } from '../lib/modules'
import { useReady } from '../lib/nest-context'
import { Still } from '../modules/games/Replay'
import { THINGS, thingByKey } from './catalog'
import { FREE, isOurs, isOut, rowOf, type LivingRoom, type ThingRow } from './living'
import { GROUNDS, paperByKey, WALLS } from './papers'
import { Preview } from './Preview'
import './Decorate.css'

interface Props {
  living: LivingRoom
  /** Spots in use: the switched-on modules. */
  spots: string[]
  /** A thing, 'wall' or 'ground'. */
  picked: string | null
  onPick: (what: string | null) => void
  onPlace: (item: string, change: Partial<ThingRow>) => void
  onPaper: (item: string, colour: string | null) => void
  /** Puts a drawing in a frame. */
  onHang: (item: string, round: string) => void
  onGiveBack: (item: string) => void
  onShop: () => void
  onDone: () => void
}

/** The panel under the room while decorating: what you can do with the thing you picked. */
export function Decorate({ living, picked, onShop, onDone, ...rest }: Props) {
  const thing = picked ? thingByKey(picked) : undefined
  const title = thing?.name ?? (picked === 'wall' ? 'The wall' : picked === 'ground' ? 'The floor' : 'Make it yours')
  // In a portal, over the bottom bar: there's nowhere to go until you're done.
  return createPortal(
    <section className="decorate rise" aria-label="Decorate">
      <div className="decorate__top">
        <h2 className="decorate__title">{title}</h2>
        <button type="button" className="decorate__button squish" onClick={onShop}>
          Shop
        </button>
        <button type="button" className="decorate__button decorate__button--done squish" onClick={onDone}>
          Done
        </button>
      </div>
      <div className="decorate__body">
        {thing ? (
          <ThingTools living={living} item={thing.key} {...rest} />
        ) : picked === 'wall' || picked === 'ground' ? (
          <PaperTools living={living} what={picked} {...rest} />
        ) : (
          <PutAway living={living} {...rest} />
        )}
      </div>
    </section>,
    document.body,
  )
}

type Tools = Omit<Props, 'picked' | 'onShop' | 'onDone'>

function ThingTools({ living, item, onPlace, onPick, onHang, onGiveBack }: Tools & { item: string }) {
  const thing = thingByKey(item)!
  const row = rowOf(living, item)
  const [mains, accents] = thing.colours
  const main = row?.colours[0] ?? mains[0]
  const accent = row?.colours[1] ?? accents?.[0]
  const paint = (colour: string, second = accent) => onPlace(item, { colours: second ? [colour, second] : [colour] })
  // A free shortcut can't go: how else would you open it?
  const stays = thing.spot !== undefined && FREE.has(item)
  return (
    <>
      {thing.frame && <Drawings now={row?.picture ?? undefined} onPick={(round) => onHang(item, round)} />}
      <Swatches label="Colour" colours={mains} now={main} onPick={(c) => paint(c)} />
      {accents && <Swatches label="Details" colours={accents} now={accent} onPick={(c) => paint(main, c)} />}
      <div className="decorate__actions">
        {stays ? (
          <p className="decorate__hint">{stayingWords(thing.spot!)}</p>
        ) : (
          <button
            type="button"
            className="decorate__button squish"
            onClick={() => {
              onPlace(item, { out: false })
              onPick(null)
            }}
          >
            Put away
          </button>
        )}
        {row && row.paid > 0 && <GiveBack coins={row.paid} onClick={() => onGiveBack(item)} />}
      </div>
    </>
  )
}

/** Our Sketchbook, to pick what hangs in a frame. */
function Drawings({ now, onPick }: { now?: string; onPick: (round: string) => void }) {
  const { api } = useReady()
  const [pages, setPages] = useState<SketchbookPage[] | 'failed' | null>(null)
  useEffect(() => {
    let alive = true
    api.sketchbook().then(
      (p) => alive && setPages(p),
      () => alive && setPages('failed'),
    )
    return () => {
      alive = false
    }
  }, [api])
  if (!pages || pages === 'failed' || pages.length === 0) {
    return (
      <p className="decorate__hint">
        {!pages
          ? 'Opening the Sketchbook…'
          : pages === 'failed'
            ? "We couldn't open the Sketchbook. Check the connection."
            : 'Your drawings from Doodle go in here, once there are some.'}
      </p>
    )
  }
  return (
    <Strip label="Drawings">
      {pages.map((p) => (
        <button
          key={p.round_id}
          type="button"
          className="strip__item squish"
          aria-pressed={p.round_id === now}
          onClick={() => onPick(p.round_id)}
        >
          <Still strokes={p.strokes} label="" />
          <span>{p.word ?? 'A drawing'}</span>
        </button>
      ))}
    </Strip>
  )
}

const stayingWords = (spot: string) =>
  spot === 'window' ? 'The window stays, but the shop has another one.' : `It opens ${spot === 'us' ? 'Us' : moduleName(spot)}, so it stays. The shop has another look for it.`

function PaperTools({ living, what, onPaper, onGiveBack }: Tools & { what: 'wall' | 'ground' }) {
  const now = living[what]
  const colour = what === 'wall' ? living.wall_colour : living.ground_colour
  const ours = (what === 'wall' ? WALLS : GROUNDS).filter((p) => isOurs(living, p.key))
  const colours = paperByKey(now)?.colours ?? []
  const paid = rowOf(living, now)?.paid ?? 0
  return (
    <>
      <Swatches label="Colour" colours={colours} now={colour ?? colours[0]} onPick={(c) => onPaper(now, c)} />
      <Strip label={what === 'wall' ? 'Your wallpapers' : 'Your floors'}>
        {ours.map((p) => (
          <StripItem key={p.key} item={p.key} name={p.name} on={p.key === now} onClick={() => onPaper(p.key, null)} />
        ))}
      </Strip>
      {paid > 0 && (
        <div className="decorate__actions">
          <GiveBack coins={paid} onClick={() => onGiveBack(now)} />
        </div>
      )}
    </>
  )
}

/** Nothing picked: a hint, and everything we own that isn't in the room. */
function PutAway({ living, spots, onPlace, onPick }: Tools) {
  const here = [undefined, 'us', 'window', ...spots]
  const away = THINGS.filter((t) => isOurs(living, t.key) && !isOut(living, t.key) && here.includes(t.spot))
  return (
    <>
      <p className="decorate__hint">Drag things where you like them. Tap a thing, the wall or the floor to change its colours.</p>
      {away.length > 0 && (
        <Strip label="Put away">
          {away.map((t) => (
            <StripItem
              key={t.key}
              item={t.key}
              name={t.name}
              colours={rowOf(living, t.key)?.colours}
              onClick={() => {
                onPlace(t.key, { out: true })
                onPick(t.key)
              }}
            />
          ))}
        </Strip>
      )}
    </>
  )
}

function Swatches({ label, colours, now, onPick }: { label: string; colours: string[]; now?: string; onPick: (colour: string) => void }) {
  return (
    <div className="swatches" role="group" aria-label={label}>
      {colours.map((c, i) => (
        <button
          key={c}
          type="button"
          className="swatch squish"
          style={{ background: c }}
          aria-label={`${label} ${i + 1}`}
          aria-pressed={c === now}
          onClick={() => onPick(c)}
        />
      ))}
    </div>
  )
}

const Strip = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="strip" role="group" aria-label={label}>
    {children}
  </div>
)

function StripItem({ item, name, colours, on, onClick }: { item: string; name: string; colours?: string[]; on?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="strip__item squish" aria-pressed={on} onClick={onClick}>
      <Preview item={item} colours={colours} />
      <span>{name}</span>
    </button>
  )
}

const GiveBack = ({ coins, onClick }: { coins: number; onClick: () => void }) => (
  <button type="button" className="decorate__button squish" onClick={onClick}>
    Give back for {coinText(coins)}
    <CoinIcon size={18} />
    <span className="visually-hidden">coins</span>
  </button>
)
