import { BottomBar } from './components/BottomBar'
import { CoinPop } from './components/Coins'
import { enabledModules } from './lib/modules'
import { useReady } from './lib/nest-context'
import { useRoute } from './lib/route'
import { useToast } from './lib/toast-context'
import { useCoins } from './lib/useCoins'
import { usePushSync } from './lib/usePushSync'
import { TimerBell } from './modules/recipes/TimerBell'
import { Admin } from './screens/Admin'
import { All } from './screens/All'
import { Home } from './screens/Home'
import { ModuleScreen } from './screens/ModuleScreen'
import { Us } from './screens/Us'

/** The logged-in app: the current screen plus the bottom bar. */
export function Shell() {
  const { data, api, offline } = useReady()
  const toast = useToast()
  const [route, go] = useRoute()
  usePushSync(api, data.me.id)
  const { jar, pop } = useCoins(api, data.me.id)
  const on = enabledModules(data.modules)
  // The cooking screen shows its own timers.
  const cooking = route.name === 'module' && route.key === 'recipes' && route.sub?.[1] === 'cook'
  const pins = data.me.pinned_modules.map((key) => on.find((m) => m.key === key)).filter((m) => m !== undefined)

  return (
    <>
      {route.name === 'home' && <Home go={go} jar={jar} />}
      {route.name === 'all' && <All go={go} />}
      {route.name === 'us' && <Us go={go} />}
      {route.name === 'admin' && <Admin go={go} />}
      {route.name === 'module' && <ModuleScreen key={route.key} moduleKey={route.key} sub={route.sub ?? []} go={go} />}
      {offline && (
        <p className="offline-note rise" role="status">
          No signal. Showing what's saved on this phone.
        </p>
      )}
      {!cooking && <TimerBell />}
      {pop && <CoinPop key={pop.id} coins={pop.coins} />}
      <BottomBar
        route={route}
        pins={pins}
        go={go}
        onEmptyPin={() => {
          go({ name: on.length ? 'all' : 'home' })
          toast(on.length ? 'Pin something here with the pin buttons' : 'Pins arrive once a list is switched on')
        }}
      />
    </>
  )
}
