import { Box, Dot, Oval, Shape } from './shapes'

/** The shopkeeper. Drawn like our birds: on 64 x 64, with its feet at (32, 60). */
export function MagpieArt() {
  return (
    <>
      <Shape d="M47 46l15 10-4 4-17-7z" fill="#1f3a4a" />
      <Box x={25} y={54} w={3} h={7} r={1.5} fill="#3b3f45" />
      <Box x={36} y={54} w={3} h={7} r={1.5} fill="#3b3f45" />
      <Oval x={32} y={38} rx={19} ry={18} fill="#22282f" />
      <Oval x={32} y={46} rx={13} ry={9} fill="#ffffff" />
      <Shape d="M13 38c-2 8 2 14 8 14 2-5 0-11-3-16z" fill="#2b5c78" />
      <Dot x={25} y={31} r={5} fill="#ffffff" />
      <Dot x={39} y={31} r={5} fill="#ffffff" />
      <Dot x={25.5} y={31.5} r={2.6} fill="#23302a" />
      <Dot x={38.5} y={31.5} r={2.6} fill="#23302a" />
      <Shape d="M28 35.500h8L32 43Z" fill="#5c6670" />
      {/* A coin it found. */}
      <Dot x={50} y={57} r={6} fill="#e0a52c" />
      <Dot x={50} y={57} r={4.4} fill="#f7cf63" />
    </>
  )
}
