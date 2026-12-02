// src/hooks/useTransactions.ts — Hooks reativos para transações e compras com TanStack Query v5
import { useMemo } from 'react'
import {
  useTransactionsQuery,
  useAccountsQuery,
  useInstallmentGroupsQuery,
} from '@/hooks/queries'
import { compareTransactionsByDate } from '@/utils/format'
import { buildGroupPurchaseMonthMap, type AccountingRegime } from '@/utils/accountingRegime'
import { toMonthKey, getExpenseEffectiveMonth } from '@/services/api/budget'
import type { Transaction } from '@/types'

export interface CreditCardPurchase {
  id: string
  accountId: string
  transferAccountId?: string
  groupId?: string
  transactionId?: string
  splitGroupId?: string
  isSplit?: boolean
  payee: string
  date: Date
  createdAt?: Date
  amount: number
  installmentCount?: number
  installmentAmount?: number
  categoryId?: string
  notes?: string
  type: 'expense' | 'income' | 'transfer'
  isInstallment: boolean
}

/**
 * Consolida transações divididas (split) para exibição como uma única transação pai no extrato/histórico
 */
export function consolidateSplitTransactions(txs: Transaction[]): Transaction[] {
  const result: Transaction[] = []
  const seenSplitGroupIds = new Set<string>()

  for (const tx of txs) {
    if (!tx.splitGroupId) {
      result.push(tx)
      continue
    }

    if (seenSplitGroupIds.has(tx.splitGroupId)) {
      continue
    }
    seenSplitGroupIds.add(tx.splitGroupId)

    const groupTxs = txs.filter(t => t.splitGroupId === tx.splitGroupId)
    const totalAmount = groupTxs.reduce((sum, t) => sum + t.amount, 0)
    const first = groupTxs[0]

    result.push({
      ...first,
      amount: totalAmount,
      categoryId: undefined, // Transação pai de múltiplas categorias
    })
  }

  return result
}

/** Transações de uma conta (todas ordenadas por createdAt/date desc, com rateios consolidados) */
export function useAccountTransactions(accountId: string | undefined): Transaction[] | undefined {
  const { data: transactions = [], isLoading } = useTransactionsQuery()

  return useMemo(() => {
    if (isLoading && transactions.length === 0) return undefined
    if (!accountId) return []

    const filtered = transactions.filter(
      t => t.accountId === accountId || (t.transferAccountId === accountId && t.type === 'transfer')
    )

    const consolidated = consolidateSplitTransactions(filtered)

    return consolidated.sort(compareTransactionsByDate)
  }, [transactions, accountId, isLoading])
}

/** Transações de uma conta (com rateios consolidados) e offset de saldo futuro compatível */
export function useAccountTransactionsWithScheduled(accountId: string | undefined): {
  transactions: Transaction[]
  futureOffset: number
} | undefined {
  const txs = useAccountTransactions(accountId)

  return useMemo(() => {
    if (!txs) return undefined
    return { transactions: txs, futureOffset: 0 }
  }, [txs])
}

