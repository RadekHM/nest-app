import { afterEach, describe, expect, test, vi } from 'vitest'
import { catchShare, readShared, SHARED_KEY, sharedText } from './share'
import { readLocal, writeLocal } from './storage'

const params = (p: Record<string, string>) => new URLSearchParams(p)

afterEach(() => {
  writeLocal(SHARED_KEY, null)
  writeLocal('nest.wishes.shelf', null)
})

describe('what was shared', () => {
  test('text with its link, as one line', () => {
    expect(sharedText(params({ shared_text: 'Check this out on Temu!\nhttps://temu.to/k/eabc' }))).toBe('Check this out on Temu! https://temu.to/k/eabc')
  })

  test('a link given apart from the text is added once', () => {
    expect(sharedText(params({ shared_text: 'Lisa sofa', shared_url: 'https://www.bohus.no/lisa' }))).toBe('Lisa sofa https://www.bohus.no/lisa')
    expect(sharedText(params({ shared_text: 'https://www.bohus.no/lisa', shared_url: 'https://www.bohus.no/lisa' }))).toBe('https://www.bohus.no/lisa')
  })

  test('the title only when the rest is just a link', () => {
    expect(sharedText(params({ shared_title: 'Lisa corner sofa', shared_url: 'https://www.bohus.no/lisa' }))).toBe('Lisa corner sofa https://www.bohus.no/lisa')
    expect(sharedText(params({ shared_title: 'Chrome', shared_text: 'Look https://x.no/a' }))).toBe('Look https://x.no/a')
  })

  test('nothing shared', () => {
    expect(sharedText(params({ shared_text: '  ' }))).toBeNull()
  })
})

describe('opening Nest from a share', () => {
  const open = (search: string) => {
    const replaceState = vi.fn()
    const caught = catchShare({ search, pathname: '/nest-app/' } as Location, { replaceState } as unknown as History)
    return { caught, replaceState }
  }

  test('a Temu link: kept for the Temu tab, and on to Wishes with a clean address', () => {
    const { caught, replaceState } = open('?shared_text=' + encodeURIComponent('Found on Temu https://temu.to/k/eabc'))
    expect(caught).toBe(true)
    expect(readShared()).toBe('Found on Temu https://temu.to/k/eabc')
    expect(readLocal('nest.wishes.shelf')).toBe('temu')
    expect(replaceState).toHaveBeenCalledWith(null, '', '/nest-app/#/m/wishlists')
  })

  test('another shop: not onto the Temu tab or a secret shelf', () => {
    writeLocal('nest.wishes.shelf', 'theirs')
    open('?shared_url=' + encodeURIComponent('https://www.bohus.no/lisa'))
    expect(readLocal('nest.wishes.shelf')).toBeNull()
    writeLocal('nest.wishes.shelf', 'gifts')
    open('?shared_url=' + encodeURIComponent('https://www.cos.com/scarf'))
    expect(readLocal('nest.wishes.shelf')).toBe('gifts')
  })

  test('an ordinary start does nothing', () => {
    const { caught, replaceState } = open('')
    expect(caught).toBe(false)
    expect(replaceState).not.toHaveBeenCalled()
    expect(readShared()).toBeNull()
  })
})
