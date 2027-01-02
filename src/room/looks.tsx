// Other looks for the shortcuts: same job, different furniture.
import { INK, mix } from './colour'
import { Portrait } from './pieces'
import { Box, Dot, Line, Oval, Shadow, Shape } from './shapes'
import type { ArtProps } from './types'

/** To-dos: three lines on the board, ticked off as the day goes. */
export function Chalkboard({ colour, accent, count }: ArtProps) {
  return (
    <>
      <Box x={-62} y={-88} w={124} h={88} r={7} fill={colour} />
      <Box x={-55} y={-81} w={110} h={74} r={3} fill={accent} />
      <text x="0" y="-62" textAnchor="middle" fontSize="13" fontWeight="900" fill="#f0e3c4">
        Today
      </text>
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <Line d={`M-44 ${-48 + i * 15}h10v9h-10zM-26 ${-43 + i * 15}h${52 - i * 12}`} ink="#e8efe6" />
          {i >= count && <Line d={`M-43 ${-44 + i * 15}l4 4 8-9`} ink="#f2c86b" w={2.5} />}
        </g>
      ))}
      <Box x={-30} y={-5} w={60} h={6} r={3} fill={mix(colour, -0.2)} />
      <Box x={-12} y={-8} w={12} h={4} r={2} fill="#ffffff" />
    </>
  )
}

/** Groceries, on wheels. */
export function Trolley({ colour, count }: ArtProps) {
  return (
    <>
      <Shadow w={84} />
      {count > 1 && (
        <>
          <Box x={-20} y={-72} w={16} h={34} r={3} fill="#ffffff" />
          <Box x={-20} y={-62} w={16} h={9} fill="#6a8fb3" />
        </>
      )}
      {count > 0 && (
        <g transform="rotate(12 12 -60)">
          <Box x={6} y={-86} w={14} h={48} r={7} fill="#e0a860" />
        </g>
      )}
      <Line d="M-46-74h12l10 52h50l9-38h-66" ink="#7c8a82" w={5} />
      <path d="M-31-58h64l-8 34h-49z" fill={colour} opacity=".88" />
      <Line d="M-16-57l5 32M2-57v32M18-57l-4 32" ink={mix(colour, 0.4)} w={2.5} />
      {[-16, 18].map((x) => (
        <g key={x}>
          <Dot x={x} y={-7} r={7} fill={INK} />
          <Dot x={x} y={-7} r={2.5} fill="#c9d6cc" />
        </g>
      ))}
    </>
  )
}

/** Games, with knobs and an aerial. */
export function RetroTv({ colour, count }: ArtProps) {
  const dark = mix(colour, -0.3)
  return (
    <>
      <Shadow w={112} />
      <Line d="M-36-14l-8 14M36-14l8 14" ink={dark} w={6} />
      <Line d="M-4-108l-18-22M4-108l18-22" ink="#7c8a82" w={3} />
      <Dot x={-22} y={-131} r={3} fill="#e0a52c" />
      <Dot x={22} y={-131} r={3} fill="#e0a52c" />
      <Box x={-56} y={-108} w={112} h={94} r={18} fill={colour} />
      <Box x={-50} y={-102} w={76} h={82} r={16} fill={dark} />
      <Box x={-45} y={-96} w={66} h={70} r={14} fill="#bfe0ea" />
      <Line d="M-36-46c8-26 18-26 22-6s12 10 14-8" ink="#c0563f" w={4} />
      <Dot x={-22} y={-78} r={6} fill="#f2c86b" />
      {count > 0 && (
        <g className="room-twinkle">
          <Dot x={6} y={-78} r={10} fill="#3f6b4b" />
          <text x="6" y="-72.500" textAnchor="middle" fontSize="15" fontWeight="900" fill="#ffffff">
            ?
          </text>
        </g>
      )}
      <Dot x={40} y={-84} r={8} fill="#f0e3c4" />
      <Line d="M40-84l4-4" ink={dark} w={2.5} />
      <Dot x={40} y={-62} r={6} fill="#f0e3c4" />
      <Line d="M33-44h14M33-37h14M33-30h14" ink={dark} w={2.5} />
    </>
  )
}

const SPINES = ['#c0563f', '#3f6b4b', '#e8b04a', '#6a8fb3', '#8c6bb0', '#d98a6a']

