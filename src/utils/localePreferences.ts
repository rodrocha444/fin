// src/utils/localePreferences.ts — Preferências independentes de Idioma e Moeda (local + sync nuvem)
import { useSyncExternalStore } from 'react'
import { getDbClient } from '@/services/db'

export type AppLanguage = 'pt-BR' | 'en' | 'es'
export type AppCurrency = 'BRL' | 'USD' | 'EUR' | 'GBP' | 'CAD' | 'AUD' | 'CHF' | 'MXN' | 'ARS'

export interface LocalePreferencesSnapshot {
  language: AppLanguage
  currency: AppCurrency
}

export const LANGUAGE_STORAGE_KEY = 'fin_language'
export const CURRENCY_STORAGE_KEY = 'fin_currency'
export const LOCALE_PREFS_EVENT_KEY = 'fin_locale_preferences_changed'
const SYSTEM_LOCALE_PREFS_ID = 'system_locale_preferences'

export const SUPPORTED_LANGUAGES: readonly AppLanguage[] = ['pt-BR', 'en', 'es'] as const
export const SUPPORTED_CURRENCIES: readonly AppCurrency[] = [
  'BRL',
  'USD',
  'EUR',
  'GBP',
  'CAD',
  'AUD',
  'CHF',
  'MXN',
  'ARS',
] as const

export interface LanguageOption {
  code: AppLanguage
  label: string
  nativeLabel: string
}

export const LANGUAGE_OPTIONS: readonly LanguageOption[] = [
  { code: 'pt-BR', label: 'Português (Brasil)', nativeLabel: 'Português (Brasil)' },
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'es', label: 'Español', nativeLabel: 'Español' },
] as const

export interface CurrencyOption {
  code: AppCurrency
  symbol: string
  namePt: string
  nameEn: string
  nameEs: string
}

export const CURRENCY_OPTIONS: readonly CurrencyOption[] = [
  { code: 'BRL', symbol: 'R$', namePt: 'Real Brasileiro', nameEn: 'Brazilian Real', nameEs: 'Real brasileño' },
  { code: 'USD', symbol: '$', namePt: 'Dólar Americano', nameEn: 'US Dollar', nameEs: 'Dólar estadounidense' },
  { code: 'EUR', symbol: '€', namePt: 'Euro', nameEn: 'Euro', nameEs: 'Euro' },
  { code: 'GBP', symbol: '£', namePt: 'Libra Esterlina', nameEn: 'British Pound', nameEs: 'Libra esterlina' },
  { code: 'CAD', symbol: 'CA$', namePt: 'Dólar Canadense', nameEn: 'Canadian Dollar', nameEs: 'Dólar canadiense' },
  { code: 'AUD', symbol: 'A$', namePt: 'Dólar Australiano', nameEn: 'Australian Dollar', nameEs: 'Dólar australiano' },
  { code: 'CHF', symbol: 'CHF', namePt: 'Franco Suíço', nameEn: 'Swiss Franc', nameEs: 'Franco suizo' },
  { code: 'MXN', symbol: 'MX$', namePt: 'Peso Mexicano', nameEn: 'Mexican Peso', nameEs: 'Peso mexicano' },
  { code: 'ARS', symbol: 'ARS', namePt: 'Peso Argentino', nameEn: 'Argentine Peso', nameEs: 'Peso argentino' },
] as const

const listeners = new Set<() => void>()

function isValidLanguage(val: unknown): val is AppLanguage {
  return typeof val === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(val)
}

function isValidCurrency(val: unknown): val is AppCurrency {
  return typeof val === 'string' && (SUPPORTED_CURRENCIES as readonly string[]).includes(val)
}

function detectInitialLanguage(): AppLanguage {
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY)
      if (isValidLanguage(saved)) return saved
    } catch {
      // ignore
    }
    const navLang = (navigator.language || '').toLowerCase()
    if (navLang.startsWith('en')) return 'en'
    if (navLang.startsWith('es')) return 'es'
    if (navLang.startsWith('pt')) return 'pt-BR'
  }
  return 'pt-BR'
}

function detectInitialCurrency(): AppCurrency {
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem(CURRENCY_STORAGE_KEY)
      if (isValidCurrency(saved)) return saved
    } catch {
      // ignore
    }
  }
  // Mantém BRL como padrão para compatibilidade retroativa com contas existentes
  return 'BRL'
}

let cachedSnapshot: LocalePreferencesSnapshot = {
  language: detectInitialLanguage(),
  currency: detectInitialCurrency(),
}

function updateDocumentLang(lang: AppLanguage) {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang
    document.title =
      lang === 'en'
        ? 'Fin – Personal Finance'
        : lang === 'es'
          ? 'Fin – Finanzas Personales'
          : 'Fin – Gestão Financeira'
  }
}

