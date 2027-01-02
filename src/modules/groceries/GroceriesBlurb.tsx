import { useToGet } from './useToGet'

/** The line in Everything: how many things are left to get. */
export function GroceriesBlurb() {
  const count = useToGet()
  if (count === null) return <>What we need from the shop</>
  if (count === 0) return <>Nothing to buy right now</>
  return <>{count === 1 ? '1 thing to get' : `${count} things to get`}</>
}
