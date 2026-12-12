import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'

import { LanguageType } from '~/enums/appEnums'
import { toBcp47Lang } from '~/utils/lang'

const storageStore = new Map<string, string>()

vi.mock('webextension-polyfill', () => {
  const browser = {
    runtime: {
      id: 'test-extension-id',
      getURL: (path: string) => `chrome-extension://test-extension-id${path}`,
    },
    storage: {
      local: {
        get: async (key: string | string[]) => {
          if (Array.isArray(key))
            return Object.fromEntries(key.map(k => [k, storageStore.get(k)]))
          return { [key]: storageStore.get(key) }
        },
        set: async (items: Record<string, unknown>) => {
          for (const [k, v] of Object.entries(items))
            storageStore.set(k, v as string)
        },
        remove: async (key: string) => {
          storageStore.delete(key)
        },
      },
      onChanged: {
        addListener: vi.fn(),
      },
    },
  }
  return { default: browser, storage: browser.storage }
})

describe('toBcp47Lang', () => {
  it('maps Bewly language codes to BCP 47 lang tags', () => {
    expect(toBcp47Lang(LanguageType.English)).toBe('en')
    expect(toBcp47Lang(LanguageType.Mandarin_CN)).toBe('zh-CN')
    expect(toBcp47Lang(LanguageType.Mandarin_TW)).toBe('zh-TW')
    expect(toBcp47Lang(LanguageType.Cantonese)).toBe('zh-HK')
  })

  it('returns undefined before an initial language is resolved', () => {
    expect(toBcp47Lang('')).toBeUndefined()
    expect(toBcp47Lang(undefined)).toBeUndefined()
  })

  it('falls back to en for unknown language codes', () => {
    expect(toBcp47Lang('unknown')).toBe('en')
  })
})

describe('resolveBewlyFontFamily and setupFonts', () => {
  let scope: ReturnType<typeof effectScope> | null = null

  beforeEach(() => {
    vi.resetModules()
    storageStore.clear()
    document.documentElement.removeAttribute('lang')
    document.documentElement.style.cssText = ''
    document.documentElement.querySelectorAll('style').forEach(el => el.remove())
    vi.stubGlobal('location', new URL('https://www.bilibili.com/video/BV1xx411c7mD'))
  })

  afterEach(() => {
    scope?.stop()
    scope = null
    delete (document as { fonts?: unknown }).fonts
    document.documentElement.removeAttribute('lang')
    document.documentElement.style.cssText = ''
    document.documentElement.querySelectorAll('style').forEach(el => el.remove())
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('resolves --bew-font-family values for each customizeFont mode', async () => {
    const { resolveBewlyFontFamily } = await import('~/contentScripts/fonts')
    expect(resolveBewlyFontFamily('recommend', '')).toBe('var(--bew-fonts-recommend)')
    expect(resolveBewlyFontFamily('recommend-new', '')).toBe('var(--bew-fonts-recommend-new)')
    expect(resolveBewlyFontFamily('custom', 'Inter, sans-serif')).toBe('Inter, sans-serif')
    expect(resolveBewlyFontFamily('custom', '   ')).toBeUndefined()
    expect(resolveBewlyFontFamily('default', 'Inter')).toBeUndefined()
  })

  it('builds scoped danmaku font CSS with safe --bew-fonts-default fallback', async () => {
    const { buildDanmakuFontCSS } = await import('~/contentScripts/fonts')

    const overrideCSS = buildDanmakuFontCSS('override', '')
    expect(overrideCSS).toContain('.bewly-design :is(.bili-danmaku-x-dm, .bili-danmaku-x-dm-vip, .bili-danmaku-x-high-text, .bpx-player-adv-dm-wrap pre)')
    expect(overrideCSS).toContain('font-family: var(--bew-font-family, var(--bew-fonts-default)), var(--bew-fonts-default) !important;')

    const customCSS = buildDanmakuFontCSS('custom', 'Noto Sans')
    expect(customCSS).toContain('font-family: Noto Sans, var(--bew-fonts-default) !important;')

    const emptyCustomCSS = buildDanmakuFontCSS('custom', '   ')
    expect(emptyCustomCSS).toContain('font-family: var(--bew-fonts-default) !important;')
    expect(emptyCustomCSS).not.toContain('font-family: ,')

    expect(buildDanmakuFontCSS('default', 'Noto Sans')).toBeNull()
  })

  it('preloads CJKPunctuation-BewlyInternalResource for recommended fonts', async () => {
    const loadMock = vi.fn().mockResolvedValue([])
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { load: loadMock },
    })

    const { settings } = await import('~/logic')
    const { setupFonts } = await import('~/contentScripts/fonts')
    await settings.ready

    settings.value.customizeFont = 'recommend-new'
    scope = effectScope(true)
    scope.run(() => setupFonts())

    expect(loadMock).toHaveBeenCalledWith('1em "CJKPunctuation-BewlyInternalResource"', '·—')
  })

  it('never modifies or fights host <html lang>', async () => {
    document.documentElement.lang = 'zh-Hans'
    const { settings } = await import('~/logic')
    const { setupFonts } = await import('~/contentScripts/fonts')
    await settings.ready

    settings.value.language = LanguageType.English
    scope = effectScope(true)
    scope.run(() => setupFonts())
    await nextTick()

    expect(document.documentElement.lang).toBe('zh-Hans')

    settings.value.language = LanguageType.Mandarin_TW
    await nextTick()
    expect(document.documentElement.lang).toBe('zh-Hans')

    document.documentElement.lang = 'zh-CN'
    await Promise.resolve()
    expect(document.documentElement.lang).toBe('zh-CN')
  })

  it('scopes --bew-font-family on <html> to adaptToOtherPageStyles and non-live pages', async () => {
    const { settings } = await import('~/logic')
    const { setupFonts } = await import('~/contentScripts/fonts')
    await settings.ready

    settings.value.adaptToOtherPageStyles = true
    settings.value.customizeFont = 'recommend-new'
    scope = effectScope(true)
    scope.run(() => setupFonts())
    await nextTick()

    expect(document.documentElement.style.getPropertyValue('--bew-font-family')).toBe('var(--bew-fonts-recommend-new)')

    settings.value.adaptToOtherPageStyles = false
    await nextTick()
    expect(document.documentElement.style.getPropertyValue('--bew-font-family')).toBe('')

    settings.value.adaptToOtherPageStyles = true
    settings.value.customizeFont = 'default'
    await nextTick()
    expect(document.documentElement.style.getPropertyValue('--bew-font-family')).toBe('')
  })

  it('does not set --bew-font-family on <html> on live pages', async () => {
    vi.stubGlobal('location', new URL('https://live.bilibili.com/12345'))
    const { settings } = await import('~/logic')
    const { setupFonts } = await import('~/contentScripts/fonts')
    await settings.ready

    settings.value.adaptToOtherPageStyles = true
    settings.value.customizeFont = 'recommend-new'
    scope = effectScope(true)
    scope.run(() => setupFonts())
    await nextTick()

    expect(document.documentElement.style.getPropertyValue('--bew-font-family')).toBe('')
  })
})
