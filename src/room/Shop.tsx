import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { CoinIcon } from '../components/Coins'
import { coinText } from '../lib/coins'
import { THINGS } from './catalog'
import { isOurs, isOut, priceOf, rowOf, type LivingRoom } from './living'
import { MagpieArt } from './Magpie'
import { GROUNDS, WALLS } from './papers'
import { Preview } from './Preview'
import type { Shelf, Thing } from './types'
import './Shop.css'

const SHELVES: { key: Shelf; name: string }[] = [
  { key: 'little', name: 'Little things' },
  { key: 'furniture', name: 'Furniture' },
  { key: 'looks', name: 'New looks' },
  { key: 'walls', name: 'Walls' },
  { key: 'floors', name: 'Floors and rugs' },
]

type Good = Pick<Thing, 'key' | 'name' | 'note' | 'shelf' | 'spot'>
const GOODS: Good[] = [...THINGS, ...WALLS, ...GROUNDS]

interface Props {
  living: LivingRoom
  coins: number
  /** Spots in use: a new look for a module that's off is no use. */
  spots: string[]
  /** True while a purchase is on its way. */
  busy: boolean
  onBuy: (item: string) => void
  onPutOut: (item: string) => void
  onClose: () => void
}

/** The magpie collects shiny things, and sells furniture for our coins. */
export function Shop({ living, coins, spots, busy, onBuy, onPutOut, onClose }: Props) {
  const [shelf, setShelf] = useState<Shelf>('little')
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const here = [undefined, 'us', 'window', ...spots]
  const goods = GOODS.filter((g) => g.shelf === shelf && here.includes(g.spot))
  const ours = goods.filter((g) => isOurs(living, g.key))
  const price = (g: Good) => priceOf(living, g.key) ?? 0
  const forSale = goods.filter((g) => price(g) > 0 && !ours.includes(g)).sort((a, b) => price(a) - price(b))

  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet shop rise" role="dialog" aria-modal="true" aria-label="The magpie's shop" onClick={(e) => e.stopPropagation()}>
        <header className="shop__top">
          <svg width="56" height="56" viewBox="6 14 56 50" aria-hidden="true">
            <MagpieArt />
          </svg>
          <h2 className="shop__title">The magpie's shop</h2>
          <p className="shop__coins" aria-label={`You have ${coinText(coins)} coins`}>
            <CoinIcon size={22} />
            {coinText(coins)}
          </p>
        </header>
        <div className="shop__shelves" role="tablist" aria-label="Shelves">
          {SHELVES.map((s) => (
            <button
              key={s.key}
              type="button"
              role="tab"
              className="shop__shelf squish"
              aria-selected={s.key === shelf}
              onClick={(e) => {
                setShelf(s.key)
                e.currentTarget.scrollIntoView?.({ inline: 'center', block: 'nearest', behavior: 'smooth' })
              }}
            >
              {s.name}
            </button>
          ))}
        </div>

        <div className="shop__goods" key={shelf}>
          {living.shop.length === 0 && <p className="shop__empty">The magpie is out. Look in again when your phone has signal.</p>}
          {living.shop.length > 0 && forSale.length === 0 && <p className="shop__empty">You have everything from this shelf!</p>}
          <ul className="goods">
            {forSale.map((g) => (
              <li key={g.key} className="good">
                <Label good={g} />
                <Buy name={g.name} price={price(g)} coins={coins} busy={busy} onBuy={() => onBuy(g.key)} />
              </li>
            ))}
          </ul>
          {ours.length > 0 && (
            <>
              <h3 className="panel__label">Yours</h3>
              <ul className="goods">
                {ours.map((g) => (
                  <li key={g.key} className="good">
                    <Label good={g} colours={rowOf(living, g.key)?.colours} />
                    {isOut(living, g.key) ? (
                      <p className="good__out">In the room</p>
                    ) : (
                      <button type="button" className="good__buy good__buy--ours squish" onClick={() => onPutOut(g.key)}>
                        Put it out
                        <span className="visually-hidden">: {g.name}</span>
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <button type="button" className="button button--soft squish shop__close" onClick={onClose}>
          Close
        </button>
      </div>
    </div>,
    document.body,
  )
}

const Label = ({ good, colours }: { good: Good; colours?: string[] }) => (
  <>
    <Preview item={good.key} colours={colours} />
    <span className="good__name">{good.name}</span>
    {good.note && <span className="good__note">{good.note}</span>}
  </>
)

function Buy({ name, price, coins, busy, onBuy }: { name: string; price: number; coins: number; busy: boolean; onBuy: () => void }) {
  if (coins < price) {
    return (
      <p className="good__short">
        <span>
          <CoinIcon size={18} /> {coinText(price)}
        </span>
        {coinText(price - coins)} to go
      </p>
    )
  }
  return (
    <button type="button" className="good__buy squish" disabled={busy} onClick={onBuy} aria-label={`Buy ${name} for ${coinText(price)} coins`}>
      <CoinIcon size={20} />
      {coinText(price)}
    </button>
  )
}
