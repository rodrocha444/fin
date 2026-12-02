// src/hooks/queries.ts — Hooks de consulta dedicados do TanStack Query v5
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/context/AuthContext'
import { getBackendConfig } from '@/services/db'
import { fetchAllRows } from '@/services/api/client'
import { applyRemoteAccountingStartDate, syncAccountingStartDateWithRemote } from '@/utils/accountingPeriod'
import { applyRemoteReportHiddenCategories } from '@/utils/accountingRegime'
import {
  rowToAccount,
  rowToCategoryGroup,
  rowToCategory,
  rowToBudgetMonth,
  rowToTransaction,
  rowToInstallmentGroup,
  rowToDebtAccount,
  rowToDebtItem,
  rowToPayee,
} from '@/services/api/types'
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

// ── Query Keys ───────────────────────────────────────────────────────────────
export const QUERY_KEYS = {
  bootstrap: ['bootstrap'] as const,
  accounts: ['accounts'] as const,
  categoryGroups: ['category_groups'] as const,
  categories: ['categories'] as const,
  budgetMonths: ['budget_months'] as const,
  transactions: ['transactions'] as const,
  installmentGroups: ['installment_groups'] as const,
  debtAccounts: ['debt_accounts'] as const,
  debtItems: ['debt_items'] as const,
  payees: ['payees'] as const,
  accountingPeriod: ['accounting_period'] as const,
} as const

// ── Mapa: tabela → query keys a invalidar ────────────────────────────────────
export const TABLE_INVALIDATION_MAP: Record<string, ReadonlyArray<readonly string[]>> = {
  accounts: [QUERY_KEYS.accounts],
  category_groups: [QUERY_KEYS.categoryGroups],
  categories: [QUERY_KEYS.categories],
  budget_months: [QUERY_KEYS.budgetMonths],
  transactions: [QUERY_KEYS.transactions, QUERY_KEYS.accounts, QUERY_KEYS.budgetMonths],
  installment_groups: [QUERY_KEYS.installmentGroups, QUERY_KEYS.transactions, QUERY_KEYS.accounts],
  debt_accounts: [QUERY_KEYS.debtAccounts],
  debt_items: [QUERY_KEYS.debtItems],
  payees: [QUERY_KEYS.payees, QUERY_KEYS.accountingPeriod],
  all: [QUERY_KEYS.bootstrap],
}

// ── Funções de Fetch ─────────────────────────────────────────────────────────
export async function fetchAccounts(): Promise<Account[]> {
  const rows = await fetchAllRows('accounts')
  return rows.map(rowToAccount)
}

export async function fetchCategoryGroups(): Promise<CategoryGroup[]> {
  const rows = await fetchAllRows('category_groups', { orderBy: 'sort_order' })
  return rows.map(rowToCategoryGroup)
}

export async function fetchCategories(): Promise<Category[]> {
  const rows = await fetchAllRows('categories', { orderBy: 'sort_order' })
  return rows.map(rowToCategory)
}

export async function fetchBudgetMonths(): Promise<BudgetMonth[]> {
  const rows = await fetchAllRows('budget_months')
  return rows.map(rowToBudgetMonth)
}

export async function fetchTransactions(): Promise<Transaction[]> {
  const rows = await fetchAllRows('transactions')
  return rows.map(rowToTransaction)
}

export async function fetchInstallmentGroups(): Promise<InstallmentGroup[]> {
  const rows = await fetchAllRows('installment_groups')
  return rows.map(rowToInstallmentGroup)
}

export async function fetchDebtAccounts(): Promise<DebtAccount[]> {
  const rows = await fetchAllRows('debt_accounts')
  return rows.map(rowToDebtAccount)
}

export async function fetchDebtItems(): Promise<DebtItem[]> {
  const rows = await fetchAllRows('debt_items')
  return rows.map(rowToDebtItem)
}

export async function fetchPayees(): Promise<Payee[]> {
  const rows = await fetchAllRows('payees')
  return rows
    .filter(r => !r.id?.startsWith('system_'))
    .map(rowToPayee)
}

interface BootstrapResponse {
  data: {
    accounts: any[]
    category_groups: any[]
    categories: any[]
    budget_months: any[]
    transactions: any[]
    installment_groups: any[]
    debt_accounts: any[]
    debt_items: any[]
    payees: any[]
  } | null
  error: { message: string; code?: string } | null
}

