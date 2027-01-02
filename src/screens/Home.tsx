import { useEffect, useState } from 'react'
import { HomeHeader } from '../components/HomeHeader'
import type { CoinJar } from '../lib/coins'
import { isInstalled, isIos } from '../lib/device'
import { enabledModules, moduleName } from '../lib/modules'
import { useReady } from '../lib/nest-context'
import { togglePin } from '../lib/pins'
import type { Route } from '../lib/route'
import { useToast } from '../lib/toast-context'
import { gamesRoute } from '../modules/games/nav'
import { OurRoom } from '../room/OurRoom'
import './Home.css'

/** Home is our living room: the furniture opens the modules. */
export function Home({ go, jar }: { go: (to: Route) => void; jar: CoinJar | null }) {
  const now = useNow()
  const { api, data, updateMe } = useReady()
  const toast = useToast()
  const { me, members } = data
  const modules = enabledModules(data.modules)
  const admin = members.find((m) => m.role === 'admin')
  const showInstallTip = isIos(navigator.userAgent) && !isInstalled()

  const pin = (key: string) => {
    const next = togglePin(me.pinned_modules, key, moduleName)
    updateMe({ pinned_modules: next.pins }).then(
      () => toast(next.message),
      () => toast("That didn't save. Try again in a moment."),
    )
  }

  return (
    <main className="home">
      <HomeHeader me={me} members={members} jar={jar} now={now} />

      {showInstallTip && (
        <div className="home-note home-note--sky">
          <strong>Keep Nest on your home screen</strong>
          <span>
            Tap the Share button, then <b>Add to Home Screen</b>. Nest then opens like an app and keeps you logged in.
          </span>
        </div>
      )}
      {modules.length === 0 && (
        <div className="home-note">
          <strong>Your nest is ready</strong>
          <span>
            {me.role === 'admin'
              ? "Nothing's switched on yet. Soon you'll switch on the first lists from Us."
              : `${admin?.display_name ?? 'The admin'} will switch on the first lists soon.`}
          </span>
        </div>
      )}

      <OurRoom
        api={api}
        jar={jar}
        modules={modules}
        birds={members.filter((m) => !m.disabled)}
        pinned={me.pinned_modules}
        now={now}
        onOpen={(key) => go({ name: 'module', key })}
        onTogglePin={pin}
        onPicture={(round) => go(gamesRoute(['sketchbook', round]))}
        onUs={() => go({ name: 'us' })}
      />
    </main>
  )
}

/** The time, kept up to date for the greeting and the window. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const tick = () => setNow(new Date())
    const timer = window.setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return now
}