/** Recipes: a kitchen dresser with plates, cups and the cookbooks. */
export function Dresser({ colour, accent, count }: ArtProps) {
  const dark = mix(colour, -0.2)
  const back = mix(colour, -0.35)
  return (
    <>
      <Shadow w={104} />
      <Box x={-48} y={-176} w={96} h={102} r={6} fill={colour} />
      <Box x={-52} y={-182} w={104} h={9} r={4} fill={dark} />
      <Box x={-41} y={-167} w={82} h={36} r={2} fill={back} />
      <Box x={-41} y={-125} w={82} h={42} r={2} fill={back} />
      {[-27, 0, 27].map((x) => (
        <g key={x}>
          <Dot x={x} y={-146} r={12.5} fill="#fdf6e6" />
          <Dot x={x} y={-146} r={7.5} fill={accent} />
          <Dot x={x} y={-146} r={5.5} fill="#fdf6e6" />
        </g>
      ))}
      {Array.from({ length: Math.min(count, 8) }, (_, i) => (
        <Box key={i} x={-38 + i * 9} y={-112 - ((i * 5) % 7)} w={8} h={29 + ((i * 5) % 7)} r={2} fill={SPINES[i % SPINES.length]} />
      ))}
      <Box x={-54} y={-80} w={108} h={9} r={4} fill={dark} />
      <Box x={-50} y={-72} w={100} h={68} r={5} fill={colour} />
      {[-46, 2].map((x) => (
        <g key={x}>
          <Box x={x} y={-67} w={44} h={16} r={3} fill={mix(colour, 0.2)} />
          <Dot x={x + 22} y={-59} r={2.5} fill={dark} />
          <Box x={x} y={-47} w={44} h={38} r={3} fill={mix(colour, 0.2)} />
          <Dot x={x === -46 ? -7 : 7} y={-28} r={2.5} fill={dark} />
        </g>
      ))}
      <Oval x={28} y={-84} rx={11} ry={4} fill={accent} />
      <Shape d="M17-96h22v9a8 5 0 0 1-22 0z" fill={accent} />
      <Line d="M39-94c7 0 7 8 0 8" ink={accent} w={3} />
    </>
  )
}

/** Wishes: everything we dream of, in one chest. */
export function TreasureChest({ colour, accent }: ArtProps) {
  const dark = mix(colour, -0.28)
  return (
    <>
      <Shadow w={96} />
      <Shape d="M-44-44v-8c0-14 10-22 24-22h40c14 0 24 8 24 22v8z" fill={colour} />
      <Oval x={0} y={-42} rx={38} ry={9} fill={accent} />
      {[[-26, -46], [-10, -50], [8, -49], [24, -46]].map(([x, y]) => (
        <g key={x}>
          <Dot x={x} y={y} r={6} fill="#e0a52c" />
          <Dot x={x} y={y} r={4} fill="#f7cf63" />
        </g>
      ))}
      <path d="M0 7C-9 1-6-5-2.500-4.500-.8-4.300 0-3 0-2c0-1 .8-2.300 2.500-2.500C6-5 9 1 0 7Z" transform="translate(-1 -52) scale(1.500)" fill="#d9533f" />
      <Box x={-46} y={-40} w={92} h={40} r={5} fill={colour} />
      <Box x={-46} y={-40} w={92} h={7} r={3} fill={dark} />
      <Line d="M-28-36v34M28-36v34" ink="#e0a52c" w={6} />
      <Box x={-9} y={-38} w={18} h={18} r={4} fill="#e0a52c" />
      <Dot x={0} y={-30} r={3} fill={INK} />
      <Line d="M0-29v5" ink={INK} w={2.5} />
    </>
  )
}

/** Us, in a heart. */
export function HeartFrame({ colour, scene }: ArtProps) {
  return (
    <>
      <path d="M0 0C-46-26-38-64-16-64-7-64-2-58 0-52 2-58 7-64 16-64 38-64 46-26 0 0Z" fill={colour} />
      <path d="M0-8C-36-30-31-57-16-57-8-57-3-51 0-43 3-51 8-57 16-57 31-57 36-30 0-8Z" fill="#fdf6e6" />
      <g transform="translate(-1 -3)">
        <Portrait {...scene} />
      </g>
    </>
  )
}
