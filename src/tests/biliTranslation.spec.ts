import { describe, expect, it } from 'vitest'

import { applyTranslatedDesc, canTranslateUserContent, DEFAULT_BILI_CONTENT_LANG, getBiliLocaleJson, getBiliLocaleParams, getTranslatedTitle, getTranslatedTitleLang, resolveBiliTranslation, rewriteBiliRequestUrl } from '~/utils/biliTranslation'
import { signWbiQuery } from '~/utils/wbi'

const MIXIN_KEY = 'ea1db124af3c7062474693fa704f4ff8'
const EN = '{"c_locale":{"language":"en"},"always_translate":true}'
const ZH_HANS = '{"c_locale":{"language":"zh","script":"Hans"},"always_translate":false}'
const ZH_HANT = '{"c_locale":{"language":"zh","script":"Hant"},"always_translate":true}'

describe('resolveBiliTranslation', () => {
  it('uses the chosen language', () => {
    expect(resolveBiliTranslation('original')).toBeNull()
    expect(resolveBiliTranslation('en')).toBe('en')
    expect(resolveBiliTranslation('zh-Hant')).toBe('zh-Hant')
  })

  it('treats an unsupported value as original', () => {
    expect(resolveBiliTranslation('auto')).toBeNull()
    expect(resolveBiliTranslation('ja')).toBeNull()
  })
})

describe('getBiliLocaleJson', () => {
  it('builds the locale bilibili expects', () => {
    expect(getBiliLocaleJson('en')).toBe(EN)
    expect(getBiliLocaleJson('zh-Hant')).toBe('{"c_locale":{"language":"zh","script":"Hant"},"always_translate":true}')
  })

  it('adds no parameter when not translating', () => {
    expect(getBiliLocaleParams(null)).toEqual({})
    expect(getBiliLocaleParams('en')).toEqual({ 'x-bili-locale-json': EN })
  })
})

describe('getTranslatedTitle', () => {
  it('prefers the translated title only when it was translated', () => {
    expect(getTranslatedTitle({ title: '字幕君交流场所', translate_status: 'translated', translated_title: 'Subtitle Team Communication Area' })).toBe('Subtitle Team Communication Area')
    expect(getTranslatedTitle({ title: '字幕君交流场所', translate_status: 'origin', translated_title: '' })).toBe('字幕君交流场所')
    expect(getTranslatedTitle({ title: '字幕君交流场所' })).toBe('字幕君交流场所')
  })
})

describe('getTranslatedTitleLang', () => {
  it('returns the translation language only when the title was actually translated', () => {
    expect(getTranslatedTitleLang({ title: '字幕君交流场所', translate_status: 'translated', translated_title: 'Subtitle Team Communication Area' }, 'en')).toBe('en')
    expect(getTranslatedTitleLang({ title: '字幕君交流场所', translate_status: 'translated', translated_title: '字幕君交流場所' }, 'zh-Hant')).toBe('zh-Hant')
    expect(getTranslatedTitleLang({ title: '字幕君交流场所', translate_status: 'translated', translated_title: 'Subtitle Team Communication Area' }, 'original')).toBe(DEFAULT_BILI_CONTENT_LANG)
  })

  it('falls back to zh-CN when the API returned an untranslated title', () => {
    expect(getTranslatedTitleLang({ title: '字幕君交流场所', translate_status: 'origin', translated_title: '' }, 'en')).toBe(DEFAULT_BILI_CONTENT_LANG)
    expect(getTranslatedTitleLang({ title: '字幕君交流场所', translate_status: 'translated', translated_title: '' }, 'en')).toBe(DEFAULT_BILI_CONTENT_LANG)
    expect(getTranslatedTitleLang({ title: '字幕君交流场所' }, 'zh-Hant')).toBe(DEFAULT_BILI_CONTENT_LANG)
  })
})