updateDocumentLang(cachedSnapshot.language)

function emitPreferencesChanged() {
  listeners.forEach(l => l())
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LOCALE_PREFS_EVENT_KEY, { detail: cachedSnapshot }))
  }
}

async function getSystemLocalePrefsId(): Promise<string> {
  const client = getDbClient()
  if (!client) return SYSTEM_LOCALE_PREFS_ID
  try {
    const { data } = await client.auth.getSession()
    const uid = data.session?.user?.id
    return uid ? `${SYSTEM_LOCALE_PREFS_ID}_${uid}` : SYSTEM_LOCALE_PREFS_ID
  } catch {
    return SYSTEM_LOCALE_PREFS_ID
  }
}

async function persistRemoteLocalePreferences(snapshot: LocalePreferencesSnapshot): Promise<void> {
  const client = getDbClient()
  if (!client) return
  try {
    const targetId = await getSystemLocalePrefsId()
    await (client.from('payees') as any).upsert({
      id: targetId,
      name: JSON.stringify(snapshot),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
  } catch {
    // Silencioso em caso de falha de rede transitória
  }
}

export function getAppLanguage(): AppLanguage {
  return cachedSnapshot.language
}

export function getAppCurrency(): AppCurrency {
  return cachedSnapshot.currency
}

export function getLocalePreferencesSnapshot(): LocalePreferencesSnapshot {
  return cachedSnapshot
}

export function getIntlLocale(lang: AppLanguage = cachedSnapshot.language): string {
  return lang === 'en' ? 'en-US' : lang === 'es' ? 'es-419' : 'pt-BR'
}

export function setAppLanguage(language: AppLanguage, options?: { syncRemote?: boolean }): void {
  if (!isValidLanguage(language)) return
  if (cachedSnapshot.language === language) return

  cachedSnapshot = { ...cachedSnapshot, language }
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, language)
    } catch {
      // ignore
    }
  }
  updateDocumentLang(language)
  emitPreferencesChanged()

  if (options?.syncRemote !== false) {
    void persistRemoteLocalePreferences(cachedSnapshot)
  }
}

export function setAppCurrency(currency: AppCurrency, options?: { syncRemote?: boolean }): void {
  if (!isValidCurrency(currency)) return
  if (cachedSnapshot.currency === currency) return

  cachedSnapshot = { ...cachedSnapshot, currency }
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(CURRENCY_STORAGE_KEY, currency)
    } catch {
      // ignore
    }
  }
  emitPreferencesChanged()

  if (options?.syncRemote !== false) {
    void persistRemoteLocalePreferences(cachedSnapshot)
  }
}

export function applyRemoteLocalePreferences(raw: string | null | undefined): LocalePreferencesSnapshot {
  if (!raw) return cachedSnapshot
  try {
    const parsed = JSON.parse(raw) as Partial<LocalePreferencesSnapshot>
    const nextLang = isValidLanguage(parsed.language) ? parsed.language : cachedSnapshot.language
    const nextCurr = isValidCurrency(parsed.currency) ? parsed.currency : cachedSnapshot.currency
    if (nextLang !== cachedSnapshot.language || nextCurr !== cachedSnapshot.currency) {
      cachedSnapshot = { language: nextLang, currency: nextCurr }
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLang)
          localStorage.setItem(CURRENCY_STORAGE_KEY, nextCurr)
        } catch {
          // ignore
        }
      }
      updateDocumentLang(nextLang)
      emitPreferencesChanged()
    }
  } catch {
    // ignore malformed remote payload
  }
  return cachedSnapshot
}

export function subscribeLocalePreferences(listener: () => void): () => void {
  listeners.add(listener)
  if (typeof window === 'undefined') {
    return () => {
      listeners.delete(listener)
    }
  }
  const handleStorage = (e: StorageEvent) => {
    if (e.key === LANGUAGE_STORAGE_KEY || e.key === CURRENCY_STORAGE_KEY) {
      const nextLang = detectInitialLanguage()
      const nextCurr = detectInitialCurrency()
      if (nextLang !== cachedSnapshot.language || nextCurr !== cachedSnapshot.currency) {
        cachedSnapshot = { language: nextLang, currency: nextCurr }
        updateDocumentLang(nextLang)
        listener()
      }
    }
  }
  window.addEventListener('storage', handleStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', handleStorage)
  }
}

export function useLocalePreferences() {
  const snapshot = useSyncExternalStore(
    subscribeLocalePreferences,
    getLocalePreferencesSnapshot,
    getLocalePreferencesSnapshot
  )

  return {
    language: snapshot.language,
    currency: snapshot.currency,
    setLanguage: setAppLanguage,
    setCurrency: setAppCurrency,
  }
}
