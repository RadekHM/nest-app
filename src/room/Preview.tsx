import { thingByKey } from './catalog'
import { Ground, WallPaper } from './PaperArt'
import { paperByKey } from './papers'
import type { Scene } from './types'

const DAY: Scene = { now: new Date(2027, 5, 1, 10, 10), sky: 'day', winter: false, birds: ['robin', 'owl'] }

/** A small picture of a thing, wallpaper or floor, for the shop and the decorate panel. */
export function Preview({ item, colours = [], picture }: { item: string; colours?: string[]; picture?: string }) {
  const paper = paperByKey(item)
  if (paper) {
    const Paper = paper.shelf === 'walls' ? WallPaper : Ground
    return (
      <svg className="preview preview--paper" viewBox="0 0 160 110" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <Paper paper={item} colour={colours[0] ?? paper.colours[0]} area={{ x: 0, y: 0, w: 160, h: 110 }} />
      </svg>
    )
  }
  const thing = thingByKey(item)
  if (!thing) return null
  const { Art, w, h } = thing
  const [main, accents = ['#ffffff']] = thing.colours
  return (
    <svg className="preview" viewBox={`${-w / 2 - 6} ${-h - 6} ${w + 12} ${h + 14}`} aria-hidden="true">
      <Art colour={colours[0] ?? main[0]} accent={colours[1] ?? accents[0]} count={3} scene={DAY} cord={20} picture={picture} />
    </svg>
  )
}
