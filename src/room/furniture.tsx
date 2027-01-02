// The big things from the shop.
import { INK, mix } from './colour'
import { Box, Dot, Line, Oval, Shadow, Shape } from './shapes'
import { isDark } from './sky'
import type { ArtProps } from './types'

const WOOD = '#8a5a2b'

export function FloorLamp({ colour }: ArtProps) {
  return (
    <>
      <Shadow w={44} />
      <Box x={-3} y={-140} w={6} h={136} r={3} fill={WOOD} />
      <Oval x={0} y={-4} rx={20} ry={5} fill="#6e4524" />
      <Shape d="M-17-176h34l14 42h-62z" fill={colour} />
      <Line d="M-31-134h62" ink={mix(colour, -0.2)} w={4} />
    </>
  )
}

export function CoffeeTable({ colour, accent }: ArtProps) {
  return (
    <>
      <Shadow w={112} />
      <Line d="M-40-30l-7 29M40-30l7 29" ink={mix(colour, -0.25)} w={6} />
      <Box x={-56} y={-38} w={112} h={11} r={5.5} fill={colour} />
      <Box x={-10} y={-54} w={20} h={16} r={4} fill={accent} />
      <Line d="M10-50c7 0 7 8 0 8" ink={accent} w={3} />
      <Line d="M-4-60c-3-5 3-7 0-12M4-60c-3-5 3-7 0-12" ink="#b9c4bb" />
      <Box x={-44} y={-43} w={26} h={5} r={2} fill="#6a8fb3" />
      <Box x={-42} y={-48} w={24} h={5} r={2} fill="#d98a6a" />
    </>
  )
}

export function Armchair({ colour, accent }: ArtProps) {
  return (
    <>
      <Shadow w={92} />
      <Line d="M-28-8v8M28-8v8" ink={WOOD} w={6} />
      <Box x={-36} y={-96} w={72} h={82} r={26} fill={mix(colour, -0.18)} />
      <Dot x={-12} y={-76} r={2.5} fill={mix(colour, -0.35)} />
      <Dot x={12} y={-76} r={2.5} fill={mix(colour, -0.35)} />
      <Box x={-28} y={-42} w={56} h={26} r={10} fill={mix(colour, 0.14)} />
      <g transform="rotate(8 0 -52)">
        <Box x={-13} y={-64} w={26} h={24} r={7} fill={accent} />
      </g>
      <Box x={-32} y={-22} w={64} h={15} r={6} fill={colour} />
      <Box x={-46} y={-54} w={22} h={47} r={11} fill={colour} />
      <Box x={24} y={-54} w={22} h={47} r={11} fill={colour} />
    </>
  )
}

export function Pouf({ colour }: ArtProps) {
  const seam = mix(colour, -0.2)
  return (
    <>
      <Shadow w={62} />
      <Box x={-32} y={-38} w={64} h={38} r={18} fill={colour} />
      <Oval x={0} y={-34} rx={25} ry={7} fill={mix(colour, 0.18)} />
      <Line d="M-18-30c-6 9-6 18-3 28M18-30c6 9 6 18 3 28M0-27V-2" ink={seam} />
      <Dot x={0} y={-35} r={3} fill={seam} />
    </>
  )
}

export function VelvetSofa({ colour, accent }: ArtProps) {
  const dark = mix(colour, -0.2)
  return (
    <>
      <Shadow w={168} />
      <Line d="M-60-10l-5 10M60-10l5 10M-20-10v9M20-10v9" ink="#c9973b" w={5} />
      <path d="M-72-20v-46c0-14 10-22 24-22 8 0 12-8 26-8h44c14 0 18 8 26 8 14 0 24 8 24 22v46z" fill={dark} />
      {[-48, -24, 0, 24, 48].map((x, i) => (
        <g key={x}>
          <Dot x={x} y={i % 2 ? -76 : -68} r={2.5} fill={mix(colour, -0.4)} />
          <Line d={`M${x} ${i % 2 ? -72 : -64}V-46`} ink={mix(colour, -0.3)} w={1.5} />
        </g>
      ))}
      <Box x={-62} y={-46} w={124} h={26} r={12} fill={mix(colour, 0.16)} />
      <Box x={-66} y={-26} w={132} h={17} r={8} fill={colour} />
      <Dot x={-70} y={-52} r={14} fill={colour} />
      <Dot x={70} y={-52} r={14} fill={colour} />
      <Dot x={-70} y={-52} r={6} fill={dark} />
      <Dot x={70} y={-52} r={6} fill={dark} />
      <Box x={-82} y={-52} w={22} h={42} r={8} fill={colour} />
      <Box x={60} y={-52} w={22} h={42} r={8} fill={colour} />
      <Box x={28} y={-62} w={30} h={20} r={10} fill={accent} />
    </>
  )
}

