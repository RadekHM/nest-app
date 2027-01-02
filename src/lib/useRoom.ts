import { useCallback, useEffect, useRef, useState } from 'react'
import { FIRST_ROOM, rowOf, withPaper, withThing, type LivingRoom, type Point, type ThingRow } from '../room/living'
import type { Api, BuyAnswer } from './api'
import { oneAtATime } from './one-at-a-time'
import { readJson } from './live-list'
import { writeLocal } from './storage'

const ROOM_KEY = 'nest.room'

/**
 * Our living room, live from both phones and kept on this one for when
 * there's no signal. Moving and painting shows right away and is saved in the
 * order it was done; `onFail` hears when that didn't work.
 */
export function useRoom(api: Api, onFail: () => void) {
  const [living, setLiving] = useState<LivingRoom>(() => readJson<LivingRoom>(ROOM_KEY, FIRST_ROOM))
  const now = useRef(living)
  /** How many changes this phone made, and how many aren't saved yet. */
  const made = useRef(0)
  const waiting = useRef(0)
  const queue = useRef(Promise.resolve())

  const show = useCallback((next: LivingRoom) => {
    now.current = next
    setLiving(next)
    writeLocal(ROOM_KEY, JSON.stringify(next))
  }, [])

  const fetchRoom = useCallback(() => {
    const before = made.current
    return api.livingRoom().then(
      (fresh) => {
        // An answer from before my last change would undo it on screen.
        if (made.current === before && waiting.current === 0) show(fresh)
      },
      () => {
        // No signal: keep the room from last time.
      },
    )
  }, [api, show])

  useEffect(() => {
    void fetchRoom()
    const stop = api.subscribeRoom(oneAtATime(fetchRoom))
    const onShow = () => {
      if (document.visibilityState === 'visible') void fetchRoom()
    }
    document.addEventListener('visibilitychange', onShow)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [api, fetchRoom])

  /** Saves one thing after another, then shows what the database made of it. */
  const save = useCallback(
    <T,>(write: () => Promise<T>): Promise<T | undefined> => {
      made.current++
      waiting.current++
      const done = queue.current.then(write).catch(() => {
        onFail()
        return undefined
      })
      queue.current = done.then(() => {
        waiting.current--
        return waiting.current === 0 ? fetchRoom() : undefined
      })
      return done
    },
    [fetchRoom, onFail],
  )

  /** Moves, paints, puts out or puts away a thing. */
  const place = useCallback(
    (item: string, change: Partial<ThingRow>) => {
      const next = withThing(now.current, item, change)
      const row = rowOf(next, item)
      if (!row) return
      show(next)
      void save(() => api.placeThing(row))
    },
    [api, save, show],
  )

  /** Hangs a drawing from the Sketchbook in a frame. */
  const hang = useCallback(
    (item: string, round: string) => {
      show(withThing(now.current, item, { picture: round }))
      void save(() => api.hangPicture(item, round))
    },
    [api, save, show],
  )

  const paper = useCallback(
    (item: string, colour: string | null) => {
      show(withPaper(now.current, item, colour))
      void save(() => api.paperRoom(item, colour))
    },
    [api, save, show],
  )

  /** Undefined when it didn't go through. */
  const buy = useCallback(
    async (item: string, at: Point): Promise<BuyAnswer | undefined> => {
      const answer = await save(() => api.buyThing(item, at))
      // Waits for the new thing to be in the room.
      await queue.current
      return answer
    },
    [api, save],
  )

  const giveBack = useCallback(
    async (item: string) => {
      await save(() => api.returnThing(item))
      await queue.current
    },
    [api, save],
  )

  return { living, place, hang, paper, buy, giveBack }
}
