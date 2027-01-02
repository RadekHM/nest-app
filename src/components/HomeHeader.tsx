import { useEffect, useRef, useState } from 'react'
import type { Profile } from '../lib/api'
import type { CoinJar } from '../lib/coins'
import { greeting } from '../lib/greeting'
import { CoinPurse } from './Coins'
import { NestLogo } from './NestLogo'

const PEEPS = ['peep!', 'hi there!', 'cosy!', 'tweet!']

interface Props {
  me: Profile
  members: Profile[]
  jar: CoinJar | null
  now: Date
}

/** The nest logo (tap it to say hello), a greeting and our coin jar. */
export function HomeHeader({ me, members, jar, now }: Props) {
  const [taps, setTaps] = useState(0)
  const [peepOn, setPeepOn] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const sayHello = () => {
    setTaps((t) => t + 1)
    setPeepOn(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setPeepOn(false), 1400)
  }

  return (
    <header className="home-header">
      <div className="home-header__brand">
        <button
          key={taps}
          type="button"
          className={taps > 0 ? 'home-header__logo hop' : 'home-header__logo'}
          onClick={sayHello}
          aria-label="Say hello to Nest"
        >
          <NestLogo size={46} />
        </button>
        <h1 className="home-header__hello">
          {greeting(now.getHours())},<br />
          {me.display_name}
        </h1>
        {peepOn && (
          <span className="home-header__peep pop-in" role="status">
            {PEEPS[(taps - 1) % PEEPS.length]}
          </span>
        )}
      </div>
      {jar && <CoinPurse jar={jar} members={members} />}
    </header>
  )
}
