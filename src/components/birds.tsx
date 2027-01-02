// The bird avatars. Each is a round little bird facing you, drawn on a
// soft Meadow-coloured circle, so they sit happily next to each other.

import { BIRD_NAMES, type Bird } from '../lib/birds'

const INK = '#23302A'

function Eyes({ y = 31, dx = 7, r = 3 }: { y?: number; dx?: number; r?: number }) {
  return (
    <g>
      <circle cx={32 - dx} cy={y} r={r} fill={INK} />
      <circle cx={32 + dx} cy={y} r={r} fill={INK} />
      <circle cx={32 - dx + 1} cy={y - 1} r={r / 3} fill="#FFFFFF" />
      <circle cx={32 + dx + 1} cy={y - 1} r={r / 3} fill="#FFFFFF" />
    </g>
  )
}

function Feet({ color }: { color: string }) {
  return <path d="M27 55v4M37 55v4M25 59h4M35 59h4" stroke={color} strokeWidth="2" strokeLinecap="round" />
}

const DRAWINGS: Record<Bird, { bg: string; art: React.ReactNode }> = {
  sparrow: {
    bg: '#F8DCCB',
    art: (
      <>
        <Feet color="#8A5A2B" />
        <ellipse cx="32" cy="38" rx="19" ry="18" fill="#A97142" />
        <ellipse cx="32" cy="45" rx="12" ry="9" fill="#EBD7B8" />
        <path d="M14 34c2-12 10-17 18-17s16 5 18 17c-5-6-11-8-18-8s-13 2-18 8Z" fill="#6E4524" />
        <ellipse cx="22" cy="38" rx="3.5" ry="2.2" fill="#E7A98E" opacity=".8" />
        <ellipse cx="42" cy="38" rx="3.5" ry="2.2" fill="#E7A98E" opacity=".8" />
        <Eyes />
        <path d="M28.5 36h7L32 41Z" fill="#E8A23B" />
      </>
    ),
  },
  robin: {
    bg: '#CFE5D2',
    art: (
      <>
        <Feet color="#6E4524" />
        <ellipse cx="32" cy="38" rx="19" ry="18" fill="#8A6A4F" />
        <path d="M17 36c0-6 7-10 15-10s15 4 15 10c0 9-7 16-15 16s-15-7-15-16Z" fill="#E8743B" />
        <ellipse cx="32" cy="51" rx="9" ry="4" fill="#F3E6D3" />
        <Eyes y={30} />
        <path d="M29 34.5h6L32 39Z" fill="#3B2A1E" />
      </>
    ),
  },
  owl: {
    bg: '#E3DDF2',
    art: (
      <>
        <Feet color="#6E4524" />
        <path d="M15 22l6 8M49 22l-6 8" stroke="#6E5038" strokeWidth="5" strokeLinecap="round" />
        <ellipse cx="32" cy="38" rx="19" ry="19" fill="#8A6B4E" />
        <ellipse cx="32" cy="46" rx="11" ry="9" fill="#D9C3A3" />
        <path d="M27 44l2 2 2-2M33 44l2 2 2-2M30 49l2 2 2-2" fill="none" stroke="#8A6B4E" strokeWidth="1.4" strokeLinecap="round" />
        <circle cx="24.5" cy="32" r="7.5" fill="#FBEFD9" />
        <circle cx="39.5" cy="32" r="7.5" fill="#FBEFD9" />
        <Eyes y={32} dx={7.5} r={3.6} />
        <path d="M30 37h4l-2 4Z" fill="#E8A23B" />
      </>
    ),
  },
  bluetit: {
    bg: '#D6E6F2',
    art: (
      <>
        <Feet color="#4E5D66" />
        <ellipse cx="32" cy="38" rx="19" ry="18" fill="#6E9C8E" />
        <ellipse cx="32" cy="44" rx="13" ry="11" fill="#F2C84B" />
        <path d="M17 31c3-9 9-13 15-13s12 4 15 13c-4-3-9-5-15-5s-11 2-15 5Z" fill="#4F8FC9" />
        <path d="M18 31c4-3 9-4 14-4s10 1 14 4c-1 5-6 8-14 8s-13-3-14-8Z" fill="#FFFFFF" />
        <path d="M18 31.5h28" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
        <Eyes y={31.5} />
        <path d="M29.5 36h5L32 39.5Z" fill="#3B3B3B" />
      </>
    ),
  },
  duck: {
    bg: '#FBEFD9',
    art: (
      <>
        <Feet color="#E8862F" />
        <path d="M30 20c-1-4 2-6 4-5" fill="none" stroke="#E6B23A" strokeWidth="3" strokeLinecap="round" />
        <ellipse cx="32" cy="38" rx="19" ry="18" fill="#F5C84C" />
        <ellipse cx="18" cy="42" rx="4" ry="7" fill="#E6B23A" transform="rotate(20 18 42)" />
        <ellipse cx="46" cy="42" rx="4" ry="7" fill="#E6B23A" transform="rotate(-20 46 42)" />
        <ellipse cx="23" cy="38" rx="3" ry="2" fill="#F4A98A" opacity=".8" />
        <ellipse cx="41" cy="38" rx="3" ry="2" fill="#F4A98A" opacity=".8" />
        <Eyes y={30} />
        <ellipse cx="32" cy="37.5" rx="6" ry="3.2" fill="#E8862F" />
      </>
    ),
  },
  kingfisher: {
    bg: '#D6E6F2',
    art: (
      <>
        <Feet color="#C0502A" />
        <ellipse cx="32" cy="38" rx="19" ry="18" fill="#2E8FB5" />
        <ellipse cx="32" cy="46" rx="12.5" ry="9.5" fill="#E8862F" />
        <path d="M24 37c2 3 5 4 8 4s6-1 8-4" fill="#FFFFFF" />
        <path d="M16 30c4-2 7-2 9 0M48 30c-4-2-7-2-9 0" stroke="#E8862F" strokeWidth="3" strokeLinecap="round" />
        <Eyes y={30} />
        <path d="M29.5 34h5L32 43Z" fill={INK} />
      </>
    ),
  },
  crow: {
    bg: '#DDE3E8',
    art: (
      <>
        <Feet color="#3B3F45" />
        <path d="M29 21c0-4 3-6 6-4" fill="none" stroke="#2F3640" strokeWidth="3" strokeLinecap="round" />
        <ellipse cx="32" cy="38" rx="19" ry="18" fill="#2F3640" />
        <ellipse cx="32" cy="47" rx="11" ry="7" fill="#47505C" />
        <circle cx="25" cy="31" r="5" fill="#FFFFFF" />
        <circle cx="39" cy="31" r="5" fill="#FFFFFF" />
        <ellipse cx="21" cy="38.5" rx="3" ry="2" fill="#E7A98E" opacity=".7" />
        <ellipse cx="43" cy="38.5" rx="3" ry="2" fill="#E7A98E" opacity=".7" />
        <Eyes y={31} />
        <path d="M28 35.5h8L32 43Z" fill="#A2A9B2" />
      </>
    ),
  },
  swan: {
    bg: '#D6E6F2',
    art: (
      <>
        <path
          d="M8 57c4-2 8-2 12 0s8 2 12 0 8-2 12 0 8 2 12 0"
          fill="none"
          stroke="#9CC0DD"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path d="M30 21c0-4 3-6 6-4" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
        <ellipse cx="32" cy="38" rx="19" ry="18" fill="#FFFFFF" />
        <path d="M15 42c4 6 10 9 17 9s13-3 17-9c-4 3-10 4-17 4s-13-1-17-4Z" fill="#E3EAF0" />
        <ellipse cx="22" cy="38" rx="3.5" ry="2.2" fill="#F4A98A" opacity=".8" />
        <ellipse cx="42" cy="38" rx="3.5" ry="2.2" fill="#F4A98A" opacity=".8" />
        <Eyes y={31} />
        <path d="M28.5 34.5h7L32 41Z" fill="#F08A3B" />
        <path d="M28.8 34.5h6.4" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
      </>
    ),
  },
  penguin: {
    bg: '#E2ECF4',
    art: (
      <>
        <Feet color="#F08A3B" />
        <ellipse cx="15.5" cy="42" rx="4" ry="9" fill="#2C3E50" transform="rotate(22 15.5 42)" />
        <ellipse cx="48.5" cy="42" rx="4" ry="9" fill="#2C3E50" transform="rotate(-22 48.5 42)" />
        <ellipse cx="32" cy="38" rx="18" ry="19" fill="#2C3E50" />
        <path d="M32 26c-6-5-14-1-13 7 0 9 6 19 13 19s13-10 13-19c1-8-7-12-13-7Z" fill="#FFFFFF" />
        <ellipse cx="22.5" cy="39" rx="3" ry="2" fill="#F4A98A" opacity=".8" />
        <ellipse cx="41.5" cy="39" rx="3" ry="2" fill="#F4A98A" opacity=".8" />
        <Eyes y={33} dx={6} />
        <path d="M29.5 37h5L32 40.5Z" fill="#F08A3B" />
      </>
    ),
  },
  puffin: {
    bg: '#CFE5D2',
    art: (
      <>
        <Feet color="#F08A3B" />
        <ellipse cx="32" cy="38" rx="19" ry="18" fill="#2B2F33" />
        <ellipse cx="32" cy="33" rx="14" ry="11" fill="#F4F3EE" />
        <ellipse cx="32" cy="49" rx="10" ry="6" fill="#F4F3EE" />
        <ellipse cx="21.5" cy="37" rx="2.8" ry="1.8" fill="#F4A98A" opacity=".8" />
        <ellipse cx="42.5" cy="37" rx="2.8" ry="1.8" fill="#F4A98A" opacity=".8" />
        <Eyes y={30.5} dx={7} r={2.6} />
        <path
          d="M26.5 35c0-1.6 2.4-2.6 5.5-2.6s5.5 1 5.5 2.6l-1.6 5.5c-1 1.5-2.2 2.2-3.9 2.2s-2.9-.7-3.9-2.2Z"
          fill="#E8602F"
        />
        <path d="M27 35.2c1.6-1.2 3.2-1.6 5-1.6s3.4.4 5 1.6" fill="none" stroke="#5C6670" strokeWidth="1.6" />
        <path d="M28.2 38.4c2.6-.8 5-.8 7.6 0" fill="none" stroke="#F2C84B" strokeWidth="1.4" />
      </>
    ),
  },
  flamingo: {
    bg: '#FBE4E9',
    art: (
      <>
        <path d="M29 55v5M35 55v2.5l2.5 2" fill="none" stroke="#E57C96" strokeWidth="2" strokeLinecap="round" />
        <path d="M30 21c0-4 3-6 6-4" fill="none" stroke="#F6A6B8" strokeWidth="3" strokeLinecap="round" />
        <ellipse cx="32" cy="38" rx="19" ry="18" fill="#F6A6B8" />
        <ellipse cx="32" cy="47" rx="12" ry="7.5" fill="#F9C6D1" />
        <ellipse cx="22" cy="37.5" rx="3.5" ry="2.2" fill="#E5708C" opacity=".7" />
        <ellipse cx="42" cy="37.5" rx="3.5" ry="2.2" fill="#E5708C" opacity=".7" />
        <Eyes y={30} />
        <path d="M28 34h8c0 3-1 5.5-3 7.5l-1 1-1-1c-2-2-3-4.5-3-7.5Z" fill="#FBEFD9" />
        <path d="M30.4 39.6c.5 1.3 1 2.2 1.6 2.8.6-.6 1.1-1.5 1.6-2.8Z" fill={INK} />
      </>
    ),
  },
  chick: {
    bg: '#E5F0D6',
    art: (
      <>
        <path d="M28 21c1-3 3-4 4-2 1-2 3-2 4 2" fill="none" stroke="#FFD24D" strokeWidth="3" strokeLinecap="round" />
        <ellipse cx="32" cy="36" rx="17" ry="16" fill="#FFD95A" />
        <ellipse cx="17" cy="38" rx="3.5" ry="6" fill="#F5C33B" transform="rotate(25 17 38)" />
        <ellipse cx="47" cy="38" rx="3.5" ry="6" fill="#F5C33B" transform="rotate(-25 47 38)" />
        <ellipse cx="23.5" cy="36.5" rx="3" ry="2" fill="#F4A98A" opacity=".8" />
        <ellipse cx="40.5" cy="36.5" rx="3" ry="2" fill="#F4A98A" opacity=".8" />
        <Eyes y={31} dx={6} />
        <path d="M29.5 34.5h5L32 38Z" fill="#F08A3B" />
        <path
          d="M13 44l4 3 4-3 4 3 4-3 3 3 3-3 4 3 4-3 4 3 4-3 3 2c-1 9-9 15-19 15S14 53 13 44Z"
          fill="#FFFDF7"
          stroke="#E6DCC8"
          strokeWidth="1"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  lovebird: {
    bg: '#FCE6D3',
    art: (
      <>
        <Feet color="#8A8F99" />
        <ellipse cx="32" cy="38" rx="19" ry="18" fill="#7BC47F" />
        <path d="M16 34c1-9 8-14 16-14s15 5 16 14c-2 6-8 10-16 10s-14-4-16-10Z" fill="#F4A261" />
        <path d="M20 27c3-4 7-6 12-6s9 2 12 6c-3-1-7-2-12-2s-9 1-12 2Z" fill="#E76F51" />
        <ellipse cx="32" cy="50" rx="10" ry="5" fill="#A6D98F" />
        <circle cx="25" cy="31" r="4.6" fill="#FFFFFF" />
        <circle cx="39" cy="31" r="4.6" fill="#FFFFFF" />
        <Eyes y={31} />
        <path d="M28.5 35c0-1 1.5-1.6 3.5-1.6s3.5.6 3.5 1.6c0 2.6-1.5 5-3.5 5s-3.5-2.4-3.5-5Z" fill="#E63946" />
      </>
    ),
  },
  hen: {
    bg: '#FDEBD0',
    art: (
      <>
        <Feet color="#E8862F" />
        <path d="M25.5 23c-1-4 2-6 4-4 0-4 4-4 5-1 2-3 5-1 4 2l-6.5 5Z" fill="#E63946" />
        <ellipse cx="32" cy="38" rx="19" ry="18" fill="#FFFFFF" />
        <path d="M14 40c3 8 10 13 18 13s15-5 18-13c-4 4-11 6-18 6s-14-2-18-6Z" fill="#EFE5D6" />
        <ellipse cx="22" cy="38" rx="3.5" ry="2.2" fill="#F4A98A" opacity=".8" />
        <ellipse cx="42" cy="38" rx="3.5" ry="2.2" fill="#F4A98A" opacity=".8" />
        <Eyes y={31} />
        <path d="M29 34.5h6L32 39Z" fill="#F2A83B" />
        <path d="M30.6 39c0 2.6.6 4.2 1.4 4.2s1.4-1.6 1.4-4.2Z" fill="#E63946" />
      </>
    ),
  },
  peacock: {
    bg: '#D8EDE6',
    art: (
      <>
        <g fill="#3E9C7A">
          <ellipse cx="14" cy="28" rx="6" ry="9" transform="rotate(-35 14 28)" />
          <ellipse cx="23" cy="17" rx="6" ry="9" transform="rotate(-15 23 17)" />
          <ellipse cx="41" cy="17" rx="6" ry="9" transform="rotate(15 41 17)" />
          <ellipse cx="50" cy="28" rx="6" ry="9" transform="rotate(35 50 28)" />
        </g>
        <g fill="#2E6FA8">
          <circle cx="13" cy="26" r="2.6" />
          <circle cx="22" cy="15" r="2.6" />
          <circle cx="42" cy="15" r="2.6" />
          <circle cx="51" cy="26" r="2.6" />
        </g>
        <Feet color="#6E7A85" />
        <path
          d="M30 22c0-3 1-4 2-6M34 22c0-3-1-4-2-6"
          fill="none"
          stroke="#2E6FA8"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <circle cx="32" cy="15.5" r="1.8" fill="#2E6FA8" />
        <ellipse cx="32" cy="39" rx="17" ry="17" fill="#2E6FA8" />
        <ellipse cx="32" cy="48" rx="10" ry="7" fill="#3A84C4" />
        <path
          d="M22 29.5c2.5-1.5 5-1.5 7 0M42 29.5c-2.5-1.5-5-1.5-7 0"
          stroke="#FFFFFF"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <ellipse cx="22.5" cy="38.5" rx="3" ry="2" fill="#F4A98A" opacity=".8" />
        <ellipse cx="41.5" cy="38.5" rx="3" ry="2" fill="#F4A98A" opacity=".8" />
        <Eyes y={32} />
        <path d="M29.5 36h5L32 40Z" fill="#E8A23B" />
      </>
    ),
  },
}

/** Just the bird, without its circle: for drawing it inside another picture. */
export function BirdArt({ bird }: { bird: Bird }) {
  return (DRAWINGS[bird] ?? DRAWINGS.sparrow).art
}

interface AvatarProps {
  bird: Bird
  size?: number
  className?: string
  /** Hide it from screen readers when a label next to it already says it. */
  decorative?: boolean
}

export function BirdAvatar({ bird, size = 40, className, decorative = false }: AvatarProps) {
  const { bg, art } = DRAWINGS[bird] ?? DRAWINGS.sparrow
  const a11y = decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': BIRD_NAMES[bird] }
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" {...a11y}>
      <circle cx="32" cy="32" r="32" fill={bg} />
      {art}
    </svg>
  )
}
