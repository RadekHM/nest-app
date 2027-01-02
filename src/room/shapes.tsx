// The few shapes every drawing in the room is made of. Short names and
// props, because a piece of furniture uses dozens of them.

interface Box {
  x: number
  y: number
  w: number
  h: number
  r?: number
  fill: string
}
export const Box = ({ x, y, w, h, r = 0, fill }: Box) => <rect x={x} y={y} width={w} height={h} rx={r} fill={fill} />

export const Shape = ({ d, fill }: { d: string; fill: string }) => <path d={d} fill={fill} />

export const Line = ({ d, ink, w = 2 }: { d: string; ink: string; w?: number }) => (
  <path d={d} fill="none" stroke={ink} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
)

export const Dot = ({ x, y, r, fill }: { x: number; y: number; r: number; fill: string }) => (
  <circle cx={x} cy={y} r={r} fill={fill} />
)

export const Oval = ({ x, y, rx, ry, fill }: { x: number; y: number; rx: number; ry: number; fill: string }) => (
  <ellipse cx={x} cy={y} rx={rx} ry={ry} fill={fill} />
)

/** The soft shadow a piece throws on the floor. */
export const Shadow = ({ w }: { w: number }) => <ellipse rx={w / 2} ry="5" fill="#1d2a22" opacity=".16" />
