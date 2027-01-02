// The furniture that's ours from the start. Each piece is a small drawing that
// takes its colours (and, for a shortcut, how much is waiting). (0, 0) is the
// middle of its bottom edge.
import { BirdArt } from '../components/birds'
import { mix } from './colour'
import { Box, Dot, Line, Oval, Shadow, Shape } from './shapes'
import { isDark } from './sky'
import type { ArtProps, Scene } from './types'

const SPINES = ['#c0563f', '#e8b04a', '#3f6b4b', '#6a8fb3', '#8c6bb0', '#d98a6a', '#f0e3c4']
const SHELVES = [-118, -76, -34]
const BOOKS_PER_SHELF = 6

/** One book for each recipe, up to a full bookcase. */
export function Bookcase({ colour, count }: ArtProps) {
  const dark = mix(colour, -0.28)
  const back = mix(colour, -0.5)
  const books = SHELVES.flatMap((y, row) => {
    let x = -35
    return Array.from({ length: BOOKS_PER_SHELF }, (_, i) => {
      const w = 7 + ((i * 5 + row * 3) % 4)
      const h = 24 + ((i * 7 + row * 5) % 10)
      const book = { x, y: y - h, w, h, fill: SPINES[(i * 3 + row * 2) % SPINES.length] }
      x += w + 1
      return book
    })
  })
  return (
    <>
      <Shadow w={92} />
      <Box x={-43} y={-164} w={86} h={160} r={7} fill={dark} />
      <Box x={-37} y={-158} w={74} h={40} r={3} fill={back} />
      <Box x={-37} y={-112} w={74} h={36} r={3} fill={back} />
      <Box x={-37} y={-70} w={74} h={36} r={3} fill={back} />
      {books.slice(0, count).map((b) => (
        <g key={`${b.x} ${b.y}`}>
          <Box x={b.x} y={b.y} w={b.w} h={b.h} r={2} fill={b.fill} />
          <Box x={b.x + 1.5} y={b.y + 5} w={b.w - 3} h={2} r={1} fill="#ffffff88" />
        </g>
      ))}
      {/* A spice jar, a bowl of apples and a little plant at the end of each shelf. */}
      <Box x={22} y={-133} w={11} h={15} r={3} fill="#e9a58c" />
      <Box x={21} y={-136} w={13} h={5} r={2} fill="#f0e3c4" />
      <Dot x={24} y={-88} r={4} fill="#d9533f" />
      <Dot x={30} y={-88} r={4} fill="#8fb04a" />
      <Shape d="M18-86h18a9 9 0 0 1-18 0z" fill="#f0e3c4" />
      <Line d="M28-43c-5-3-6-8-5-12M28-43c4-4 5-8 4-13M28-43v-15" ink="#7fb583" w={3} />
      <Shape d="M22-44h12l-2 10h-8z" fill="#e38a62" />
      <Box x={-37} y={-118} w={74} h={6} r={1} fill={colour} />
      <Box x={-37} y={-76} w={74} h={6} r={1} fill={colour} />
      <Box x={-37} y={-34} w={74} h={28} r={3} fill={colour} />
      <Line d="M0-32v24" ink={dark} />
      <Dot x={-5} y={-20} r={2} fill={dark} />
      <Dot x={5} y={-20} r={2} fill={dark} />
      <Box x={-46} y={-169} w={92} h={9} r={4} fill={colour} />
      {/* On top: a pot and a chef's hat. */}
      <Box x={8} y={-186} w={28} h={17} r={4} fill="#c0563f" />
      <Box x={5} y={-189} w={34} h={5} r={2.5} fill="#9f4330" />
      <Dot x={22} y={-191} r={2.5} fill="#9f4330" />
      <Box x={-29} y={-182} w={22} h={13} r={2} fill="#ffffff" />
      <Shape d="M-32-180a9 9 0 0 1 4-15 11 11 0 0 1 20 0 9 9 0 0 1 4 15z" fill="#ffffff" />
      <Line d="M-29-178h22" ink="#dfe5dc" />
    </>
  )
}

