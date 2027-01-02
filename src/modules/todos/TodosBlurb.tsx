import { todayBlurb } from '../../lib/todos'
import { useTodayCounts } from './useTodayCounts'

/** The line in Everything: "2 for today", "All done for today", "· 1 running late". */
export function TodosBlurb() {
  const counts = useTodayCounts()
  return <>{counts ? todayBlurb(counts) : 'Jobs around the house'}</>
}
