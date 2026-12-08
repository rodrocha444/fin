// src/utils/format.ts
// ─────────────────────────────────────────────────────────────
// Utilitários de formatação dinâmica por idioma e moeda
// ─────────────────────────────────────────────────────────────

import { format, isToday, isValid, isYesterday } from 'date-fns'
import { enUS, es, ptBR } from 'date-fns/locale'
import i18n from '@/i18n'
import { getAppCurrency, getAppLanguage, getIntlLocale } from '@/utils/localePreferences'

const currencyFormatterCache = new Map<string, Intl.NumberFormat>()
const compactCurrencyFormatterCache = new Map<string, Intl.NumberFormat>()

function getCurrencyFormatter(): Intl.NumberFormat {
  const intlLocale = getIntlLocale()
  const currency = getAppCurrency()
  const cacheKey = `${intlLocale}:${currency}`
  let formatter = currencyFormatterCache.get(cacheKey)
  if (!formatter) {
    formatter = new Intl.NumberFormat(intlLocale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
    currencyFormatterCache.set(cacheKey, formatter)
  }
  return formatter
}

function getCompactCurrencyFormatter(): Intl.NumberFormat {
  const intlLocale = getIntlLocale()
  const currency = getAppCurrency()
  const cacheKey = `${intlLocale}:${currency}`
  let formatter = compactCurrencyFormatterCache.get(cacheKey)
  if (!formatter) {
    formatter = new Intl.NumberFormat(intlLocale, {
      style: 'currency',
      currency,
      notation: 'compact',
      maximumFractionDigits: 1,
    })
    compactCurrencyFormatterCache.set(cacheKey, formatter)
  }
  return formatter
}

export function getDateFnsLocale() {
  const lang = getAppLanguage()
  return lang === 'en' ? enUS : lang === 'es' ? es : ptBR
}

/** Separador decimal do idioma ativo (',' em pt-BR, '.' em en) */
export function getDecimalSeparator(): ',' | '.' {
  const lang = getAppLanguage()
  return lang === 'en' || lang === 'es' ? '.' : ','
}

/** Formata número na moeda e locale configurados pelo usuário */
export function formatCurrency(value: number): string {
  const formatter = getCurrencyFormatter()
  if (!Number.isFinite(value) || Math.abs(value) < 0.005) {
    return formatter.format(0)
  }
  return formatter.format(value)
}

/** Formata valor monetário de forma compacta para eixos de gráficos (ex: R$ 1,5 mil / $1.5K) */
export function formatCompactCurrency(value: number): string {
  const formatter = getCompactCurrencyFormatter()
  if (!Number.isFinite(value) || Math.abs(value) < 0.5) {
    return formatter.format(0)
  }
  return formatter.format(value)
}

/** Formata Date como dd/MM/yyyy (pt-BR) ou MM/dd/yyyy (en) */
export function formatDate(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date
  if (!isValid(d)) return '—'
  const pattern = getAppLanguage() === 'en' ? 'MM/dd/yyyy' : 'dd/MM/yyyy'
  return format(d, pattern, { locale: getDateFnsLocale() })
}

/** Formata YYYY-MM-DD sem deslocamento de fuso UTC */
export function formatYmd(ymd: string): string {
  const parts = ymd.split('-').map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) return ymd
  return formatDate(new Date(parts[0], parts[1] - 1, parts[2]))
}

/** Formata Date com data e hora no locale ativo */
export function formatDateTime(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date
  if (!isValid(d)) return '—'
  const pattern = getAppLanguage() === 'en' ? 'MM/dd/yyyy HH:mm' : 'dd/MM/yyyy HH:mm'
  return format(d, pattern, { locale: getDateFnsLocale() })
}

/** Formata a hora como HH:mm */
export function formatTime(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date
  if (!isValid(d)) return ''
  return format(d, 'HH:mm', { locale: getDateFnsLocale() })
}

