import { useCallback, useState } from 'react'
import type { Api, Profile } from '../lib/api'
import type { CoinJar } from '../lib/coins'
import { useToast } from '../lib/toast-context'
import { useRoom } from '../lib/useRoom'
import type { ModuleDef } from '../modules/registry'
import { thingByKey } from './catalog'
import { Decorate } from './Decorate'
import { firstPlace, priceOf, rowOf } from './living'
import { paperByKey } from './papers'
import { Room } from './Room'
import { Shop } from './Shop'
import { usePictures } from './usePictures'

interface Props {
  api: Api
  jar: CoinJar | null
  modules: ModuleDef[]
  birds: Profile[]
  pinned: string[]
  now: Date
  onOpen: (key: string) => void
  onTogglePin: (key: string) => void
  onUs: () => void
  onPicture: (round: string) => void
}

/** Our living room with its shop, and everything you can do to it. */
export function OurRoom({ api, jar, modules, onPicture, ...room }: Props) {
  const toast = useToast()
  const { living, place, hang, paper, buy, giveBack } = useRoom(
    api,
    useCallback(() => toast("That didn't save. Try again when there's signal."), [toast]),
  )
  const [decorating, setDecorating] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const [shopping, setShopping] = useState(false)
  const [busy, setBusy] = useState(false)
  const spots = modules.map((m) => m.key)
  const pictures = usePictures(
    api,
    living.things.flatMap((t) => t.picture ?? []),
  )

  const nameOf = (item: string) => (thingByKey(item) ?? paperByKey(item))?.name ?? 'It'
  /** Closes the shop and shows the thing in the room, ready to move and paint. */
  const showOff = (item: string) => {
    setShopping(false)
    setDecorating(true)
    const shelf = paperByKey(item)?.shelf
    setPicked(shelf === 'walls' ? 'wall' : shelf === 'floors' ? 'ground' : item)
  }

  const buyIt = async (item: string) => {
    const before = living
    setBusy(true)
    const answer = await buy(item, firstPlace(living, item))
    setBusy(false)
    if (!answer) return
    if (answer === 'not_enough') return toast('There are not enough coins in the jar for that.')
    if (answer === 'not_for_sale') return toast("The magpie doesn't have that right now.")
    showOff(item)
    if (answer === 'ours') return toast(`${nameOf(item)}: already yours!`)
    toast(`${nameOf(item)} is yours!`, {
      action: {
        label: 'Undo',
        onClick: () => {
          setPicked(null)
          void giveBack(item)
          // Back to the wallpaper or floor from before, not the plain one.
          const shelf = paperByKey(item)?.shelf
          if (shelf === 'walls') paper(before.wall, before.wall_colour)
          if (shelf === 'floors') paper(before.ground, before.ground_colour)
        },
      },
    })
  }

  const giveItBack = (item: string) => {
    const row = rowOf(living, item)
    if (!row) return
    setPicked(null)
    void giveBack(item)
    const again = async () => {
      if ((await buy(item, row)) !== 'bought') return
      if (thingByKey(item)) place(item, { colours: row.colours })
      if (row.picture) hang(item, row.picture)
      showOff(item)
    }
    toast(
      `${nameOf(item)} went back to the magpie.`,
      // Out of its season the shop wouldn't sell it again.
      priceOf(living, item) === undefined ? {} : { action: { label: 'Undo', onClick: () => void again() } },
    )
  }

  return (
    <div className="room-frame">
      <Room
        living={living}
        pictures={pictures}
        modules={modules}
        onPicture={spots.includes('games') ? onPicture : undefined}
        decorating={decorating ? { picked, onPick: setPicked, onMove: (item, to) => place(item, to) } : undefined}
        onShop={() => setShopping(true)}
        {...room}
      />
      {!decorating && (
        <button type="button" className="room-frame__decorate squish" onClick={() => setDecorating(true)}>
          Decorate
        </button>
      )}
      {decorating && (
        <Decorate
          living={living}
          spots={spots}
          picked={picked}
          onPick={setPicked}
          onPlace={place}
          onPaper={paper}
          onHang={hang}
          onGiveBack={giveItBack}
          onShop={() => setShopping(true)}
          onDone={() => {
            setDecorating(false)
            setPicked(null)
          }}
        />
      )}
      {shopping && (
        <Shop
          living={living}
          coins={jar?.coins ?? 0}
          spots={spots}
          busy={busy}
          onBuy={(item) => void buyIt(item)}
          onPutOut={(item) => {
            if (paperByKey(item)) paper(item, null)
            else place(item, { out: true })
            showOff(item)
          }}
          onClose={() => setShopping(false)}
        />
      )}
    </div>
  )
}
