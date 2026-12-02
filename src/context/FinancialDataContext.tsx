import React, { createContext, useContext, useEffect, useMemo, useCallback, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/context/AuthContext'
import { syncAccountingStartDateWithRemote } from '@/utils/accountingPeriod'
import { syncReportHiddenCategoriesWithRemote } from '@/utils/accountingRegime'
import { setSyncFreeMode, syncWithCloud } from '@/services/sync'
import {
  QUERY_KEYS,
  TABLE_INVALIDATION_MAP,
  useBootstrapQuery,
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
  const { isConfigured, user, isPro } = useAuth()
  const syncDebounceRef = useRef<number | null>(null)

  const { isLoading: l0 } = useBootstrapQuery()
  const { data: accounts = [], isLoading: l1 } = useAccountsQuery()
  const { data: categoryGroups = [], isLoading: l2 } = useCategoryGroupsQuery()
  const { data: categories = [], isLoading: l3 } = useCategoriesQuery()
  const { data: budgetMonths = [], isLoading: l4 } = useBudgetMonthsQuery()
  const { data: transactions = [], isLoading: l5 } = useTransactionsQuery()
  const { data: installmentGroups = [], isLoading: l6 } = useInstallmentGroupsQuery()
  const { data: debtAccounts = [], isLoading: l7 } = useDebtAccountsQuery()
  const { data: debtItems = [], isLoading: l8 } = useDebtItemsQuery()
  const { data: payees = [], isLoading: l9 } = usePayeesQuery()

  const isLoading = l0 || l1 || l2 || l3 || l4 || l5 || l6 || l7 || l8 || l9

  // ── Sincronização entre abas (Local-First — Free & Pro) ───────────────────
  useEffect(() => {
    const invalidateTable = (table: string) => {
      const keysToInvalidate = TABLE_INVALIDATION_MAP[table] ?? TABLE_INVALIDATION_MAP.all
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

    return () => {
      channel?.close()
    }
  }, [queryClient])

  // ── Barramento de eventos local — integração com notifyDataChanged() ────────
  useEffect(() => {
    const handleLocalDataChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ table?: string; action?: string }>).detail ?? {}
      const table = detail.table ?? 'all'
      const keysToInvalidate = TABLE_INVALIDATION_MAP[table] ?? TABLE_INVALIDATION_MAP.all
      for (const key of keysToInvalidate) {
        queryClient.invalidateQueries({ queryKey: key })
      }
      if (table === 'payees' || table === 'all') {
        syncAccountingStartDateWithRemote()
        syncReportHiddenCategoriesWithRemote()
      }

      // Agenda push incremental para a nuvem quando Pro e houve mutação real (não refresh)
      if (user?.id && isPro && detail.action && detail.action !== 'refresh') {
        if (syncDebounceRef.current) window.clearTimeout(syncDebounceRef.current)
        syncDebounceRef.current = window.setTimeout(() => {
          void syncWithCloud(user.id)
        }, 1500)
      }
    }

    window.addEventListener('fin_data_changed', handleLocalDataChanged)
    window.addEventListener('finplan_data_changed', handleLocalDataChanged)
    return () => {
      window.removeEventListener('fin_data_changed', handleLocalDataChanged)
      window.removeEventListener('finplan_data_changed', handleLocalDataChanged)
      if (syncDebounceRef.current) {
        window.clearTimeout(syncDebounceRef.current)
        syncDebounceRef.current = null
      }
    }
  }, [user?.id, isPro, queryClient])

  // ── Sincronização bidirecional com a nuvem (Exclusivo Pro) ────────────────
  useEffect(() => {
    if (!user?.id || !isPro) {
      setSyncFreeMode()
      return
    }

    // Pull/push imediato ao ativar sessão Pro (hidrata dados do D1 na 1ª carga)
    void syncWithCloud(user.id)

    const triggerCloudSync = () => {
      if (document.visibilityState === 'visible') {
        void syncWithCloud(user.id)
      }
    }
    const handleOnline = () => void syncWithCloud(user.id)

    document.addEventListener('visibilitychange', triggerCloudSync)
    window.addEventListener('online', handleOnline)
    const interval = window.setInterval(triggerCloudSync, 60_000)

    return () => {
      document.removeEventListener('visibilitychange', triggerCloudSync)
      window.removeEventListener('online', handleOnline)
      window.clearInterval(interval)
    }
  }, [user?.id, isPro])

  // ── refetch manual (compatibilidade com chamadas existentes) ────────────────
  const refetch = useCallback(async (tableName?: string) => {
    const keysToInvalidate = TABLE_INVALIDATION_MAP[tableName ?? 'all'] ?? TABLE_INVALIDATION_MAP.all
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