/** The record turns. */
export function RecordPlayer({ colour, accent }: ArtProps) {
  return (
    <>
      <Shadow w={86} />
      <Line d="M-32-10l-4 10M32-10l4 10" ink={WOOD} w={5} />
      <Box x={-42} y={-50} w={84} h={42} r={6} fill={colour} />
      <Box x={-36} y={-44} w={34} h={30} r={3} fill={mix(colour, -0.3)} />
      {[-32, -26, -20, -14, -8].map((x, i) => (
        <Box key={x} x={x} y={-41} w={4} h={27} r={1} fill={[accent, '#6a8fb3', '#f6e8bd', '#8c6bb0', '#e8b04a'][i]} />
      ))}
      <Box x={3} y={-44} w={33} h={30} r={3} fill={mix(colour, 0.2)} />
      <Dot x={19} y={-29} r={2.5} fill={mix(colour, -0.3)} />
      <Box x={-36} y={-60} w={72} h={11} r={4} fill={accent} />
      <g transform="translate(-6 -62) scale(1 .32)">
        <Dot x={0} y={0} r={25} fill={INK} />
        <g className="room-spin">
          <Dot x={0} y={0} r={9} fill="#f2c86b" />
          <Line d="M-20 0a20 20 0 0 1 8-16M20 0a20 20 0 0 1-8 16" ink="#56645b" w={2.5} />
          <Dot x={4} y={0} r={2} fill="#c0563f" />
        </g>
      </g>
      <Line d="M28-64v-6l-17 5" ink="#b9c4bb" w={3} />
      <g className="room-float" fill={INK} opacity=".55">
        <path d="M16-92v-14l10-3v13a4 3 0 1 1-2-2.600v-7l-6 2v11a4 3 0 1 1-2-2.400z" />
      </g>
    </>
  )
}

export function EggChair({ colour, accent }: ArtProps) {
  return (
    <>
      <Shadow w={70} />
      <Line d="M34-4c16-60 12-150-34-170M-24-2h66" ink="#7c8a82" w={6} />
      <Line d="M0-174v20" ink="#7c8a82" w={3} />
      <Shape d="M0-156c34 0 44 42 44 74S22-26 0-26s-44-24-44-56 10-74 44-74z" fill={colour} />
      <Shape d="M0-142c24 0 32 34 32 58S16-40 0-40s-32-20-32-44 8-58 32-58z" fill={mix(colour, -0.45)} />
      <Line d="M-36-112q-8 30 4 58M36-112q8 30-4 58M-22-36q22 12 44 0" ink={mix(colour, -0.22)} w={3} />
      <Oval x={0} y={-50} rx={30} ry={14} fill={mix(accent, 0.45)} />
      <g transform="rotate(10 8 -72)">
        <Box x={-6} y={-84} w={26} h={24} r={8} fill={accent} />
      </g>
    </>
  )
}

/** The fish swim. */
export function Aquarium({ colour }: ArtProps) {
  return (
    <>
      <Shadow w={108} />
      <Box x={-50} y={-32} w={100} h={30} r={6} fill={colour} />
      <Line d="M0-30v26" ink={mix(colour, -0.25)} />
      <Box x={-46} y={-94} w={92} h={62} r={8} fill="#8fcbe0" />
      <Box x={-46} y={-94} w={92} h={8} r={4} fill="#d9eef4" />
      <Oval x={0} y={-34} rx={44} ry={5} fill="#e9cf98" />
      <Line d="M-32-36c-4-12 4-16 0-28M34-36c4-10-4-14 0-24" ink="#4f8a57" w={4} />
      <g className="room-fish">
        <Oval x={-16} y={-64} rx={9} ry={6} fill="#f08a3b" />
        <Shape d="M-24-64l-8-6v12z" fill="#f08a3b" />
        <Dot x={-11} y={-65} r={1.4} fill={INK} />
      </g>
      <g className="room-fish room-fish--slow">
        <Oval x={-14} y={-50} rx={7} ry={4.5} fill="#f7cf63" />
        <Shape d="M-20-50l-6-5v10z" fill="#f7cf63" />
        <Dot x={-10} y={-51} r={1.2} fill={INK} />
      </g>
      <Dot x={20} y={-70} r={2.5} fill="#ffffffaa" />
      <Dot x={24} y={-80} r={1.8} fill="#ffffffaa" />
      <rect x="-46" y="-94" width="92" height="62" rx="8" fill="none" stroke="#4e7f92" strokeWidth="2.5" />
    </>
  )
}

