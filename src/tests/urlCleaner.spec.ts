import { afterEach, expect, it, vi } from 'vitest'

import { initUrlCleaner } from '~/utils/urlCleaner'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  history.replaceState(null, '', '/')
})

it('preserves encoded query separators when cleaning the current URL', () => {
  vi.useFakeTimers()
  history.replaceState(null, '', '/?keyword=rock%26roll&spm_id_from=tracking')
  initUrlCleaner()
  window.dispatchEvent(new Event('load'))
  vi.advanceTimersByTime(300)

  const params = new URL(location.href).searchParams
  expect(params.get('keyword')).toBe('rock&roll')
  expect(params.has('spm_id_from')).toBe(false)
  expect(params.has('roll')).toBe(false)
})

it('preserves encoded query separators when copying a link', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { clipboard: { writeText } })
  document.documentElement.setAttribute('data-bewly-clean-url', 'true')
  // @ts-expect-error The injected page script is plain JavaScript.
  await import('../inject/index.js')

  await navigator.clipboard.writeText('https://search.bilibili.com/all?keyword=rock%26roll&spm_id_from=tracking')
  const params = new URL(writeText.mock.calls[0][0]).searchParams
  expect(params.get('keyword')).toBe('rock&roll')
  expect(params.has('spm_id_from')).toBe(false)
  expect(params.has('roll')).toBe(false)
})