/** Formata cabeçalho de agrupamento por dia (ex: "Hoje · 28 de nov" / "Today · Nov 28") */
export function formatDayGroupLabel(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date
  if (!isValid(d)) return '—'
  const lang = getAppLanguage()
  const locale = getDateFnsLocale()
  const dayMonth = lang === 'en'
    ? format(d, 'MMM dd', { locale })
    : format(d, "dd 'de' MMM", { locale })

  if (isToday(d)) return `${i18n.t('common.dates.today')} · ${dayMonth}`
  if (isYesterday(d)) return `${i18n.t('common.dates.yesterday')} · ${dayMonth}`
  const weekday = format(d, 'EEE', { locale })
  const capitalized = weekday.charAt(0).toUpperCase() + weekday.slice(1).replace(/\.$/, '')
  return `${capitalized} · ${dayMonth}`
}

/** Formata 'YYYY-MM' como 'ago 2025' (pt-BR) ou 'Aug 2025' (en) */
export function formatMonthLabel(month: string): string {
  const [year, mon] = month.split('-').map(Number)
  const d = new Date(year, mon - 1)
  return format(d, 'MMM yyyy', { locale: getDateFnsLocale() })
}

/** Formata 'YYYY-MM' como 'ago' (pt-BR) ou 'Aug' (en) */
export function formatMonthShort(month: string): string {
  const [year, mon] = month.split('-').map(Number)
  const d = new Date(year, mon - 1)
  return format(d, 'MMM', { locale: getDateFnsLocale() }).replace(/\.$/, '')
}

/** Retorna 'YYYY-MM' do mês atual */
export function currentMonth(): string {
  return format(new Date(), 'yyyy-MM')
}

/** Avança ou retrocede um mês a partir de 'YYYY-MM' */
export function shiftMonth(month: string, delta: number): string {
  const [year, mon] = month.split('-').map(Number)
  const d = new Date(year, mon - 1 + delta)
  return format(d, 'yyyy-MM')
}

/** Frequência agendamento → label legível */
export function frequencyLabel(freq: string): string {
  const map: Record<string, string> = {
    once: i18n.t('common.frequencies.once'),
    weekly: i18n.t('common.frequencies.weekly'),
    biweekly: i18n.t('common.frequencies.biweekly'),
    monthly: i18n.t('common.frequencies.monthly'),
    yearly: i18n.t('common.frequencies.yearly'),
  }
  return map[freq] ?? freq
}

/** Tipo de conta → label legível */
export function accountTypeLabel(type: string): string {
  const map: Record<string, string> = {
    checking: i18n.t('common.accountTypes.checking'),
    credit_card: i18n.t('common.accountTypes.credit_card'),
    off_budget: i18n.t('common.accountTypes.off_budget'),
    debt: i18n.t('common.accountTypes.debt'),
  }
  return map[type] ?? type
}

/** Verifica se a categoria representa saldos iniciais (ajustes de saldo inicial de contas) */
export function isInitialSetupCategory(categoryName?: string, groupName?: string): boolean {
  if (!categoryName && !groupName) return false
  const normCat = (categoryName || '').trim().toLowerCase()
  const normGrp = (groupName || '').trim().toLowerCase()

  const keywords = [
    'saldos iniciais',
    'saldo inicial',
    'ajustes de saldo',
    'ajuste de saldo',
    'initial balances',
    'initial balance',
    'starting balance',
    'starting balances',
    'balance adjustments',
    'balance adjustment',
    'saldos iniciales',
    'ajustes de saldo',
  ]

  return (
    keywords.some(kw => normCat === kw || normCat.includes(kw)) ||
    keywords.some(kw => normGrp === kw || normGrp.includes(kw))
  )
}

/**
 * Ordenação universal e consistente para transações:
 * 1º Critério: Data contábil/efetiva da transação (decrescente, mais recente primeiro)
 * 2º Critério: Data/hora de cadastro/criação (decrescente para desempate no mesmo dia)
 * 3º Critério: ID estável
 */
export function compareTransactionsByDate(
  a: { date: Date | string; createdAt?: Date | string; id?: string },
  b: { date: Date | string; createdAt?: Date | string; id?: string }
): number {
  const dateB = new Date(b.date).getTime()
  const dateA = new Date(a.date).getTime()
  if (dateB !== dateA) return dateB - dateA

  const createB = b.createdAt ? new Date(b.createdAt).getTime() : dateB
  const createA = a.createdAt ? new Date(a.createdAt).getTime() : dateA
  if (createB !== createA) return createB - createA

  return (b.id ?? '').localeCompare(a.id ?? '')
}
