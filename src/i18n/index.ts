// src/i18n/index.ts — Configuração central do i18next + sincronia com localePreferences
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { getAppLanguage, subscribeLocalePreferences } from '@/utils/localePreferences'
import ptBR from './locales/pt-BR'
import en from './locales/en'
import es from './locales/es'

export const resources = {
  'pt-BR': { translation: ptBR },
  en: { translation: en },
  es: { translation: es },
} as const

void i18n.use(initReactI18next).init({
  resources,
  lng: getAppLanguage(),
  fallbackLng: 'pt-BR',
  supportedLngs: ['pt-BR', 'en', 'es'],
  interpolation: {
    escapeValue: false,
  },
  react: {
    useSuspense: false,
  },
})

// Mantém i18next e todos os componentes inscritos sincronizados quando idioma OU moeda muda
subscribeLocalePreferences(() => {
  const nextLang = getAppLanguage()
  if (i18n.language !== nextLang) {
    void i18n.changeLanguage(nextLang)
  } else {
    // Reemite languageChanged quando apenas a moeda muda para re-renderizar formatCurrency()
    i18n.emit('languageChanged', i18n.language)
  }
})

export default i18n
