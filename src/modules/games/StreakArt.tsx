import type { StreakStage } from '../../lib/games'

/*
 * The streak as a little story in a nest: an egg arrives, it wobbles and
 * cracks, a chick hatches, grows feathers, learns to fly and, after two
 * months, becomes a golden bird with a crown. Plain SVG; the motion lives in
 * Streak.css and stops when the phone asks for less motion.
 */

const NEST_BACK = '#7d5228'
const NEST = '#a8743f'
const TWIG = '#6b4420'
const SHELL = '#fbefd9'
const SHELL_LINE = '#c9a46a'

function NestBack() {
  return (
    <g>
      <ellipse cx="60" cy="72" rx="43" ry="11" fill={NEST_BACK} />
      <path d="M22 68 q10 -6 20 -3 M48 62 q12 -3 24 0 M78 64 q10 -1 20 4" fill="none" stroke={NEST} strokeWidth="2.5" strokeLinecap="round" />
    </g>
  )
}

function NestFront() {
  return (
    <g>
      <path d="M15 70 Q60 92 105 70 Q106 95 60 99 Q14 95 15 70 Z" fill={NEST} />
      <path d="M15 70 Q60 92 105 70" fill="none" stroke="#c99560" strokeWidth="3.5" strokeLinecap="round" />
      <g fill="none" stroke={TWIG} strokeWidth="2" strokeLinecap="round">
        <path d="M22 80 Q42 90 64 88" />
        <path d="M52 94 Q74 92 98 80" />
        <path d="M28 89 Q50 97 84 92" />
        <path d="M15 71 l-8 -5 M105 71 l8 -6 M38 96 l-5 5 M86 94 l4 5" />
      </g>
    </g>
  )
}