export function Piano({ colour, accent }: ArtProps) {
  const dark = mix(colour, -0.25)
  return (
    <>
      <Shadow w={136} />
      <Box x={-62} y={-104} w={124} h={100} r={6} fill={colour} />
      <Box x={-66} y={-110} w={132} h={10} r={4} fill={dark} />
      <Box x={-52} y={-94} w={104} h={34} r={4} fill={mix(colour, -0.12)} />
      <Box x={-20} y={-92} w={19} h={28} r={2} fill="#fdf6e6" />
      <Box x={1} y={-92} w={19} h={28} r={2} fill="#fdf6e6" />
      <Line d="M-16-85h11M-16-79h11M-16-73h8M5-85h11M5-79h11M5-73h8" ink="#9aa69e" w={1.5} />
      <Box x={-66} y={-56} w={132} h={9} r={3} fill={dark} />
      <Box x={-58} y={-55} w={116} h={11} r={2} fill="#ffffff" />
      {Array.from({ length: 13 }, (_, i) => (
        <g key={i}>
          <Box x={-50 + i * 8.3} y={-55} w={0.8} h={11} fill="#b9c4bb" />
          {i % 7 !== 2 && i % 7 !== 6 && <Box x={-52 + i * 8.3} y={-55} w={4.5} h={6.5} r={1} fill={INK} />}
        </g>
      ))}
      <Line d="M-58-42v40M58-42v40" ink={dark} w={8} />
      <Box x={-10} y={-10} w={6} h={6} r={2} fill="#e0a52c" />
      <Box x={4} y={-10} w={6} h={6} r={2} fill="#e0a52c" />
      <Box x={34} y={-126} w={16} h={16} r={4} fill={accent} />
      <Line d="M42-126v-10M42-130l-6-7M42-130l6-7" ink="#4f8a57" w={3} />
    </>
  )
}

/** Crackles and glows. */
export function Fireplace({ colour }: ArtProps) {
  const dark = mix(colour, -0.2)
  return (
    <>
      <defs>
        <clipPath id="room-hearth">
          <rect x="-59" y="-117" width="118" height="116" />
        </clipPath>
      </defs>
      <Shadow w={136} />
      <Box x={-62} y={-120} w={124} h={118} r={5} fill={mix(colour, -0.35)} />
      <g clipPath="url(#room-hearth)">
        {Array.from({ length: 35 }, (_, n) => {
          const row = Math.floor(n / 7)
          const i = n % 7
          return <Box key={n} x={-58 + i * 20 - (row % 2) * 8} y={-116 + row * 23} w={17} h={20} r={3} fill={(i + row) % 3 ? colour : dark} />
        })}
      </g>
      <Shape d="M-36 0v-52a36 30 0 0 1 72 0v52z" fill="#2b211c" />
      <Line d="M-20-8l40-6M-20-14l40 6" ink={WOOD} w={8} />
      <g className="room-flame">
        <Shape d="M0-10c-24 0-20-22-8-34 0 8 6 8 6-2s4-14 6-18c0 10 16 20 16 36 0 12-10 18-20 18z" fill="#e8743b" />
        <Shape d="M1-10c-12 0-11-12-3-20 1 6 5 2 5-6 6 6 9 11 9 16 0 7-5 10-11 10z" fill="#f7cf63" />
      </g>
      <Box x={-70} y={-132} w={140} h={15} r={5} fill="#a97142" />
      <Box x={-70} y={-120} w={140} h={4} r={1} fill={WOOD} />
      <Box x={-50} y={-152} w={10} h={20} r={3} fill="#fdf6e6" />
      <Shape d="M-45-164q6 7 0 11q-6-4 0-11" fill="#f2a33b" />
      <Oval x={34} y={-138} rx={17} ry={7} fill="#a97142" />
      <Oval x={29} y={-145} rx={6} ry={8} fill="#fbefd9" />
      <Oval x={39} y={-145} rx={6} ry={8} fill="#cfe3d3" />
      <Shape d="M17-140c2 13 32 13 34 0-8 4-26 4-34 0z" fill="#7a4f2a" />
    </>
  )
}