/** Transações de uma categoria em um mês específico (não consolida para exibir a fatia exata da categoria) */
export function useCategoryMonthTransactions(
  categoryId: string | undefined,
  month: string,
  regime: AccountingRegime = 'cash',
  isIncome?: boolean
): Transaction[] | undefined {
  const { data: transactions = [], isLoading: l1 } = useTransactionsQuery()
  const { data: installmentGroups = [], isLoading: l2 } = useInstallmentGroupsQuery()
  const { data: accounts = [], isLoading: l3 } = useAccountsQuery()
  const isLoading = l1 || l2 || l3

  return useMemo(() => {
    if (isLoading && transactions.length === 0) return undefined
    if (!categoryId) return []

    const accountMap = new Map(accounts.map(a => [a.id!, a]))
    const groupMonthMap =
      regime === 'accrual'
        ? buildGroupPurchaseMonthMap(transactions, installmentGroups)
        : undefined

    return transactions
      .filter(t => {
        if (t.categoryId !== categoryId) return false

        let matchesExpense = false
        let matchesIncome = false

        if (t.type === 'expense') {
          const acc = t.accountId ? accountMap.get(t.accountId) : undefined
          matchesExpense = acc?.type !== 'off_budget'
        } else if (t.type === 'income') {
          const acc = t.accountId ? accountMap.get(t.accountId) : undefined
          matchesIncome = acc?.type !== 'off_budget'
        } else if (t.type === 'transfer') {
          const fromAcc = t.accountId ? accountMap.get(t.accountId) : undefined
          const toAcc = t.transferAccountId ? accountMap.get(t.transferAccountId) : undefined
          matchesExpense = fromAcc?.type !== 'off_budget' && toAcc?.type === 'off_budget'
          matchesIncome = fromAcc?.type === 'off_budget' && toAcc?.type !== 'off_budget'
        }

        if (isIncome === true) {
          if (!matchesIncome) return false
          return toMonthKey(t.date) === month
        }

        if (isIncome === false) {
          if (!matchesExpense) return false
          return getExpenseEffectiveMonth(t, regime, groupMonthMap, accountMap) === month
        }

        if (matchesExpense) {
          return getExpenseEffectiveMonth(t, regime, groupMonthMap, accountMap) === month
        }
        if (matchesIncome) {
          return toMonthKey(t.date) === month
        }
        return false
      })
      .sort(compareTransactionsByDate)
  }, [transactions, installmentGroups, accounts, categoryId, month, regime, isIncome, isLoading])
}

/** Transações de um mês (YYYY-MM), consolidando rateios para o extrato */
export function useMonthTransactions(month: string): Transaction[] | undefined {
  const { data: transactions = [], isLoading } = useTransactionsQuery()

  return useMemo(() => {
    if (isLoading && transactions.length === 0) return undefined

    const [year, monthNum] = month.split('-').map(Number)
    const startDate = new Date(year, monthNum - 1, 1).getTime()
    const endDate = new Date(year, monthNum, 0, 23, 59, 59, 999).getTime()

    const txs = transactions.filter(t => {
      const tTime = new Date(t.date).getTime()
      return tTime >= startDate && tTime <= endDate
    })

    const consolidatedTxs = consolidateSplitTransactions(txs)
    return consolidatedTxs.sort(compareTransactionsByDate)
  }, [transactions, month, isLoading])
}

/** Resumo (income / expense) de um mês */
export function useMonthSummary(month: string): { income: number; expense: number; net: number } | undefined {
  const txs = useMonthTransactions(month)

  return useMemo(() => {
    if (!txs) return undefined
    let income = 0
    let expense = 0

    for (const tx of txs) {
      if (tx.type === 'income') income += tx.amount
      else if (tx.type === 'expense') expense += tx.amount
    }

    return {
      income,
      expense,
      net: income - expense,
    }
  }, [txs])
}