/** A question mark on the screen means it's your turn in one of the games. */
export function Tv({ colour, count }: ArtProps) {
  const dark = mix(colour, -0.25)
  const drawer = mix(colour, 0.18)
  return (
    <>
      <Shadow w={118} />
      <Line d="M-46-8v8M46-8v8" ink={dark} w={6} />
      <Box x={-58} y={-40} w={116} h={33} r={7} fill={colour} />
      <Box x={-52} y={-35} w={50} h={23} r={4} fill={drawer} />
      <Box x={2} y={-35} w={50} h={23} r={4} fill={drawer} />
      <Dot x={-27} y={-23.5} r={2.5} fill={dark} />
      <Dot x={27} y={-23.5} r={2.5} fill={dark} />
      <Box x={-14} y={-48} w={28} h={8} r={3} fill="#39443d" />
      <Box x={-52} y={-116} w={104} h={68} r={8} fill="#2a332e" />
      <Box x={-47} y={-111} w={94} h={58} r={5} fill="#bfe0ea" />
      <Line d="M-34-70c10-22 22-22 26-4s14 10 14-6" ink="#c0563f" w={4} />
      <Dot x={-18} y={-94} r={6} fill="#f2c86b" />
      {count > 0 && (
        <g className="room-twinkle">
          <Dot x={28} y={-94} r={10} fill="#3f6b4b" />
          <text x="28" y="-88.5" textAnchor="middle" fontSize="15" fontWeight="900" fill="#ffffff">
            ?
          </text>
        </g>
      )}
      <Box x={20} y={-52} w={20} h={10} r={5} fill="#8c6bb0" />
      <Dot x={25} y={-47} r={1.5} fill="#ffffff" />
      <Dot x={35} y={-47} r={1.5} fill="#ffffff" />
    </>
  )
}

const NOTES = [
  { x: -44, y: -70, turn: -5, fill: '#f6e8bd', pin: '#c0563f' },
  { x: -14, y: -74, turn: 4, fill: '#f8dccb', pin: '#3f6b4b' },
  { x: 18, y: -68, turn: -3, fill: '#cfe5d2', pin: '#6a8fb3' },
  { x: -34, y: -38, turn: 5, fill: '#d6e6f2', pin: '#c0563f' },
  { x: 2, y: -38, turn: -4, fill: '#f6e8bd', pin: '#3f6b4b' },
]

/** One note for each job today, as far as they fit. */
export function Pinboard({ colour, count }: ArtProps) {
  return (
    <>
      <Box x={-62} y={-88} w={124} h={88} r={7} fill={colour} />
      <Box x={-55} y={-81} w={110} h={74} r={3} fill="#dcb57f" />
      {[[-48, -20], [30, -74], [40, -22], [-5, -44], [20, -14]].map(([x, y]) => (
        <Dot key={x} x={x} y={y} r={1.5} fill="#b98f57" />
      ))}
      {NOTES.slice(0, count).map((n) => (
        <g key={n.x} transform={`rotate(${n.turn} ${n.x + 13} ${n.y + 13})`}>
          <Box x={n.x} y={n.y} w={27} h={27} r={2} fill={n.fill} />
          <Line d={`M${n.x + 6} ${n.y + 12}h15M${n.x + 6} ${n.y + 18}h10`} ink="#56645b" />
          <Dot x={n.x + 13.5} y={n.y + 3} r={3} fill={n.pin} />
        </g>
      ))}
    </>
  )
}

/** Fills up with bread, milk and carrots as the list grows. */
export function Basket({ colour, count }: ArtProps) {
  const dark = mix(colour, -0.25)
  return (
    <>
      <Shadow w={80} />
      <Line d="M-32-42c0-52 64-52 64 0" ink={dark} w={6} />
      {count > 0 && (
        <g transform="rotate(14 20 -50)">
          <Box x={12} y={-92} w={15} h={52} r={7} fill="#e0a860" />
          <Line d="M15-82l8 4M15-72l8 4M15-62l8 4" ink="#b97c38" />
        </g>
      )}
      {count > 1 && (
        <>
          <Box x={-26} y={-76} w={20} h={36} r={3} fill="#ffffff" />
          <Shape d="M-26-76l10-9 10 9z" fill="#dfe8ee" />
          <Box x={-26} y={-62} w={20} h={10} fill="#6a8fb3" />
        </>
      )}
      {count > 2 && (
        <>
          <Line d="M0-44c0-20-2-32-8-40M0-44c2-20 4-30 10-36" ink="#5c9a5f" w={6} />
          <Dot x={4} y={-48} r={10} fill="#d9533f" />
        </>
      )}
      <Shape d="M-38-44h76l-7 38a7 7 0 0 1-7 6h-48a7 7 0 0 1-7-6z" fill={colour} />
      <Line d="M-34-32h68M-32-20h64M-30-9h60" ink={dark} w={2.5} />
      <Line d="M-22-43l5 41M-7-43l2 42M8-43l-1 42M23-43l-5 41" ink={mix(colour, 0.2)} w={2.5} />
      <Box x={-41} y={-48} w={82} h={9} r={4.5} fill={dark} />
    </>
  )
}

export function Gifts({ colour, accent }: ArtProps) {
  return (
    <>
      <Shadow w={92} />
      <Box x={-42} y={-40} w={50} h={40} r={5} fill={colour} />
      <Box x={-46} y={-47} w={58} h={12} r={4} fill={mix(colour, -0.2)} />
      <Box x={-22} y={-47} w={10} h={47} fill="#f6e8bd" />
      <Line d="M-17-47c-16-16-22 0 0 0c16-16 22 0 0 0" ink="#f6e8bd" w={5} />
      <Box x={10} y={-28} w={34} h={28} r={4} fill={accent} />
      <Box x={7} y={-33} w={40} h={9} r={3} fill={mix(accent, -0.15)} />
      <Box x={23} y={-33} w={7} h={33} fill="#ffffff" />
      <Line d="M26.500-33c-11-11-15 0 0 0c11-11 15 0 0 0" ink="#ffffff" w={4} />
    </>
  )
}