describe('rewriteBiliRequestUrl', () => {
  it('replaces the locale on danmaku requests and signs them again', () => {
    const query = signWbiQuery({ 'oid': '1', 'segment_index': '1', 'x-bili-locale-json': ZH_HANS }, MIXIN_KEY, 1000)
    const rewritten = new URL(rewriteBiliRequestUrl(`https://api.bilibili.com/x/v2/dm/wbi/web/seg.so?${query}`, 'en', MIXIN_KEY)!)
    expect(rewritten.pathname).toBe('/x/v2/dm/wbi/web/seg.so')
    expect(rewritten.searchParams.get('x-bili-locale-json')).toBe(EN)
    expect(rewritten.searchParams.get('w_rid')).not.toBe(new URLSearchParams(query).get('w_rid'))
  })

  it('signs comment requests so the signature covers the new locale', () => {
    const rewritten = rewriteBiliRequestUrl(`https://api.bilibili.com/x/v2/reply/wbi/main?oid=1&type=1&x-bili-locale-json=${encodeURIComponent(ZH_HANS)}&w_rid=x&wts=1`, 'en', MIXIN_KEY)!
    const params = new URL(rewritten).searchParams
    const wts = Number(params.get('wts'))
    params.delete('w_rid')
    params.delete('wts')
    expect(new URL(rewritten).search.slice(1)).toBe(signWbiQuery(params, MIXIN_KEY, wts * 1000))
  })

  it('rewrites unsigned reply requests without a key', () => {
    const rewritten = rewriteBiliRequestUrl('https://api.bilibili.com/x/v2/reply/reply?oid=1&root=2', 'en', null)
    expect(new URL(rewritten!).searchParams.get('x-bili-locale-json')).toBe(EN)
  })

  it.each([
    ['en', EN],
    ['zh-Hant', ZH_HANT],
  ] as const)('rewrites the comment box hints for %s', (lang, locale) => {
    const rewritten = rewriteBiliRequestUrl(`https://api.bilibili.com/x/v2/reply/subject/description?oid=1&type=1&x-bili-locale-json=${encodeURIComponent(ZH_HANS)}`, lang, null)
    expect(new URL(rewritten!).searchParams.get('x-bili-locale-json')).toBe(locale)
  })

  it('leaves comments and danmaku alone for Traditional Chinese', () => {
    expect(rewriteBiliRequestUrl('https://api.bilibili.com/x/v2/reply/reply?oid=1&root=2', 'zh-Hant', null)).toBeNull()
    expect(rewriteBiliRequestUrl('https://api.bilibili.com/x/v2/dm/wbi/web/seg.so?oid=1', 'zh-Hant', MIXIN_KEY)).toBeNull()
  })

  it.each([
    ['a signed request without a key', `https://api.bilibili.com/x/v2/reply/wbi/main?oid=1`, null],
    ['a request already in the language', `https://api.bilibili.com/x/v2/reply/reply?x-bili-locale-json=${encodeURIComponent(EN)}`, MIXIN_KEY],
    ['an unrelated request', 'https://api.bilibili.com/x/v2/reply/action?oid=1', MIXIN_KEY],
    ['another host', 'https://example.com/x/v2/reply/reply', MIXIN_KEY],
    ['an invalid url', 'not a url', MIXIN_KEY],
  ])('leaves %s as is', (_, url, key) => {
    expect(rewriteBiliRequestUrl(url, 'en', key)).toBeNull()
  })
})

describe('canTranslateUserContent', () => {
  it('skips comments and danmaku for Traditional Chinese', () => {
    expect(canTranslateUserContent('en')).toBe(true)
    expect(canTranslateUserContent('zh-Hant')).toBe(false)
  })
})

describe('applyTranslatedDesc', () => {
  const render = () => {
    const container = document.createElement('div')
    container.className = 'basic-desc-info'
    container.innerHTML = '<span class="desc-info-text">来自</span><a class="mention-user" href="//space.bilibili.com/2">@碧诗 </a><span class="desc-info-text"> 的<a href="//www.bilibili.com/video/BV1xx411c7mD/">BV1xx411c7mD</a>（字幕君交流场所）</span>'
    return container
  }
  const segments = [
    { raw_text: 'From', type: 1 },
    { raw_text: 'bishi', type: 2 },
    { raw_text: ' BV1xx411c7mD (Subtitle Team Communication Area), see https://example.com/a?b=1，好', type: 1 },
  ]

  it('replaces the text segments, sets lang when given, and keeps mentions as they are', () => {
    const container = render()
    applyTranslatedDesc(container, segments, 'en')
    const [first, mention, last] = [...container.children]
    expect(first.textContent).toBe('From')
    expect(mention.textContent).toBe('@碧诗 ')
    expect(mention.getAttribute('href')).toBe('//space.bilibili.com/2')
    expect(last.textContent).toBe(segments[2].raw_text)
    expect([...last.querySelectorAll('a')].map(a => a.getAttribute('href'))).toEqual(['//www.bilibili.com/video/BV1xx411c7mD/', 'https://example.com/a?b=1'])
    expect(container.getAttribute('lang')).toBe('en')
  })

  it('does nothing more when applied again', () => {
    const container = render()
    applyTranslatedDesc(container, segments, 'en')
    const html = container.innerHTML
    applyTranslatedDesc(container, segments, 'en')
    expect(container.innerHTML).toBe(html)
    expect(container.getAttribute('lang')).toBe('en')
  })

  it.each([
    ['fewer segments', segments.slice(0, 2)],
    ['a text segment where a mention is', [segments[0], { raw_text: 'x', type: 1 }, segments[2]]],
  ])('keeps the original and leaves lang unset when given %s', (_, mismatched) => {
    const container = render()
    const html = container.innerHTML
    applyTranslatedDesc(container, mismatched, 'en')
    expect(container.innerHTML).toBe(html)
    expect(container.hasAttribute('lang')).toBe(false)
  })
})
