// src/hooks/usePendingIssues.ts — Hook reativo para detecção de pendências com TanStack Query v5
import { useMemo } from 'react'
import {
  useTransactionsQuery,
  useCategoriesQuery,
  useCategoryGroupsQuery,
  useBudgetMonthsQuery,
  useAccountsQuery,
  useInstallmentGroupsQuery,
  useAccountingPeriodQuery,
} from '@/hooks/queries'
import { computePendingIssues } from '@/services/api/issues'
import { useAccountingStartDate } from '@/utils/accountingPeriod'
import type { PendingIssue } from '@/types'
import type { AccountingRegime } from '@/utils/accountingRegime'

export function usePendingIssues(
  month?: string,
  regime: AccountingRegime = 'cash'
): PendingIssue[] | undefined {
  const { data: accounts = [], isPending: p0 } = useAccountsQuery()
  const { data: transactions = [], isPending: p1 } = useTransactionsQuery()
  const { data: categories = [], isPending: p2 } = useCategoriesQuery()
  const { data: categoryGroups = [], isPending: p3 } = useCategoryGroupsQuery()
  const { data: budgetMonths = [], isPending: p4 } = useBudgetMonthsQuery()
  const { data: installmentGroups = [], isPending: p5 } = useInstallmentGroupsQuery()
  const { isPending: p6 } = useAccountingPeriodQuery()
  const accountingStartDate = useAccountingStartDate()
  const isPending = p0 || p1 || p2 || p3 || p4 || p5 || p6

  return useMemo(() => {
    if (isPending) return undefined
    void accountingStartDate
    return computePendingIssues(
      transactions,
      categories,
      categoryGroups,
      budgetMonths,
      accounts,
      month,
      regime,
      installmentGroups
    )
  }, [
    transactions,
    categories,
    categoryGroups,
    budgetMonths,
    accounts,
    month,
    regime,
    installmentGroups,
    accountingStartDate,
    isPending,
  ])
}
