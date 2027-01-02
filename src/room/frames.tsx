// Frames from the shop, for drawings from our Sketchbook.
import { mix } from './colour'
import { Box, Dot, Line, Shape } from './shapes'
import type { ArtProps } from './types'

/** The drawing on its white paper, or a little house while there isn't one yet. */
function Paper({ x, y, size, picture }: { x: number; y: number; size: number; picture?: string }) {
  return (
    <>
      <Box x={x} y={y} w={size} h={size} fill="#ffffff" />
      {picture ? (
        <image href={picture} x={x} y={y} width={size} height={size} />
      ) : (
        <g transform={`translate(${x + size / 2} ${y + size / 2}) scale(${size / 60})`}>
          <Line d="M-16 18V-2L0-16 16-2v20zM-5 18V6H5v12" ink="#b9c4bb" w={2.5} />
          <Line d="M18-18l6-4M22-12h7M12-23l2-6" ink="#f2c86b" w={2.5} />
        </g>
      )}
    </>
  )
}

export function DoodleFrame({ colour, accent, picture }: ArtProps) {
  return (
    <>
      <Box x={-38} y={-76} w={76} h={76} r={4} fill={colour} />
      <Box x={-34} y={-72} w={68} h={68} r={2} fill={mix(colour, -0.2)} />
      <Box x={-32} y={-70} w={64} h={64} r={1} fill={accent} />
      <Paper x={-25} y={-63} size={50} picture={picture} />
    </>
  )
}

export function DoodleTape({ colour, picture }: ArtProps) {
  return (
    <g transform="rotate(-3 0 -36)">
      <Box x={-31} y={-67} w={64} h={66} r={1} fill="#1d2a2222" />
      <Paper x={-32} y={-69} size={64} picture={picture} />
      <g fill={colour} opacity=".85">
        <rect x="-13" y="-6" width="26" height="11" transform="translate(-30 -66) rotate(-42)" />
        <rect x="-13" y="-6" width="26" height="11" transform="translate(30 -66) rotate(42)" />
      </g>
    </g>
  )
}

export function DoodleGold({ colour, accent, picture }: ArtProps) {
  const shade = mix(colour, -0.2)
  const shine = mix(colour, 0.35)
  return (
    <>
      <Shape d="M-20-92c6-8 14-8 20-2 6-6 14-6 20 2z" fill={colour} />
      <Dot x={0} y={-94} r={4} fill={accent} />
      <Box x={-46} y={-92} w={92} h={92} r={12} fill={colour} />
      {[[-40, -86], [40, -86], [-40, -6], [40, -6]].map(([x, y]) => (
        <g key={`${x} ${y}`}>
          <Dot x={x} y={y} r={8} fill={shine} />
          <Dot x={x} y={y} r={4} fill={shade} />
        </g>
      ))}
      <Line d="M-28-87h56M-28-5h56M-41-74v56M41-74v56" ink={shine} w={2.5} />
      <Box x={-35} y={-81} w={70} h={70} r={3} fill={shade} />
      <Paper x={-32} y={-78} size={64} picture={picture} />
    </>
  )
}
