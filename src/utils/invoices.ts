// src/utils/invoices.ts — Cálculo de saldo devedor de cartões de crédito por mês
import { isDateBeforeAccountingStart } from '@/utils/accountingPeriod'
import type { Account, Transaction, CardInvoiceSummary } from '@/types'

const roundCurrency = (v: number): number => {
  const r = Math.round(v * 100) / 100
  return Math.abs(r) < 0.005 ? 0 : r
}

function toMonthKeyLocal(date: Date | string): string {
  const d = date instanceof Date ? date : new Date(date)
  const y = d.getFullYear()
  const m = d.getMonth() + 1
  return `${y}-${m < 10 ? '0' : ''}${m}`
}

/**
 * Determina o mês efetivo ('YYYY-MM') de uma transação de cartão pela data da transação,
 * unificado com o cálculo de Relatórios e Orçamento no regime de caixa.
 */
export function getInvoiceDueMonth(txDate: Date | string): string {
  return toMonthKeyLocal(txDate)
}

/**
 * Calcula o resumo da fatura de um único cartão de crédito para o mês de vencimento `month` ('YYYY-MM').
 */
export function computeCardInvoiceForMonth(
  account: Account,
  transactions: Transaction[],
  month: string
): CardInvoiceSummary {
  const initialRaw = Number(account.initialBalance ?? 0)
  // Convenção: initialBalance positivo ou negativo em cartão representa dívida inicial
  const initialDebt = initialRaw > 0 ? initialRaw : Math.abs(initialRaw)

  let chargesBeforeM = 0
  let chargesInM = 0
  let paymentsBeforeM = 0
  let paymentsInM = 0

  for (const tx of transactions) {
    if (isDateBeforeAccountingStart(tx.date)) continue

    const isSource = tx.accountId === account.id
    const isTransferTarget = tx.transferAccountId === account.id && tx.type === 'transfer'
    if (!isSource && !isTransferTarget) continue

    if (isSource && tx.type === 'expense') {
      const dueMonth = getInvoiceDueMonth(tx.date)
      if (dueMonth < month) chargesBeforeM += tx.amount
      else if (dueMonth === month) chargesInM += tx.amount
    } else if (isSource && tx.type === 'income') {
      // Estorno / crédito na fatura
      const dueMonth = getInvoiceDueMonth(tx.date)
      if (dueMonth < month) chargesBeforeM -= tx.amount
      else if (dueMonth === month) chargesInM -= tx.amount
    } else if (isTransferTarget) {
      // Pagamento de fatura conta no mês em que foi efetivamente pago
      const payMonth = toMonthKeyLocal(tx.date)
      if (payMonth < month) paymentsBeforeM += tx.amount
      else if (payMonth === month) paymentsInM += tx.amount
    } else if (isSource && tx.type === 'transfer') {
      // Transferência saindo do cartão aumenta o saldo devedor da fatura
      const dueMonth = getInvoiceDueMonth(tx.date)
      if (dueMonth < month) chargesBeforeM += tx.amount
      else if (dueMonth === month) chargesInM += tx.amount
    }
  }

  const previousBalance = Math.max(0, roundCurrency(initialDebt + chargesBeforeM - paymentsBeforeM))
  const totalDebtUpToM = initialDebt + chargesBeforeM + chargesInM - paymentsBeforeM - paymentsInM
  const remainingDue = Math.max(0, roundCurrency(totalDebtUpToM))

  return {
    accountId: account.id!,
    accountName: account.name,
    accountColor: account.color,
    statementClosingDay: account.statementClosingDay,
    paymentDueDay: account.paymentDueDay,
    monthCharges: Math.max(0, roundCurrency(chargesInM)),
    monthPayments: roundCurrency(paymentsInM),
    remainingDue,
    previousBalance,
  }
}

/**
 * Calcula o resumo de faturas de todos os cartões ativos para o mês `month` em passada única O(N).
 */
export function computeAllCardsInvoicesForMonth(
  accounts: Account[],
  transactions: Transaction[],
  month: string
): CardInvoiceSummary[] {
  const ccAccounts = accounts.filter(
    a => a.type === 'credit_card' && a.isActive !== false && a.id
  )
  if (ccAccounts.length === 0) return []

  const statsMap = new Map<
    string,
    { chargesBeforeM: number; chargesInM: number; paymentsBeforeM: number; paymentsInM: number }
  >()
  for (const acc of ccAccounts) {
    statsMap.set(acc.id!, { chargesBeforeM: 0, chargesInM: 0, paymentsBeforeM: 0, paymentsInM: 0 })
  }

  for (const tx of transactions) {
    const srcStats = tx.accountId ? statsMap.get(tx.accountId) : undefined
    const dstStats =
      tx.type === 'transfer' && tx.transferAccountId ? statsMap.get(tx.transferAccountId) : undefined
    if (!srcStats && !dstStats) continue
    if (isDateBeforeAccountingStart(tx.date)) continue

    const txMonth = toMonthKeyLocal(tx.date)
    if (txMonth > month) continue

    if (tx.type === 'expense') {
      if (srcStats) {
        if (txMonth < month) srcStats.chargesBeforeM += tx.amount
        else srcStats.chargesInM += tx.amount
      }
    } else if (tx.type === 'income') {
      if (srcStats) {
        if (txMonth < month) srcStats.chargesBeforeM -= tx.amount
        else srcStats.chargesInM -= tx.amount
      }
    } else if (tx.type === 'transfer') {
      if (dstStats) {
        if (txMonth < month) dstStats.paymentsBeforeM += tx.amount
        else dstStats.paymentsInM += tx.amount
      }
      if (srcStats && tx.accountId !== tx.transferAccountId) {
        if (txMonth < month) srcStats.chargesBeforeM += tx.amount
        else srcStats.chargesInM += tx.amount
      }
    }
  }

  return ccAccounts.map(acc => {
    const initialRaw = Number(acc.initialBalance ?? 0)
    const initialDebt = initialRaw > 0 ? initialRaw : Math.abs(initialRaw)
    const s = statsMap.get(acc.id!)!

    const previousBalance = Math.max(0, roundCurrency(initialDebt + s.chargesBeforeM - s.paymentsBeforeM))
    const totalDebtUpToM = initialDebt + s.chargesBeforeM + s.chargesInM - s.paymentsBeforeM - s.paymentsInM
    const remainingDue = Math.max(0, roundCurrency(totalDebtUpToM))

    return {
      accountId: acc.id!,
      accountName: acc.name,
      accountColor: acc.color,
      statementClosingDay: acc.statementClosingDay,
      paymentDueDay: acc.paymentDueDay,
      monthCharges: Math.max(0, roundCurrency(s.chargesInM)),
      monthPayments: roundCurrency(s.paymentsInM),
      remainingDue,
      previousBalance,
    }
  })
}

/**
 * Soma total a pagar de todos os cartões ativos até o mês `month` (inclusive).
 */
export function computeTotalCCRemainingDue(
  accounts: Account[],
  transactions: Transaction[],
  month: string
): number {
  const invoices = computeAllCardsInvoicesForMonth(accounts, transactions, month)
  return roundCurrency(invoices.reduce((sum, inv) => sum + inv.remainingDue, 0))
}
