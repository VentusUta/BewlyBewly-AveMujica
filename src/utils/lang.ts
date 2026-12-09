import { LanguageType } from '~/enums/appEnums'

const HTML_LANG_MAP: Partial<Record<string, string>> = {
  [LanguageType.English]: 'en',
  [LanguageType.Mandarin_CN]: 'zh-CN',
  [LanguageType.Mandarin_TW]: 'zh-TW',
  [LanguageType.Cantonese]: 'zh-HK',
}

export function toBcp47Lang(language?: string): string | undefined {
  if (!language)
    return undefined
  return HTML_LANG_MAP[language] ?? 'en'
}
