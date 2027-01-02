import { useEffect, useState } from 'react'
import type { Api } from '../lib/api'
import { paint } from '../lib/doodle'
import { readJson } from '../lib/live-list'
import { writeLocal } from '../lib/storage'

const KEY = 'nest.pictures'
/** Sharp enough for the biggest frame on any phone. */
const SIZE = 256

/** A finished drawing never changes, so it's painted once and kept on this phone. */
export function usePictures(api: Api, rounds: string[]): Record<string, string> {
  const [pictures, setPictures] = useState<Record<string, string>>(() => readJson(KEY, {}))
  const wanted = [...new Set(rounds)].sort().join()

  useEffect(() => {
    let alive = true
    const had = readJson<Record<string, string>>(KEY, {})
    const all = wanted.split(',').filter(Boolean)
    if (all.every((r) => had[r])) return
    Promise.all(all.map(async (r) => [r, had[r] ?? (await picture(api, r))] as const)).then(
      (pairs) => {
        if (!alive) return
        // Only what hangs on the wall now is kept.
        const next = Object.fromEntries(pairs.filter(([, url]) => url))
        setPictures((p) => ({ ...p, ...next }))
        writeLocal(KEY, JSON.stringify(next))
      },
      () => {
        // No signal: the frame waits with its empty paper.
      },
    )
    return () => {
      alive = false
    }
  }, [api, wanted])

  return pictures
}

async function picture(api: Api, round: string): Promise<string> {
  const strokes = await api.doodleDrawing(round)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx || !strokes.length) return ''
  paint(ctx, strokes, SIZE)
  return canvas.toDataURL()
}
