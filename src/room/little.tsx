// Little things from the shop.
import { INK, mix } from './colour'
import { Box, Dot, Line, Oval, Shadow, Shape } from './shapes'
import type { ArtProps } from './types'

function Leaf({ x, y, turn, size }: { x: number; y: number; turn: number; size: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`}>
      <Shape d="M0 0C-22-6-24-34 0-46C24-34 22-6 0 0z" fill="#4f8a57" />
      <Line d="M0-2v-38" ink="#7fb583" />
    </g>
  )
}

const Pot = ({ colour }: { colour: string }) => (
  <>
    <Shape d="M-22-38h44l-6 34a5 5 0 0 1-5 4h-22a5 5 0 0 1-5-4z" fill={colour} />
    <Box x={-25} y={-43} w={50} h={10} r={5} fill={mix(colour, -0.15)} />
  </>
)

export function Plant({ colour }: ArtProps) {
  return (
    <>
      <Shadow w={56} />
      <Line d="M0-34c-4-22-18-34-24-46M0-34c0-26 2-40 4-58M0-34c6-20 18-26 26-38" ink="#3f6b4b" w={3} />
      <Leaf x={-20} y={-66} turn={-42} size={0.95} />
      <Leaf x={4} y={-78} turn={4} size={1.05} />
      <Leaf x={22} y={-62} turn={46} size={0.95} />
      <Leaf x={-9} y={-46} turn={-70} size={0.7} />
      <Leaf x={11} y={-46} turn={72} size={0.7} />
      <Pot colour={colour} />
    </>
  )
}

export function Cactus({ colour, accent }: ArtProps) {
  return (
    <>
      <Shadow w={40} />
      <Line d="M-20-50v-14M-20-50h12M20-58v-12M20-58h-12" ink="#5c9a5f" w={10} />
      <Box x={-11} y={-88} w={22} h={56} r={11} fill="#5c9a5f" />
      <Line d="M-4-78v34M4-78v34" ink="#8cc08a" w={1.5} />
      <Dot x={4} y={-89} r={5} fill={accent} />
      <Dot x={-4} y={-88} r={5} fill={mix(accent, 0.25)} />
      <g transform="scale(.8)">
        <Pot colour={colour} />
      </g>
    </>
  )
}

export function Vase({ colour, accent }: ArtProps) {
  return (
    <>
      <Shadow w={34} />
      <Line d="M-2-40c-4-20-12-26-14-38M0-40c0-20 0-30 1-48M2-40c4-16 10-24 15-32" ink="#4f8a57" w={3} />
      {[[-17, -80], [1, -92], [18, -75]].map(([x, y]) => (
        <g key={x}>
          {[0, 72, 144, 216, 288].map((a) => (
            <circle key={a} cy="-7" r="5.5" fill={accent} transform={`translate(${x} ${y}) rotate(${a})`} />
          ))}
          <Dot x={x} y={y} r={4} fill="#f2c86b" />
        </g>
      ))}
      <Shape d="M-9-48h18c-2 10 9 14 9 29 0 12-6 19-10 19h-16c-4 0-10-7-10-19 0-15 11-19 9-29z" fill={colour} />
      <Line d="M-13-26c8 5 18 5 26 0" ink={mix(colour, 0.4)} w={3} />
      <Box x={-11} y={-51} w={22} h={6} r={3} fill={mix(colour, -0.15)} />
    </>
  )
}

export function Candles({ colour }: ArtProps) {
  return (
    <>
      <Shadow w={54} />
      <Oval x={0} y={-4} rx={27} ry={5} fill="#8a5a2b" />
      {[[-16, 30], [0, 44], [15, 22]].map(([x, h], i) => (
        <g key={x}>
          <Box x={x - 6} y={-h - 5} w={12} h={h} r={3} fill={mix(colour, i * 0.14)} />
          <Line d={`M${x} ${-h - 5}v-4`} ink={INK} w={1.5} />
          <g className="room-flame">
            <path d={`M${x} ${-h - 24}q8 9 0 15q-8-6 0-15`} fill="#f2a33b" />
            <path d={`M${x} ${-h - 17}q3 4 0 7q-3-3 0-7`} fill="#fdf0c0" />
          </g>
        </g>
      ))}
    </>
  )
}

/** A pile of books with a cup of tea on top. */
export function Books({ colour, accent }: ArtProps) {
  return (
    <>
      <Shadow w={56} />
      <Box x={-27} y={-12} w={54} h={12} r={3} fill={colour} />
      <Box x={-20} y={-9} w={46} h={6} r={1} fill="#fdf6e6" />
      <Box x={-22} y={-23} w={46} h={11} r={3} fill={accent} />
      <Box x={-22} y={-20} w={40} h={5} r={1} fill="#fdf6e6" />
      <Box x={-25} y={-33} w={48} h={10} r={3} fill={mix(colour, 0.3)} />
      <Box x={-8} y={-47} w={18} h={14} r={4} fill="#ffffff" />
      <Line d="M10-44c6 0 6 7 0 7" ink="#ffffff" w={3} />
      <Line d="M-3-52c-3-5 3-7 0-12M4-52c-3-5 3-7 0-12" ink="#b9c4bb" />
    </>
  )
}

const FLAGS = [-84, -56, -28, 0, 28, 56, 84]
const sag = (x: number) => -32 + 22 * (1 - (x / 98) ** 2)

export function Bunting({ colour, accent }: ArtProps) {
  const flags = [colour, '#fdf6e6', accent]
  return (
    <>
      <Line d="M-98-32Q0 12 98-32" ink="#56645b" />
      {FLAGS.map((x, i) => (
        <Shape key={x} d={`M${x - 11} ${sag(x - 11)}L${x + 11} ${sag(x + 11)}L${x} ${sag(x) + 24}z`} fill={flags[i % 3]} />
      ))}
    </>
  )
}

export function FairyLights({ colour, accent }: ArtProps) {
  const bulbs = [colour, accent, '#f7cf63']
  return (
    <>
      <Line d="M-98-32Q0 12 98-32" ink="#56645b" />
      {[-88, -66, -44, -22, 0, 22, 44, 66, 88].map((x, i) => (
        <g key={x} className="room-twinkle" style={{ animationDelay: `${-i * 0.4}s` }}>
          <circle cx={x} cy={sag(x) + 4} r="9" fill={bulbs[i % 3]} opacity=".28" />
          <Dot x={x} y={sag(x) + 4} r={4.5} fill={bulbs[i % 3]} />
        </g>
      ))}
    </>
  )
}

export function Teddy({ colour, accent }: ArtProps) {
  const light = mix(colour, 0.35)
  return (
    <>
      <Shadow w={48} />
      <Dot x={-13} y={-55} r={7} fill={colour} />
      <Dot x={13} y={-55} r={7} fill={colour} />
      <Dot x={-13} y={-55} r={3.5} fill={light} />
      <Dot x={13} y={-55} r={3.5} fill={light} />
      <Oval x={-19} y={-22} rx={6} ry={10} fill={colour} />
      <Oval x={19} y={-22} rx={6} ry={10} fill={colour} />
      <Oval x={0} y={-17} rx={18} ry={17} fill={colour} />
      <Oval x={0} y={-15} rx={10} ry={11} fill={light} />
      <Dot x={0} y={-43} r={17} fill={colour} />
      <Oval x={0} y={-38} rx={8} ry={6} fill={light} />
      <Oval x={0} y={-41} rx={3} ry={2} fill={INK} />
      <Dot x={-7} y={-46} r={2} fill={INK} />
      <Dot x={7} y={-46} r={2} fill={INK} />
      <Oval x={-13} y={-5} rx={9} ry={6} fill={mix(colour, -0.1)} />
      <Oval x={13} y={-5} rx={9} ry={6} fill={mix(colour, -0.1)} />
      <Shape d="M0-28l-10-5v10zM0-28l10-5v10z" fill={accent} />
      <Dot x={0} y={-28} r={2.5} fill={mix(accent, -0.2)} />
    </>
  )
}

/** Shows the real time. */
export function Clock({ colour, accent, scene }: ArtProps) {
  const minutes = scene.now.getMinutes()
  const hours = (scene.now.getHours() % 12) + minutes / 60
  return (
    <>
      <Dot x={0} y={-27} r={27} fill={colour} />
      <Dot x={0} y={-27} r={22} fill="#fdf6e6" />
      {[0, 90, 180, 270].map((a) => (
        <g key={a} transform={`rotate(${a} 0 -27)`}>
          <Line d="M0-46v3" ink={colour} w={2.5} />
        </g>
      ))}
      <g transform={`rotate(${hours * 30} 0 -27)`}>
        <Line d="M0-27v-10" ink={INK} w={3.5} />
      </g>
      <g transform={`rotate(${minutes * 6} 0 -27)`}>
        <Line d="M0-27v-16" ink={INK} w={2.5} />
      </g>
      <Dot x={0} y={-27} r={2.5} fill={accent} />
    </>
  )
}

export function Mirror({ colour }: ArtProps) {
  return (
    <>
      <Oval x={0} y={-42} rx={31} ry={42} fill={colour} />
      <Oval x={0} y={-42} rx={25} ry={36} fill="#d5e8ee" />
      <Line d="M-12-42l18-22M-6-26l20-25" ink="#ffffff" w={4} />
      <Dot x={0} y={-85} r={5} fill={mix(colour, -0.15)} />
    </>
  )
}

/** A wall shelf with a trailing plant, a jar and a little house. */
export function WallShelf({ colour, accent }: ArtProps) {
  return (
    <>
      <Line d="M-34-8v8M34-8v8" ink={mix(colour, -0.25)} w={4} />
      <Box x={-46} y={-14} w={92} h={8} r={3} fill={colour} />
      <Shape d="M-36-32h20l-3 18h-14z" fill={accent} />
      <Line d="M-26-32c-2-8-8-10-10-14M-26-32c2-8 6-12 8-16M-34-30c-6 8-2 16-8 30M-18-30c6 8 2 18 7 34" ink="#4f8a57" w={3} />
      {[[-37, -47], [-17, -49], [-40, -12], [-42, 0], [-13, -8], [-11, 5]].map(([x, y]) => (
        <Oval key={`${x} ${y}`} x={x} y={y} rx={4.5} ry={3.5} fill="#7fb583" />
      ))}
      <Box x={-4} y={-30} w={14} h={16} r={4} fill="#d5e8ee" />
      <Box x={-5} y={-34} w={16} h={5} r={2} fill="#e0a52c" />
      <Box x={20} y={-32} w={20} h={18} r={2} fill="#fdf6e6" />
      <Shape d="M17-31l13-12 13 12z" fill="#c0563f" />
      <Box x={27} y={-23} w={6} h={9} r={1} fill="#8a5a2b" />
    </>
  )
}

/** December and January only. */
export function WinterTree({ colour }: ArtProps) {
  return (
    <>
      <Shadow w={84} />
      <Box x={-15} y={-24} w={30} h={24} r={4} fill="#c0563f" />
      <Box x={-5} y={-34} w={10} h={14} fill="#8a5a2b" />
      <Shape d="M0-172l34 54h-14l24 42h-16l22 44h-100l22-44h-16l24-42h-14z" fill={colour} />
      <Line d="M-22-112q22 12 42-4M-32-70q34 16 62-4" ink="#f7cf63" w={2.5} />
      {[[-12, -128], [10, -104], [-22, -86], [20, -62], [-10, -54], [-32, -44], [34, -42]].map(([x, y], i) => (
        <g key={x} className="room-twinkle" style={{ animationDelay: `${-i * 0.5}s` }}>
          <Dot x={x} y={y} r={4.5} fill={['#d9533f', '#f7cf63', '#6a8fb3'][i % 3]} />
        </g>
      ))}
      <Shape d="M0-184l4 9 10 1-8 6 3 10-9-5-9 5 3-10-8-6 10-1z" fill="#f2c86b" />
    </>
  )
}

/** October and November only. Somebody carved it very kindly. */
export function Pumpkin({ colour }: ArtProps) {
  return (
    <>
      <Shadow w={64} />
      <Line d="M0-42c0-6 3-9 7-10" ink="#4f7a45" w={6} />
      <Oval x={-18} y={-21} rx={14} ry={20} fill={mix(colour, -0.12)} />
      <Oval x={18} y={-21} rx={14} ry={20} fill={mix(colour, -0.12)} />
      <Oval x={0} y={-22} rx={17} ry={22} fill={colour} />
      <g className="room-twinkle">
        <Dot x={-9} y={-27} r={4} fill="#ffe7a3" />
        <Dot x={9} y={-27} r={4} fill="#ffe7a3" />
        <Shape d="M-13-17h26c-2 8-7 11-13 11s-11-3-13-11z" fill="#ffe7a3" />
      </g>
    </>
  )
}

export function StripedRug({ colour, accent }: ArtProps) {
  return (
    <>
      <Shape d="M-96-52H96L118 0h-236z" fill={colour} />
      <Shape d="M-64-52h22L-52 0h-27zM-11-52h22L14 0h-28zM42-52h22L79 0h-27z" fill={accent} />
      <Line d="M-120 1h-6M120 1h6M-100-50h-5M100-50h5M-110-25h-6M110-25h6" ink={mix(colour, -0.2)} w={3} />
    </>
  )
}

export function Sheepskin({ colour }: ArtProps) {
  return (
    <>
      <path
        d="M-74-28c-8-10 2-20 14-17 6-10 22-10 29-3 10-7 24-6 31 0 9-6 22-5 29 2 12-5 30-2 31 9 14-1 20 12 11 20 4 10-9 17-20 13-7 7-22 7-29 2-9 5-22 5-30 0-9 5-22 4-29-2-13 4-26 0-26-9-12-1-18-10-11-15z"
        fill={colour}
      />
      <Line d="M-46-30q8-7 14 0M-8-22q8-7 14 0M26-32q8-7 14 0M-26-12q7-6 12 0M30-14q7-6 12 0" ink={mix(colour, -0.1)} w={2.5} />
    </>
  )
}

export function HeartRug({ colour, accent }: ArtProps) {
  return (
    <>
      <Oval x={0} y={-27} rx={90} ry={27} fill={colour} />
      <Oval x={0} y={-28} rx={80} ry={22} fill={accent} />
      {[-48, 0, 48].map((x) => (
        <path
          key={x}
          d="M0 20C-30 2-22-18-9-18-4-18-1-14 0-10 1-14 4-18 9-18 22-18 30 2 0 20Z"
          transform={`translate(${x} -28) scale(${x ? '.7 .42' : '1 .66'})`}
          fill={colour}
        />
      ))}
    </>
  )
}

