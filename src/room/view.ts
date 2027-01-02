// The room is 400 wide, and the wall meets the floor at y = FLOOR. Taller and
// wider screens see more wall and floor around the same furniture.

const WIDTH = 400
export const FLOOR = 428
/** What has to be on screen: from just above the window to under the names in front. */
export const TOP = 102
const BOTTOM = 618

export interface View {
  x: number
  y: number
  w: number
  h: number
}

/** The part of the room that fits this screen, with the front row clear of the bottom bar. */
export function viewFor(width: number, height: number, bar: number): View {
  const scale = Math.min(width / WIDTH, (height - bar) / (BOTTOM - TOP))
  const w = width / scale
  const h = height / scale
  // A tall screen has room to spare: some of it goes to the floor in front.
  const spare = h - bar / scale - (BOTTOM - TOP)
  const bottom = BOTTOM + bar / scale + Math.min(spare * 0.3, 40)
  return { x: (WIDTH - w) / 2, y: bottom - h, w, h }
}

/** Where the bottom of something that hangs from the ceiling is: lower where there's more wall to spare. */
export function hangAt(view: View, h: number): number {
  const space = TOP + 58 - view.y
  return Math.round(view.y + Math.max(h + 10, Math.min(space * 0.65, 150)))
}