/** A perch for a tired bird. */
export function Birdhouse({ colour, accent }: ArtProps) {
  return (
    <>
      <Box x={-24} y={-52} w={48} h={46} r={4} fill={colour} />
      <Shape d="M-33-48L0-82l33 34z" fill={accent} />
      <Line d="M-33-48L0-82l33 34" ink={mix(accent, -0.2)} w={4} />
      <Dot x={0} y={-36} r={9} fill={mix(colour, -0.6)} />
      <Box x={-31} y={-9} w={62} h={7} r={3} fill={mix(colour, -0.25)} />
      <path d="M0 7C-9 1-6-5-2.500-4.500-.8-4.300 0-3 0-2c0-1 .8-2.300 2.500-2.500C6-5 9 1 0 7Z" transform="translate(0 -58)" fill="#fdf6e6" />
    </>
  )
}

/** Hangs from the ceiling with room for one. */
export function BirdSwing({ colour, accent, cord = 20 }: ArtProps) {
  return (
    <>
      <Line d={`M0-50v${-cord}`} ink="#56645b" w={2.5} />
      <Line d="M0-50L-26-5M0-50L26-5" ink="#b98f57" w={3} />
      <Box x={-32} y={-7} w={64} h={7} r={3.5} fill={colour} />
      {[-26, 26].map((x) => (
        <g key={x}>
          <Dot x={x} y={-9} r={4} fill={accent} />
          <Dot x={x} y={-9} r={1.6} fill="#f2c86b" />
        </g>
      ))}
    </>
  )
}

export function PaperLantern({ colour, scene, cord = 20 }: ArtProps) {
  const rib = mix(colour, -0.13)
  return (
    <>
      <Line d={`M0-58v${-cord}`} ink="#56645b" w={2.5} />
      <Oval x={0} y={-30} rx={34} ry={29} fill={isDark(scene.sky) ? mix(colour, 0.35) : colour} />
      <Line d="M-31-42q31 8 62 0M-34-30q34 9 68 0M-31-18q31 8 62 0" ink={rib} w={1.5} />
      <Box x={-10} y={-61} w={20} h={5} r={2} fill="#56645b" />
      <Box x={-9} y={-4} w={18} h={4} r={2} fill="#56645b" />
    </>
  )
}

export function Chandelier({ colour, accent, cord = 20 }: ArtProps) {
  return (
    <>
      <Line d={`M0-58v${-cord}`} ink={colour} w={2.5} />
      <Dot x={0} y={-56} r={5} fill={colour} />
      <Line d="M0-54v34M0-20c-20 4-40-2-42-18M0-20c20 4 40-2 42-18M0-20c-10 4-20-2-21-22M0-20c10 4 20-2 21-22" ink={colour} w={4} />
      {[-42, -21, 21, 42].map((x) => (
        <g key={x}>
          <Box x={x - 4} y={Math.abs(x) > 30 ? -50 : -54} w={8} h={12} r={2} fill="#fdf6e6" />
          <g className="room-flame">
            <path d={`M${x} ${Math.abs(x) > 30 ? -62 : -66}q6 7 0 11q-6-4 0-11`} fill="#f2a33b" />
          </g>
        </g>
      ))}
      <Line d="M-42-36q21 30 42 20M42-36q-21 30-42 20" ink={mix(accent, 0.3)} w={1.5} />
      {[[-34, -24], [-18, -13], [0, -8], [18, -13], [34, -24]].map(([x, y]) => (
        <Shape key={x} d={`M${x} ${y - 3}l4 6-4 6-4-6z`} fill={accent} />
      ))}
    </>
  )
}
