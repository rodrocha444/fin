// src/utils/invoices.ts — Cálculo de saldo devedor de cartões de crédito por mês
import type {
  Account,
  Transaction,
  CardInvoiceSummary,
  CardFutureInvoiceMonth,
  CardInvoiceOverview,
} from '@/types'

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
 * Determina o mês de vencimento da fatura ('YYYY-MM') de uma transação de cartão.
 * Se o cartão possui `statementClosingDay` e a compra ocorreu após esse dia,
 * ela pertence à fatura do mês seguinte.
 */
export function getInvoiceDueMonth(
  txDate: Date | string,
  statementClosingDay?: number
): string {
  const d = txDate instanceof Date ? txDate : new Date(txDate)
  const y = d.getFullYear()
  const m = d.getMonth() + 1

  if (
    statementClosingDay &&
    statementClosingDay >= 1 &&
    statementClosingDay <= 31 &&
    d.getDate() > statementClosingDay
  ) {
    const next = new Date(y, m, 1)
    const ny = next.getFullYear()
    const nm = next.getMonth() + 1
    return `${ny}-${nm < 10 ? '0' : ''}${nm}`
  }

  return `${y}-${m < 10 ? '0' : ''}${m}`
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
    const isSource = tx.accountId === account.id
    const isTransferTarget = tx.transferAccountId === account.id && tx.type === 'transfer'
    if (!isSource && !isTransferTarget) continue

    if (isSource && tx.type === 'expense') {
      const dueMonth = getInvoiceDueMonth(tx.date, account.statementClosingDay)
      if (dueMonth < month) chargesBeforeM += tx.amount
      else if (dueMonth === month) chargesInM += tx.amount
    } else if (isSource && tx.type === 'income') {
      // Estorno / crédito na fatura
      const dueMonth = getInvoiceDueMonth(tx.date, account.statementClosingDay)
      if (dueMonth < month) chargesBeforeM -= tx.amount
      else if (dueMonth === month) chargesInM -= tx.amount
    } else if (isTransferTarget) {
      // Pagamento de fatura conta no mês em que foi efetivamente pago
      const payMonth = toMonthKeyLocal(tx.date)
      if (payMonth < month) paymentsBeforeM += tx.amount
      else if (payMonth === month) paymentsInM += tx.amount
    } else if (isSource && tx.type === 'transfer') {
      // Transferência saindo do cartão aumenta o saldo devedor da fatura
      const dueMonth = getInvoiceDueMonth(tx.date, account.statementClosingDay)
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

  const ccAccountMap = new Map<string, Account>()
  const statsMap = new Map<
    string,
    { chargesBeforeM: number; chargesInM: number; paymentsBeforeM: number; paymentsInM: number }
  >()
  for (const acc of ccAccounts) {
    ccAccountMap.set(acc.id!, acc)
    statsMap.set(acc.id!, { chargesBeforeM: 0, chargesInM: 0, paymentsBeforeM: 0, paymentsInM: 0 })
  }

  for (const tx of transactions) {
    const srcStats = tx.accountId ? statsMap.get(tx.accountId) : undefined
    const dstStats =
      tx.type === 'transfer' && tx.transferAccountId ? statsMap.get(tx.transferAccountId) : undefined
    if (!srcStats && !dstStats) continue

    const txMonth = toMonthKeyLocal(tx.date)
    if (txMonth > month) continue

    if (tx.type === 'expense') {
      if (srcStats) {
        const srcAcc = ccAccountMap.get(tx.accountId!)
        const dueMonth = getInvoiceDueMonth(tx.date, srcAcc?.statementClosingDay)
        if (dueMonth < month) srcStats.chargesBeforeM += tx.amount
        else if (dueMonth === month) srcStats.chargesInM += tx.amount
      }
    } else if (tx.type === 'income') {
      if (srcStats) {
        const srcAcc = ccAccountMap.get(tx.accountId!)
        const dueMonth = getInvoiceDueMonth(tx.date, srcAcc?.statementClosingDay)
        if (dueMonth < month) srcStats.chargesBeforeM -= tx.amount
        else if (dueMonth === month) srcStats.chargesInM -= tx.amount
      }
    } else if (tx.type === 'transfer') {
      if (dstStats) {
        if (txMonth < month) dstStats.paymentsBeforeM += tx.amount
        else dstStats.paymentsInM += tx.amount
      }
      if (srcStats && tx.accountId !== tx.transferAccountId) {
        const srcAcc = ccAccountMap.get(tx.accountId!)
        const dueMonth = getInvoiceDueMonth(tx.date, srcAcc?.statementClosingDay)
        if (dueMonth < month) srcStats.chargesBeforeM += tx.amount
        else if (dueMonth === month) srcStats.chargesInM += tx.amount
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

/**
 * Calcula a visão completa de faturas de um cartão de crédito:
 * fatura atual (`referenceMonth`) + detalhamento e total de faturas futuras (`month > referenceMonth`).
 */
export function computeCardInvoiceOverview(
  account: Account,
  transactions: Transaction[],
  referenceMonth: string
): CardInvoiceOverview {
  const current = computeCardInvoiceForMonth(account, transactions, referenceMonth)

  const futureMap = new Map<
    string,
    { charges: number; payments: number; itemKeys: Set<string> }
  >()

  let fallbackSeq = 0
  for (const tx of transactions) {
    const isSource = tx.accountId === account.id
    const isTransferTarget = tx.transferAccountId === account.id && tx.type === 'transfer'
    if (!isSource && !isTransferTarget) continue

    const txMonth = isTransferTarget
      ? toMonthKeyLocal(tx.date)
      : getInvoiceDueMonth(tx.date, account.statementClosingDay)
    if (txMonth <= referenceMonth) continue

    let bucket = futureMap.get(txMonth)
    if (!bucket) {
      bucket = { charges: 0, payments: 0, itemKeys: new Set<string>() }
      futureMap.set(txMonth, bucket)
    }

    const itemKey = tx.splitGroupId
      ? `split:${tx.splitGroupId}`
      : tx.id
      ? `tx:${tx.id}`
      : `anon:${fallbackSeq++}`

    if (isSource && tx.type === 'expense') {
      bucket.charges += tx.amount
      bucket.itemKeys.add(itemKey)
    } else if (isSource && tx.type === 'income') {
      bucket.charges -= tx.amount
      bucket.itemKeys.add(itemKey)
    } else if (isTransferTarget) {
      bucket.payments += tx.amount
    } else if (isSource && tx.type === 'transfer' && tx.transferAccountId !== account.id) {
      bucket.charges += tx.amount
      bucket.itemKeys.add(itemKey)
    }
  }

  const futureMonths: CardFutureInvoiceMonth[] = []
  let rawFutureNet = 0

  for (const m of Array.from(futureMap.keys()).sort()) {
    const entry = futureMap.get(m)!
    const charges = roundCurrency(entry.charges)
    const payments = roundCurrency(entry.payments)
    if (Math.abs(charges) < 0.005 && Math.abs(payments) < 0.005) continue

    const netAmount = Math.max(0, roundCurrency(charges - payments))
    rawFutureNet += charges - payments

    futureMonths.push({
      month: m,
      charges: Math.max(0, charges),
      payments,
      netAmount,
      itemCount: entry.itemKeys.size,
    })
  }

  return {
    referenceMonth,
    current,
    futureTotal: Math.max(0, roundCurrency(rawFutureNet)),
    futureMonths,
  }
}

/**
 * Calcula a visão de faturas (atual e futuras) de todos os cartões ativos.
 */
export function computeAllCardsInvoiceOverviews(
  accounts: Account[],
  transactions: Transaction[],
  referenceMonth: string
): Map<string, CardInvoiceOverview> {
  const result = new Map<string, CardInvoiceOverview>()
  for (const acc of accounts) {
    if (acc.type !== 'credit_card' || acc.isActive === false || !acc.id) continue
    result.set(acc.id, computeCardInvoiceOverview(acc, transactions, referenceMonth))
  }
  return result
}
