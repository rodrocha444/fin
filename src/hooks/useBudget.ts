// src/hooks/useBudget.ts — Hooks reativos para orçamento mensal com TanStack Query v5
import { useMemo } from 'react'
import {
  useAccountsQuery,
  useCategoryGroupsQuery,
  useCategoriesQuery,
  useBudgetMonthsQuery,
  useTransactionsQuery,
  useInstallmentGroupsQuery,
  useAccountingPeriodQuery,
} from '@/hooks/queries'
import {
  calculateBudgetRows,
  calculateIncomeBudgetRows,
  calculateBudgetSummary,
} from '@/services/api/budget'
import { useAccountingStartDate } from '@/utils/accountingPeriod'
import type { AccountingRegime } from '@/utils/accountingRegime'
import type {
  GroupBudgetRow,
  IncomeGroupBudgetRow,
  BudgetSummary,
  CategoryGroup,
  Category,
} from '@/types'

/** Linhas do orçamento de despesas agrupadas por grupo/categoria para um mês */
export function useBudgetRows(month: string, regime: AccountingRegime = 'cash'): GroupBudgetRow[] | undefined {
  const { data: accounts = [], isPending: p0 } = useAccountsQuery()
  const { data: categoryGroups = [], isPending: p1 } = useCategoryGroupsQuery()
  const { data: categories = [], isPending: p2 } = useCategoriesQuery()
  const { data: budgetMonths = [], isPending: p3 } = useBudgetMonthsQuery()
  const { data: transactions = [], isPending: p4 } = useTransactionsQuery()
  const { data: installmentGroups = [], isPending: p5 } = useInstallmentGroupsQuery()
  const { isPending: p6 } = useAccountingPeriodQuery()
  const accountingStartDate = useAccountingStartDate()
  const isPending = p0 || p1 || p2 || p3 || p4 || p5 || p6

  return useMemo(() => {
    if (isPending) return undefined
    void accountingStartDate
    return calculateBudgetRows(
      month,
      categoryGroups,
      categories,
      budgetMonths,
      transactions,
      accounts,
      regime,
      installmentGroups
    )
  }, [month, categoryGroups, categories, budgetMonths, transactions, accounts, regime, installmentGroups, accountingStartDate, isPending])
}

/** Linhas do orçamento de receitas/rendas para um mês */
export function useIncomeBudgetRows(month: string, regime: AccountingRegime = 'cash'): IncomeGroupBudgetRow[] | undefined {
  const { data: accounts = [], isPending: p0 } = useAccountsQuery()
  const { data: categoryGroups = [], isPending: p1 } = useCategoryGroupsQuery()
  const { data: categories = [], isPending: p2 } = useCategoriesQuery()
  const { data: budgetMonths = [], isPending: p3 } = useBudgetMonthsQuery()
  const { data: transactions = [], isPending: p4 } = useTransactionsQuery()
  const { isPending: p5 } = useAccountingPeriodQuery()
  const accountingStartDate = useAccountingStartDate()
  const isPending = p0 || p1 || p2 || p3 || p4 || p5

  return useMemo(() => {
    if (isPending) return undefined
    void accountingStartDate
    return calculateIncomeBudgetRows(
      month,
      categoryGroups,
      categories,
      budgetMonths,
      transactions,
      accounts,
      regime
    )
  }, [month, categoryGroups, categories, budgetMonths, transactions, accounts, regime, accountingStartDate, isPending])
}

/** Resumo "To Be Budgeted" de um mês */
export function useBudgetSummary(month: string, regime: AccountingRegime = 'cash'): BudgetSummary | undefined {
  const { data: accounts = [], isPending: p1 } = useAccountsQuery()
  const { data: categoryGroups = [], isPending: p2 } = useCategoryGroupsQuery()
  const { data: categories = [], isPending: p3 } = useCategoriesQuery()
  const { data: budgetMonths = [], isPending: p4 } = useBudgetMonthsQuery()
  const { data: transactions = [], isPending: p5 } = useTransactionsQuery()
  const { data: installmentGroups = [], isPending: p6 } = useInstallmentGroupsQuery()
  const { isPending: p7 } = useAccountingPeriodQuery()
  const accountingStartDate = useAccountingStartDate()
  const isPending = p1 || p2 || p3 || p4 || p5 || p6 || p7

  return useMemo(() => {
    if (isPending) return undefined
    void accountingStartDate
    return calculateBudgetSummary(
      month,
      accounts,
      categoryGroups,
      categories,
      budgetMonths,
      transactions,
      regime,
      installmentGroups
    )
  }, [
    month,
    accounts,
    categoryGroups,
    categories,
    budgetMonths,
    transactions,
    regime,
    installmentGroups,
    accountingStartDate,
    isPending,
  ])
}

/** Grupos e categorias (para seleção em formulários), com filtro opcional por tipo */
export function useCategoriesWithGroups(type?: 'expense' | 'income'): {
  groups: CategoryGroup[]
  categories: Category[]
} | undefined {
  const { data: categoryGroups = [], isPending: p1 } = useCategoryGroupsQuery()
  const { data: categories = [], isPending: p2 } = useCategoriesQuery()
  const isPending = p1 || p2

  return useMemo(() => {
    if (isPending) return undefined
    const groups = type
      ? categoryGroups.filter(g => (type === 'income' ? g.type === 'income' : g.type !== 'income'))
      : categoryGroups

    return { groups, categories }
  }, [categoryGroups, categories, type, isPending])
}
