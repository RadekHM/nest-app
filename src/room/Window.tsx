import { mix } from './colour'
import { Box, Dot, Line, Shape } from './shapes'
import type { Sky } from './sky'
import type { ArtProps } from './types'

const COLOURS: Record<Sky, [top: string, bottom: string]> = {
  morning: ['#fbd9b8', '#cfe3ee'],
  day: ['#a9d4ee', '#dff0f6'],
  evening: ['#f0a07c', '#f8dca4'],
  night: ['#1d2748', '#3a477a'],
}

/** Outside: the real time of day, and snow in winter. Fills the pane from -50 to 50 and -122 to -10. */
function Outside({ sky, winter, clip }: { sky: Sky; winter: boolean; clip: string }) {
  const night = sky === 'night'
  const [top, bottom] = COLOURS[sky]
  // One id for each look of the sky: a picture of it in the shop may show another.
  const id = `room-sky-${clip}-${sky}`
  const hills = winter
    ? night ? ['#4d5f86', '#7283a8'] : ['#eef4f4', '#ffffff']
    : night ? ['#2b4a4a', '#345a50'] : ['#a9cfa4', '#8fbf8a']
  return (
    <>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={top} />
          <stop offset="1" stopColor={bottom} />
        </linearGradient>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <Box x={-50} y={-122} w={100} h={112} fill={`url(#${id})`} />
        {night ? (
          <>
            <Shape d="M26-106a13 13 0 1 0 8 21 11 11 0 0 1-8-21z" fill="#f2e3b0" />
            <Dot x={-30} y={-100} r={1.5} fill="#ffffff" />
            <Dot x={-10} y={-84} r={1.5} fill="#ffffff" />
            <Dot x={-36} y={-66} r={1.5} fill="#ffffff" />
            <Dot x={0} y={-110} r={1.5} fill="#ffffff" />
          </>
        ) : (
          <Dot x={sky === 'day' ? 24 : -20} y={sky === 'day' ? -96 : -60} r={12} fill={sky === 'evening' ? '#e8743b' : '#f7cf63'} />
        )}
        <Shape d="M-50-34q26-24 52-8t48-10v44h-100z" fill={hills[0]} />
        <Shape d="M-50-22q34-14 60-4t40-4v22h-100z" fill={hills[1]} />
        <Shape d="M-32-30l9-20 9 20zM-30-40l7-16 7 16z" fill={night ? '#2c4a45' : '#5c8a6a'} />
        {winter &&
          Array.from({ length: 12 }, (_, i) => (
            <circle
              key={i}
              className="room-snow"
              cx={-46 + i * 8.3}
              cy={-118 + ((i * 37) % 40)}
              r="1.8"
              fill="#ffffff"
              style={{ animationDelay: `${-(i * 1.7) % 5}s`, animationDuration: `${4 + (i % 3)}s` }}
            />
          ))}
      </g>
    </>
  )
}

export function Window({ colour, accent, scene }: ArtProps) {
  return (
    <>
      <defs>
        <clipPath id="room-pane">
          <rect x="-50" y="-122" width="100" height="112" rx="6" />
        </clipPath>
      </defs>
      <Box x={-58} y={-130} w={116} h={128} r={9} fill={colour} />
      <Outside sky={scene.sky} winter={scene.winter} clip="room-pane" />
      <Line d="M0-122v112M-50-68h100" ink={colour} w={5} />
      <Box x={-66} y={-8} w={132} h={10} r={4} fill={mix(colour, -0.06)} />
      <Box x={-70} y={-136} w={140} h={6} r={3} fill="#8a5a2b" />
      <Shape d="M-66-132h28q0 60-22 92h-10q6-50 4-92zM66-132h-28q0 60 22 92h10q-6-50-4-92z" fill={accent} />
    </>
  )
}

/** A big round one with a window box full of flowers. */
export function RoundWindow({ colour, accent, scene }: ArtProps) {
  return (
    <>
      <defs>
        <clipPath id="room-pane-round">
          <circle cy="-68" r="52" />
        </clipPath>
      </defs>
      <Dot x={0} y={-68} r={61} fill={colour} />
      <Dot x={0} y={-68} r={52} fill="#ffffff" />
      <Outside sky={scene.sky} winter={scene.winter} clip="room-pane-round" />
      <Line d="M0-119v102M-51-68h102" ink={colour} w={5} />
      <Box x={-62} y={-10} w={124} h={10} r={4} fill={mix(colour, -0.12)} />
      {[-34, -20, 20, 34].map((x, i) => (
        <g key={x}>
          <Line d={`M${x}-12v-8`} ink="#4f8a57" w={3} />
          <Dot x={x} y={-22} r={5} fill={i % 2 ? '#f6e8bd' : accent} />
          <Dot x={x} y={-22} r={2} fill="#e0a52c" />
        </g>
      ))}
    </>
  )
}
