// src/utils/format.ts
// ─────────────────────────────────────────────────────────────
// Utilitários de formatação para BRL e datas
// ─────────────────────────────────────────────────────────────

import { format, isToday, isValid, isYesterday } from 'date-fns'
import { ptBR } from 'date-fns/locale'

const BRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
})

/** Formata número como R$ 1.234,56 */
export function formatCurrency(value: number): string {
  if (!Number.isFinite(value) || Math.abs(value) < 0.005) {
    return BRL.format(0)
  }
  return BRL.format(value)
}

/** Formata Date como dd/MM/yyyy */
export function formatDate(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date
  if (!isValid(d)) return '—'
  return format(d, 'dd/MM/yyyy', { locale: ptBR })
}

/** Formata a hora como HH:mm */
export function formatTime(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date
  if (!isValid(d)) return ''
  return format(d, 'HH:mm', { locale: ptBR })
}

/** Formata cabeçalho de agrupamento por dia (ex: "Hoje · 28 de nov", "Sáb · 28 de nov") */
export function formatDayGroupLabel(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date
  if (!isValid(d)) return '—'
  const dayMonth = format(d, "dd 'de' MMM", { locale: ptBR })
  if (isToday(d)) return `Hoje · ${dayMonth}`
  if (isYesterday(d)) return `Ontem · ${dayMonth}`
  const weekday = format(d, 'EEE', { locale: ptBR })
  const capitalized = weekday.charAt(0).toUpperCase() + weekday.slice(1).replace(/\.$/, '')
  return `${capitalized} · ${dayMonth}`
}

/** Formata Date como 'ago 2025' */
export function formatMonthLabel(month: string): string {
  const [year, mon] = month.split('-').map(Number)
  const d = new Date(year, mon - 1)
  return format(d, "MMM yyyy", { locale: ptBR })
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
    once: 'Uma vez',
    weekly: 'Semanal',
    biweekly: 'Quinzenal',
    monthly: 'Mensal',
    yearly: 'Anual',
  }
  return map[freq] ?? freq
}

/** Tipo de conta → label legível */
export function accountTypeLabel(type: string): string {
  const map: Record<string, string> = {
    checking: 'Conta Corrente',
    credit_card: 'Cartão de Crédito',
    off_budget: 'Dívida / Investimento',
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