/** Carrega todas as tabelas iniciais em 1 único round-trip (/api/bootstrap) e hidrata o cache do TanStack Query */
export function useBootstrapQuery() {
  const queryClient = useQueryClient()
  const isConfigured = Boolean(getBackendConfig())
  const { user } = useAuth()

  return useQuery<boolean>({
    queryKey: [...QUERY_KEYS.bootstrap, user?.id ?? 'anon'],
    enabled: isConfigured && Boolean(user),
    staleTime: 1000 * 30,
    queryFn: async () => {
      const res = await fetch('/api/bootstrap', { credentials: 'include' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const payload = (await res.json()) as BootstrapResponse
      if (payload.error || !payload.data) {
        throw new Error(payload.error?.message || 'Erro ao carregar dados iniciais')
      }
      const d = payload.data

      const accPeriodRow = d.payees.find(
        (r) => typeof r.id === 'string' && r.id.startsWith('system_accounting_period')
      )
      const accountingStartDate = applyRemoteAccountingStartDate(accPeriodRow?.name ?? null)

      const hiddenRow = d.payees.find(
        (r) => typeof r.id === 'string' && r.id.startsWith('system_report_hidden_categories')
      )
      applyRemoteReportHiddenCategories(hiddenRow?.name ?? null)

      queryClient.setQueryData(QUERY_KEYS.accounts, d.accounts.map(rowToAccount))
      queryClient.setQueryData(QUERY_KEYS.categoryGroups, d.category_groups.map(rowToCategoryGroup))
      queryClient.setQueryData(QUERY_KEYS.categories, d.categories.map(rowToCategory))
      queryClient.setQueryData(QUERY_KEYS.budgetMonths, d.budget_months.map(rowToBudgetMonth))
      queryClient.setQueryData(QUERY_KEYS.transactions, d.transactions.map(rowToTransaction))
      queryClient.setQueryData(QUERY_KEYS.installmentGroups, d.installment_groups.map(rowToInstallmentGroup))
      queryClient.setQueryData(QUERY_KEYS.debtAccounts, d.debt_accounts.map(rowToDebtAccount))
      queryClient.setQueryData(QUERY_KEYS.debtItems, d.debt_items.map(rowToDebtItem))
      queryClient.setQueryData(
        QUERY_KEYS.payees,
        d.payees.filter((r) => !r.id?.startsWith('system_')).map(rowToPayee)
      )
      queryClient.setQueryData(QUERY_KEYS.accountingPeriod, accountingStartDate)

      return true
    },
  })
}

// ── Opções comuns ────────────────────────────────────────────────────────────
function useQueryOptions() {
  const isConfigured = Boolean(getBackendConfig())
  const { user } = useAuth()
  const { isSuccess: isBootstrapped, isError: isBootstrapError } = useBootstrapQuery()
  return {
    enabled: isConfigured && Boolean(user) && (isBootstrapped || isBootstrapError),
    staleTime: 1000 * 30,
    refetchOnWindowFocus: false,
  }
}

// ── Hooks Individuais de Query com tipagem explícita ─────────────────────────
export function useAccountsQuery() {
  const opts = useQueryOptions()
  return useQuery<Account[]>({ queryKey: QUERY_KEYS.accounts, queryFn: fetchAccounts, ...opts })
}

export function useCategoryGroupsQuery() {
  const opts = useQueryOptions()
  return useQuery<CategoryGroup[]>({ queryKey: QUERY_KEYS.categoryGroups, queryFn: fetchCategoryGroups, ...opts })
}

export function useCategoriesQuery() {
  const opts = useQueryOptions()
  return useQuery<Category[]>({ queryKey: QUERY_KEYS.categories, queryFn: fetchCategories, ...opts })
}

export function useBudgetMonthsQuery() {
  const opts = useQueryOptions()
  return useQuery<BudgetMonth[]>({ queryKey: QUERY_KEYS.budgetMonths, queryFn: fetchBudgetMonths, ...opts })
}

export function useTransactionsQuery() {
  const opts = useQueryOptions()
  return useQuery<Transaction[]>({ queryKey: QUERY_KEYS.transactions, queryFn: fetchTransactions, ...opts })
}

export function useInstallmentGroupsQuery() {
  const opts = useQueryOptions()
  return useQuery<InstallmentGroup[]>({ queryKey: QUERY_KEYS.installmentGroups, queryFn: fetchInstallmentGroups, ...opts })
}

export function useDebtAccountsQuery() {
  const opts = useQueryOptions()
  return useQuery<DebtAccount[]>({ queryKey: QUERY_KEYS.debtAccounts, queryFn: fetchDebtAccounts, ...opts })
}

export function useDebtItemsQuery() {
  const opts = useQueryOptions()
  return useQuery<DebtItem[]>({ queryKey: QUERY_KEYS.debtItems, queryFn: fetchDebtItems, ...opts })
}

export function usePayeesQuery() {
  const opts = useQueryOptions()
  return useQuery<Payee[]>({ queryKey: QUERY_KEYS.payees, queryFn: fetchPayees, ...opts })
}

export function useAccountingPeriodQuery() {
  const opts = useQueryOptions()
  return useQuery<string | null>({
    queryKey: QUERY_KEYS.accountingPeriod,
    queryFn: syncAccountingStartDateWithRemote,
    ...opts,
  })
}
