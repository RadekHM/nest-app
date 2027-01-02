// Things the magpie only has for a while each year. The pumpkin and the
// winter tree are in little.tsx.
import { mix } from './colour'
import { Box, Dot, Line, Oval, Shadow, Shape } from './shapes'
import type { ArtProps } from './types'

const Balloon = ({ x, y, size, fill }: { x: number; y: number; size: number; fill: string }) => (
  <g transform={`translate(${x} ${y}) scale(${size})`}>
    <path d="M0 22C-34 2-27-22-12-22-5-22-1-17 0-13 1-17 5-22 12-22 27-22 34 2 0 22Z" fill={fill} />
    <Shape d="M0 20l4 6h-8z" fill={mix(fill, -0.15)} />
    <Line d="M-16-10c0-4 2-6 5-6" ink={mix(fill, 0.55)} w={3} />
  </g>
)

export function HeartBalloons({ colour, accent }: ArtProps) {
  return (
    <>
      <Shadow w={34} />
      <Line d="M0-14C-4-50-18-60-16-92M0-14C4-50 20-60 17-78M0-14C0-60 2-80 1-112" ink="#a9b4ac" w={1.5} />
      <g className="room-float">
        <Balloon x={17} y={-96} size={0.72} fill={accent} />
        <Balloon x={-16} y={-108} size={0.8} fill={mix(colour, 0.25)} />
        <Balloon x={2} y={-132} size={0.9} fill={colour} />
      </g>
      <Shape d="M-12-16h24l4 16h-32z" fill={accent} />
      <Box x={-14} y={-18} w={28} h={6} r={3} fill={mix(accent, -0.15)} />
    </>
  )
}

export function EggNest({ colour, accent }: ArtProps) {
  return (
    <>
      <Shadow w={74} />
      {[[-15, -26, -12, accent], [15, -26, 12, '#cfe5d2'], [0, -29, 0, '#fdf6e6']].map(([x, y, turn, fill]) => (
        <g key={x} transform={`translate(${x} ${y}) rotate(${turn})`}>
          <Oval x={0} y={0} rx={11} ry={15} fill={fill as string} />
          <Line d="M-9-3q3 4 6 0t6 0 6 0" ink={mix(fill as string, -0.14)} />
          <Dot x={-4} y={5} r={1.6} fill={mix(fill as string, -0.14)} />
          <Dot x={3} y={6} r={1.6} fill={mix(fill as string, -0.14)} />
        </g>
      ))}
      <Shape d="M-37-22c10 7 64 7 74 0 1 14-10 22-22 22h-30c-12 0-23-8-22-22z" fill={colour} />
      <Line d="M-34-16c14 8 40 8 66-1M-31-9c18 7 44 5 58-2M-22-3c14 2 30 2 42-1" ink={mix(colour, -0.2)} />
      <Line d="M-38-20l-5-5M37-18l6-3M-30-12l-6 2" ink={mix(colour, -0.1)} />
    </>
  )
}

const PETALS = Array.from({ length: 12 }, (_, i) => i * 30)

const Sunflower = ({ x, y, size, petal }: { x: number; y: number; size: number; petal: string }) => (
  <g transform={`translate(${x} ${y}) scale(${size})`}>
    {PETALS.map((a) => (
      <ellipse key={a} cy="-15" rx="5" ry="10" fill={a % 60 ? petal : mix(petal, -0.12)} transform={`rotate(${a})`} />
    ))}
    <Dot x={0} y={0} r={11} fill="#6e4524" />
    <Dot x={0} y={0} r={6.5} fill="#8a5a2b" />
  </g>
)

export function Sunflowers({ colour, accent }: ArtProps) {
  return (
    <>
      <Shadow w={42} />
      <Line d="M-4-30c-2-26-12-34-13-50M2-30c0-34 8-50 10-76M4-30c6-14 16-20 18-30" ink="#4f8a57" w={3.5} />
      <Shape d="M-10-52c-14-2-18 4-20 10 10 2 18 0 20-10zM8-72c12-4 18 0 20 6-10 4-18 2-20-6z" fill="#5c9a5f" />
      <Sunflower x={12} y={-106} size={0.95} petal={accent} />
      <Sunflower x={-17} y={-82} size={0.78} petal={accent} />
      <Sunflower x={23} y={-60} size={0.6} petal={accent} />
      <Shape d="M-20-38h40l-5 34a5 5 0 0 1-5 4h-20a5 5 0 0 1-5-4z" fill={colour} />
      <Box x={-22} y={-41} w={44} h={8} r={4} fill={mix(colour, -0.15)} />
      <Line d="M-16-22h32" ink={mix(colour, 0.35)} w={3} />
    </>
  )
}