/** Histórico consolidado de compras para conta do tipo Cartão de Crédito */
export function useCreditCardPurchases(accountId: string | undefined): CreditCardPurchase[] | undefined {
  const { data: transactions = [], isLoading: l1 } = useTransactionsQuery()
  const { data: installmentGroups = [], isLoading: l2 } = useInstallmentGroupsQuery()
  const { data: accounts = [], isLoading: l3 } = useAccountsQuery()
  const isLoading = l1 || l2 || l3

  return useMemo(() => {
    if (isLoading && transactions.length === 0) return undefined
    if (!accountId) return []

    const accountMap = new Map(accounts.map(a => [a.id!, a]))

    const allTxs = transactions.filter(
      t => t.accountId === accountId || (t.transferAccountId === accountId && t.type === 'transfer')
    )
    const allGroups = installmentGroups.filter(g => g.accountId === accountId)

    const groupMap = new Map(allGroups.map(g => [g.id!, g]))
    const seenGroupIds = new Set<string>()
    const seenSplitGroupIds = new Set<string>()
    const purchases: CreditCardPurchase[] = []

    for (const tx of allTxs) {
      if (tx.transferAccountId === accountId && tx.type === 'transfer') {
        const fromAcc = accountMap.get(tx.accountId)?.name || 'Conta'
        purchases.push({
          id: `tx-${tx.id}`,
          accountId: tx.accountId,
          transferAccountId: tx.transferAccountId,
          transactionId: tx.id,
          payee: tx.payee || `Transferência de ${fromAcc}`,
          date: tx.date,
          createdAt: tx.createdAt,
          amount: tx.amount,
          categoryId: tx.categoryId,
          notes: tx.notes,
          type: 'transfer',
          isInstallment: false,
        })
      } else if (tx.installmentGroupId) {
        if (seenGroupIds.has(tx.installmentGroupId)) continue
        seenGroupIds.add(tx.installmentGroupId)

        const group = groupMap.get(tx.installmentGroupId)
        const cleanPayee = (group?.description || tx.payee).replace(/\s*\(\d+\/\d+\)$/, '').trim()

        const groupTxs = allTxs.filter(t => t.installmentGroupId === tx.installmentGroupId)
        const sortedGroupTxs = [...groupTxs].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
        const earliestDate = group?.startDate || (sortedGroupTxs.length > 0 ? sortedGroupTxs[0].date : tx.date)
        const totalAmount = group?.totalAmount || groupTxs.reduce((sum, t) => sum + t.amount, 0)
        const count = group?.installmentCount || tx.installmentTotal || groupTxs.length
        const instAmount = group?.installmentAmount || (count > 0 ? totalAmount / count : totalAmount)
        const isGroupSplit = groupTxs.some(t => !!t.splitGroupId) || (!group?.categoryId && groupTxs.length > count)

        purchases.push({
          id: `group-${tx.installmentGroupId}`,
          accountId: tx.accountId,
          groupId: tx.installmentGroupId,
          payee: cleanPayee,
          date: earliestDate,
          createdAt: tx.createdAt,
          amount: totalAmount,
          installmentCount: count,
          installmentAmount: instAmount,
          categoryId: isGroupSplit ? undefined : (group?.categoryId || tx.categoryId),
          notes: group?.description || tx.notes?.replace(/\s*\(\d+\/\d+\)$/, ''),
          type: 'expense',
          isInstallment: true,
          isSplit: isGroupSplit,
        })
      } else if (tx.splitGroupId) {
        if (seenSplitGroupIds.has(tx.splitGroupId)) continue
        seenSplitGroupIds.add(tx.splitGroupId)

        const splitTxs = allTxs.filter(t => t.splitGroupId === tx.splitGroupId)
        const totalAmount = splitTxs.reduce((sum, t) => sum + t.amount, 0)

        purchases.push({
          id: `split-${tx.splitGroupId}`,
          accountId: tx.accountId,
          transferAccountId: tx.transferAccountId,
          transactionId: tx.id,
          splitGroupId: tx.splitGroupId,
          payee: tx.payee,
          date: tx.date,
          createdAt: tx.createdAt,
          amount: totalAmount,
          categoryId: undefined,
          notes: tx.notes,
          type: tx.type,
          isInstallment: false,
        })
      } else {
        purchases.push({
          id: `tx-${tx.id}`,
          accountId: tx.accountId,
          transferAccountId: tx.transferAccountId,
          transactionId: tx.id,
          payee: tx.payee,
          date: tx.date,
          createdAt: tx.createdAt,
          amount: tx.amount,
          categoryId: tx.categoryId,
          notes: tx.notes,
          type: tx.type,
          isInstallment: false,
        })
      }
    }

    purchases.sort(compareTransactionsByDate)

    return purchases
  }, [transactions, installmentGroups, accounts, accountId, isLoading])
}
