import { settings } from '~/logic'
import api from '~/utils/api'
import type { BiliTranslationLang, DescSegment } from '~/utils/biliTranslation'
import { applyTranslatedDesc, getBiliLocaleJson, getBiliLocaleParams, getTranslatedTitle, resolveBiliTranslation, rewriteBiliRequestUrl } from '~/utils/biliTranslation'
import { queryDomUntilFound } from '~/utils/main'
import { signWbiQuery } from '~/utils/wbi'
import { loadWbiMixinKey } from '~/utils/wbiKey'

function getBiliTranslationLang(): BiliTranslationLang | null {
  return resolveBiliTranslation(settings.value.biliTranslation)
}

export function getBiliTranslationParams() {
  return getBiliLocaleParams(getBiliTranslationLang())
}

let mixinKey: string | null = null

function translateVideoInfo(lang: BiliTranslationLang) {
  let currentBvid = ''
  let translated: { title: string, desc: DescSegment[] } | null = null
  let observer: MutationObserver | null = null

  const apply = () => {
    if (!translated)
      return
    const titleEl = document.querySelector<HTMLElement>('h1.video-title')
    if (titleEl) {
      if (titleEl.textContent !== translated.title) {
        titleEl.textContent = translated.title
        titleEl.title = translated.title
      }
      if (titleEl.lang !== lang)
        titleEl.lang = lang
    }
    const descContainer = document.querySelector('.basic-desc-info')
    if (descContainer)
      applyTranslatedDesc(descContainer, translated.desc, lang)
  }

  const load = async () => {
    const bvid = location.pathname.match(/\/video\/(BV[\dA-Z]{10})/i)?.[1]
    if (!bvid || bvid === currentBvid)
      return
    currentBvid = bvid
    translated = null
    observer?.disconnect()
    observer = null
    document.querySelector<HTMLElement>('h1.video-title')?.removeAttribute('lang')
    document.querySelector<HTMLElement>('.basic-desc-info')?.removeAttribute('lang')

    const key = await loadWbiMixinKey()
    if (!key)
      return
    const query = signWbiQuery({ 'bvid': bvid, 'x-bili-locale-json': getBiliLocaleJson(lang) }, key)
    const res = await api.video.getVideoInfoWbi(Object.fromEntries(new URLSearchParams(query))).catch(() => null)
    if (bvid !== currentBvid || res?.code !== 0 || res.data?.translate_status !== 'translated')
      return
    translated = {
      title: getTranslatedTitle(res.data),
      desc: res.data.desc_v2?.length ? res.data.desc_v2 : [{ raw_text: res.data.desc, type: 1 }],
    }

    const abort = new AbortController()
    setTimeout(() => abort.abort(), 15_000)
    const container = await queryDomUntilFound('.video-info-container', 200, abort)
    abort.abort()
    if (bvid !== currentBvid)
      return
    const descContainer = document.querySelector('.basic-desc-info')
    observer = new MutationObserver(apply)
    for (const el of [container, descContainer]) {
      if (el)
        observer.observe(el, { childList: true, subtree: true, characterData: true })
    }
    apply()
  }

  load()
  window.addEventListener('pushstate', () => setTimeout(load))
  window.addEventListener('popstate', load)
}

export function setupBiliTranslation() {
  const lang = getBiliTranslationLang()
  if (!lang)
    return
  loadWbiMixinKey().then((key) => {
    mixinKey = key
  })

  window.addEventListener('bewly:rewrite-bili-request', (event) => {
    const url = (event as CustomEvent).detail
    const rewrittenUrl = typeof url === 'string' ? rewriteBiliRequestUrl(url, lang, mixinKey) : null
    window.dispatchEvent(new CustomEvent('bewly:bili-request-rewritten', { detail: rewrittenUrl ?? '' }))
  })

  if (/\/video\/BV/i.test(location.pathname))
    translateVideoInfo(lang)
}
