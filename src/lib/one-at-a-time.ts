/**
 * Runs something now, and at most once more after that however often it's
 * asked for meanwhile. For refetching when a burst of live changes comes in.
 */
export function oneAtATime(run: () => Promise<unknown>): () => void {
  let running = false
  let again = false
  const go = () => {
    if (running) {
      again = true
      return
    }
    running = true
    const done = () => {
      running = false
      if (!again) return
      again = false
      go()
    }
    run().then(done, done)
  }
  return go
}