function Egg({ cracked = false }: { cracked?: boolean }) {
  return (
    <g className="streak-art__egg">
      <ellipse cx="60" cy="58" rx="16" ry="20" fill={SHELL} stroke={SHELL_LINE} strokeWidth="2.5" />
      <circle cx="53" cy="52" r="2.2" fill="#e8cfa2" />
      <circle cx="66" cy="62" r="2.8" fill="#e8cfa2" />
      <circle cx="63" cy="47" r="1.6" fill="#e8cfa2" />
      {cracked && (
        <path
          className="streak-art__crack"
          d="M45 57 l5 -5 l4 6 l5 -6 l4 5 l5 -5 l4 5"
          fill="none"
          stroke="#8a6a3a"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}
    </g>
  )
}

/** The bottom half of the shell, still round the chick. */
function ShellCup() {
  return (
    <path
      d="M44 62 L49 57 L54 63 L60 57 L66 63 L71 57 L76 62 Q78 80 60 81 Q42 80 44 62 Z"
      fill={SHELL}
      stroke={SHELL_LINE}
      strokeWidth="2.5"
      strokeLinejoin="round"
    />
  )
}

function Bird({
  body,
  wing,
  size = 1,
  wings = 'tucked',
  crown = false,
}: {
  body: string
  wing: string
  size?: number
  wings?: 'tucked' | 'flap' | 'up'
  crown?: boolean
}) {
  return (
    <g className="streak-art__bird" transform={`translate(60 72) scale(${size}) translate(-60 -72)`}>
      {wings !== 'tucked' && (
        <>
          <ellipse className="streak-art__wing streak-art__wing--l" cx="44" cy="54" rx="11" ry="6" fill={wing} />
          <ellipse className="streak-art__wing streak-art__wing--r" cx="76" cy="54" rx="11" ry="6" fill={wing} />
        </>
      )}
      <circle cx="60" cy="54" r="17" fill={body} />
      {wings === 'tucked' && <ellipse cx="72" cy="60" rx="6" ry="8" fill={wing} />}
      <path d="M57 37c1-5 5-6 8-4" fill="none" stroke={wing} strokeWidth="3" strokeLinecap="round" />
      <g className="streak-art__eyes">
        <circle cx="53" cy="51" r="2.6" fill="#23302a" />
        <circle cx="67" cy="51" r="2.6" fill="#23302a" />
      </g>
      <circle cx="49" cy="58" r="2.6" fill="#f3a3a0" opacity="0.7" />
      <circle cx="71" cy="58" r="2.6" fill="#f3a3a0" opacity="0.7" />
      <path d="M55 57h10l-5 6Z" fill="#e8873a" />
      {crown && (
        <path
          d="M49 38 L50 28 L55 33 L60 25 L65 33 L70 28 L71 38 Z"
          fill="#f4c430"
          stroke="#b8860b"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      )}
    </g>
  )
}

function Sparkles({ colour }: { colour: string }) {
  const at: [number, number, number][] = [
    [18, 26, 0],
    [96, 18, 0.5],
    [100, 50, 1],
    [14, 56, 1.4],
  ]
  return (
    <g fill={colour}>
      {at.map(([x, y, delay]) => (
        <path
          key={`${x}-${y}`}
          className="streak-art__spark"
          style={{ animationDelay: `${delay}s`, transformOrigin: `${x}px ${y}px` }}
          d={`M${x} ${y - 6} L${x + 1.6} ${y - 1.6} L${x + 6} ${y} L${x + 1.6} ${y + 1.6} L${x} ${y + 6} L${x - 1.6} ${y + 1.6} L${x - 6} ${y} L${x - 1.6} ${y - 1.6} Z`}
        />
      ))}
    </g>
  )
}

function Feathers() {
  return (
    <g fill="#f6c945" opacity="0.9">
      <ellipse className="streak-art__feather" cx="22" cy="40" rx="3" ry="6" />
      <ellipse className="streak-art__feather streak-art__feather--late" cx="98" cy="34" rx="3" ry="6" />
    </g>
  )
}

/** The picture for a stage of the streak. */
export function StreakArt({ stage, size = 104 }: { stage: StreakStage; size?: number }) {
  return (
    <svg
      className={`streak-art streak-art--${stage}`}
      width={size}
      height={(size * 100) / 120}
      viewBox="0 0 120 100"
      aria-hidden="true"
    >
      {stage === 'legend' && (
        <circle className="streak-art__halo" cx="60" cy="48" r="38" fill="none" strokeWidth="5" strokeDasharray="10 7" />
      )}
      {(stage === 'flying' || stage === 'legend') && <Sparkles colour={stage === 'legend' ? '#f4c430' : '#8fb4e0'} />}
      {stage === 'fledgling' && <Feathers />}
      <NestBack />
      {stage === 'egg' && <Egg />}
      {stage === 'crack' && <Egg cracked />}
      {stage === 'chick' && (
        <g className="streak-art__hop">
          <Bird body="#f6c945" wing="#e0a92a" size={0.9} />
          <ShellCup />
        </g>
      )}
      {stage === 'fledgling' && (
        <g className="streak-art__hop">
          <Bird body="#f2b33d" wing="#d98a1f" wings="flap" />
        </g>
      )}
      {stage === 'flying' && (
        <g className="streak-art__fly">
          <Bird body="#7fb0de" wing="#4f86bd" wings="up" />
        </g>
      )}
      {stage === 'legend' && (
        <g className="streak-art__fly">
          <Bird body="#f4c430" wing="#e08a1e" wings="up" crown />
        </g>
      )}
      <NestFront />
    </svg>
  )
}

/** A plump pillow with a sleepy face. Saved pillows keep the streak safe on a missed day. */
export function Pillow({ full, size = 34 }: { full: boolean; size?: number }) {
  return (
    <svg
      className={full ? 'pillow pillow--full' : 'pillow'}
      width={size}
      height={(size * 30) / 40}
      viewBox="0 0 40 30"
      aria-hidden="true"
    >
      <path
        className="pillow__cushion"
        d="M4 5 Q20 1 36 5 Q39 15 36 25 Q20 29 4 25 Q1 15 4 5 Z"
        strokeLinejoin="round"
      />
      {full && (
        <>
          <path d="M4 5 l-2.5 -2.5 M36 5 l2.5 -2.5 M4 25 l-2.5 2.5 M36 25 l2.5 2.5" className="pillow__tassel" />
          <path d="M8 8 Q20 5.5 32 8" className="pillow__seam" />
          <path d="M14 15 q2 2 4 0 M22 15 q2 2 4 0" className="pillow__eyes" />
          <circle cx="13" cy="19" r="1.8" className="pillow__blush" />
          <circle cx="27" cy="19" r="1.8" className="pillow__blush" />
        </>
      )}
    </svg>
  )
}
