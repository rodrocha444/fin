import React, { createContext, useContext, useEffect, useMemo, useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/context/AuthContext'
import { syncAccountingStartDateWithRemote } from '@/utils/accountingPeriod'
import { syncReportHiddenCategoriesWithRemote } from '@/utils/accountingRegime'
import {
  QUERY_KEYS,
  TABLE_INVALIDATION_MAP,
  useAccountsQuery,
  useCategoryGroupsQuery,
  useCategoriesQuery,
  useBudgetMonthsQuery,
  useTransactionsQuery,
  useInstallmentGroupsQuery,
  useDebtAccountsQuery,
  useDebtItemsQuery,
  usePayeesQuery,
} from '@/hooks/queries'
import type {
  Account,
  CategoryGroup,
  Category,
  BudgetMonth,
  Transaction,
  InstallmentGroup,
  DebtAccount,
  DebtItem,
  Payee,
} from '@/types'

export { QUERY_KEYS, TABLE_INVALIDATION_MAP }

// ── Tipos do contexto ────────────────────────────────────────────────────────
export interface FinancialDataContextValue {
  accounts: Account[]
  categoryGroups: CategoryGroup[]
  categories: Category[]
  budgetMonths: BudgetMonth[]
  transactions: Transaction[]
  installmentGroups: InstallmentGroup[]
  debtAccounts: DebtAccount[]
  debtItems: DebtItem[]
  payees: Payee[]
  isLoading: boolean
  isConfigured: boolean
  lastUpdated: Date | null
  refetch: (tableName?: string) => Promise<void>
}

const FinancialDataContext = createContext<FinancialDataContextValue | null>(null)

// ── Provider ─────────────────────────────────────────────────────────────────
export const FinancialDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = useQueryClient()
  const { isConfigured, user } = useAuth()

  const { data: accounts = [], isLoading: l1 } = useAccountsQuery()
  const { data: categoryGroups = [], isLoading: l2 } = useCategoryGroupsQuery()
  const { data: categories = [], isLoading: l3 } = useCategoriesQuery()
  const { data: budgetMonths = [], isLoading: l4 } = useBudgetMonthsQuery()
  const { data: transactions = [], isLoading: l5 } = useTransactionsQuery()
  const { data: installmentGroups = [], isLoading: l6 } = useInstallmentGroupsQuery()
  const { data: debtAccounts = [], isLoading: l7 } = useDebtAccountsQuery()
  const { data: debtItems = [], isLoading: l8 } = useDebtItemsQuery()
  const { data: payees = [], isLoading: l9 } = usePayeesQuery()

  const isLoading = user ? (l1 || l2 || l3 || l4 || l5 || l6 || l7 || l8 || l9) : false

  // ── Sincronização entre abas/dispositivos: BroadcastChannel + refetch em foco/online + polling leve ──
  useEffect(() => {
    if (!user) return

    const invalidateTable = (table: string) => {
      const keysToInvalidate = TABLE_INVALIDATION_MAP[table] ?? Object.values(QUERY_KEYS)
      for (const key of keysToInvalidate) {
        queryClient.invalidateQueries({ queryKey: key })
      }
      if (table === 'payees' || table === 'all') {
        syncAccountingStartDateWithRemote()
        syncReportHiddenCategoriesWithRemote()
      }
    }

    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('fin_data_sync') : null
    channel?.addEventListener('message', (e) => invalidateTable(e.data?.table ?? 'all'))

    const refreshAll = () => {
      if (document.visibilityState === 'visible') invalidateTable('all')
    }
    document.addEventListener('visibilitychange', refreshAll)
    window.addEventListener('online', refreshAll)
    const interval = window.setInterval(refreshAll, 60_000)

    return () => {
      channel?.close()
      document.removeEventListener('visibilitychange', refreshAll)
      window.removeEventListener('online', refreshAll)
      window.clearInterval(interval)
    }
  }, [user, queryClient])

  // ── Barramento de eventos local — integração com notifyDataChanged() ────────
  useEffect(() => {
    if (!user) return
    // Sincroniza configurações de período contábil e categorias ocultas dos relatórios com a nuvem
    syncAccountingStartDateWithRemote()
    syncReportHiddenCategoriesWithRemote()

    const handleLocalDataChanged = (e: Event) => {
      const { table } = (e as CustomEvent<{ table: string }>).detail ?? {}
      const keysToInvalidate = TABLE_INVALIDATION_MAP[table ?? 'all'] ?? Object.values(QUERY_KEYS)
      for (const key of keysToInvalidate) {
        queryClient.invalidateQueries({ queryKey: key })
      }
      if (table === 'payees' || table === 'all') {
        syncAccountingStartDateWithRemote()
        syncReportHiddenCategoriesWithRemote()
      }
    }

    window.addEventListener('fin_data_changed', handleLocalDataChanged)
    window.addEventListener('finplan_data_changed', handleLocalDataChanged)
    return () => {
      window.removeEventListener('fin_data_changed', handleLocalDataChanged)
      window.removeEventListener('finplan_data_changed', handleLocalDataChanged)
    }
  }, [user, queryClient])

  // ── refetch manual (compatibilidade com chamadas existentes) ────────────────
  const refetch = useCallback(async (tableName?: string) => {
    const keysToInvalidate = TABLE_INVALIDATION_MAP[tableName ?? 'all'] ?? Object.values(QUERY_KEYS)
    for (const key of keysToInvalidate) {
      await queryClient.invalidateQueries({ queryKey: key })
    }
  }, [queryClient])

  const value = useMemo<FinancialDataContextValue>(() => ({
    accounts,
    categoryGroups,
    categories,
    budgetMonths,
    transactions,
    installmentGroups,
    debtAccounts,
    debtItems,
    payees,
    isLoading,
    isConfigured,
    lastUpdated: new Date(),
    refetch,
  }), [
    accounts,
    categoryGroups,
    categories,
    budgetMonths,
    transactions,
    installmentGroups,
    debtAccounts,
    debtItems,
    payees,
    isLoading,
    isConfigured,
    refetch,
  ])

  return (
    <FinancialDataContext.Provider value={value}>
      {children}
    </FinancialDataContext.Provider>
  )
}

export function useFinancialData() {
  const context = useContext(FinancialDataContext)
  if (!context) {
    throw new Error('useFinancialData deve ser usado dentro de FinancialDataProvider')
  }
  return context
}
