// src/i18n/types.d.ts — Tipagem estrita das chaves do react-i18next
import 'i18next'
import type { TranslationResources } from './locales/pt-BR'

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation'
    resources: {
      translation: TranslationResources
    }
  }
}