export function PiggyBank({ colour }: ArtProps) {
  const dark = mix(colour, -0.18)
  return (
    <>
      <Shadow w={62} />
      <Line d="M-14-8v6M14-8v6" ink={dark} w={8} />
      <Line d="M-27-24c-6 0-7-6-3-8" ink={dark} w={3} />
      <Oval x={0} y={-24} rx={28} ry={20} fill={colour} />
      <Shape d="M6-42l3-10 9 8z" fill={dark} />
      <Box x={-9} y={-42} w={14} h={3} r={1.5} fill={mix(colour, -0.45)} />
      <Dot x={15} y={-29} r={2.5} fill="#23302a" />
      <Oval x={25} y={-22} rx={7} ry={8} fill={dark} />
      <Dot x={23} y={-22} r={1.5} fill="#23302a" />
      <Dot x={28} y={-22} r={1.5} fill="#23302a" />
    </>
  )
}

/** The two of us, as the birds we picked. */
export function Portrait({ birds }: Scene) {
  const spots = birds.length === 1 ? ['translate(-15 -48) scale(.47)'] : ['translate(-19 -48) scale(.37)', 'translate(-4 -41) scale(.37)']
  return birds.slice(0, 2).map((bird, i) => (
    <g key={spots[i]} transform={spots[i]}>
      <BirdArt bird={bird} />
    </g>
  ))
}

export function PhotoFrame({ colour, scene }: ArtProps) {
  return (
    <>
      <Box x={-25} y={-62} w={50} h={62} r={5} fill={colour} />
      <Box x={-19} y={-56} w={38} h={50} r={2} fill="#fdf6e6" />
      <Portrait {...scene} />
      <Heart x={0} y={-52} />
    </>
  )
}

export const Heart = ({ x, y, size = 1 }: { x: number; y: number; size?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${size})`}>
    <path d="M0 7C-9 1-6-5-2.500-4.500-.8-4.300 0-3 0-2c0-1 .8-2.300 2.500-2.500C6-5 9 1 0 7Z" fill="#d9533f" />
  </g>
)

export function Sofa({ colour, accent }: ArtProps) {
  const seat = mix(colour, 0.14)
  return (
    <>
      <Shadow w={160} />
      <Line d="M-62-10v9M62-10v9" ink="#8a5a2b" w={7} />
      <Box x={-68} y={-84} w={136} h={66} r={20} fill={mix(colour, -0.18)} />
      <Line d="M0-78v34" ink={mix(colour, -0.3)} />
      <Box x={-58} y={-46} w={58} h={28} r={10} fill={seat} />
      <Box x={0} y={-46} w={58} h={28} r={10} fill={seat} />
      <Box x={-64} y={-24} w={128} h={16} r={6} fill={colour} />
      <Box x={-80} y={-58} w={26} h={50} r={13} fill={colour} />
      <Box x={54} y={-58} w={26} h={50} r={13} fill={colour} />
      <g transform="rotate(-12 -42 -52)">
        <Box x={-56} y={-68} w={28} h={28} r={8} fill={accent} />
        <Line d="M-50-54h16" ink={mix(accent, -0.3)} w={2.5} />
      </g>
    </>
  )
}

/** Hangs from the ceiling: (0, 0) is the middle of the shade's bottom edge. */
export function CeilingLamp({ colour, scene, cord = 20 }: ArtProps) {
  return (
    <>
      <Line d={`M0-38v${-cord}`} ink="#56645b" w={2.5} />
      <Dot x={0} y={1} r={8} fill={isDark(scene.sky) ? '#ffe7a3' : '#fdf6e6'} />
      <Shape d="M-9-40h18c2 14 14 22 25 34 3 4 1 7-4 7h-60c-5 0-7-3-4-7 11-12 23-20 25-34z" fill={colour} />
      <Line d="M-30-2h60" ink={mix(colour, -0.15)} w={3} />
    </>
  )
}

export function Rug({ colour, accent: ring }: ArtProps) {
  return (
    <>
      <Oval x={0} y={-26} rx={124} ry={26} fill={mix(colour, -0.16)} />
      <Oval x={0} y={-28} rx={120} ry={24} fill={colour} />
      <Oval x={0} y={-28} rx={94} ry={18} fill={ring} />
      <Oval x={0} y={-28} rx={80} ry={15} fill={colour} />
      <Oval x={0} y={-28} rx={46} ry={8} fill={ring} />
    </>
  )
}
