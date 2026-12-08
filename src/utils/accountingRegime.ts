// src/utils/accountingRegime.ts — Utilitários de cálculo para Regimes de Competência e Caixa
import type { Transaction, InstallmentGroup, CategoryGroup, Category, Account } from '@/types'
import { toMonthKey } from '@/services/api/budget'
import { isInitialSetupCategory } from '@/utils/format'
import { getDbClient } from '@/services/db'
import i18n from '@/i18n'
import { getIntlLocale } from '@/utils/localePreferences'
import type { CategoryPieItem } from '@/components/molecules/CategoryPieCard'

export type AccountingRegime = 'accrual' | 'cash'

export const ACCOUNTING_REGIME_STORAGE_KEY = 'fin_accounting_regime'
export const BUDGET_REGIME_STORAGE_KEY = 'fin_budget_regime'
export const REPORT_HIDDEN_CATEGORIES_STORAGE_KEY = 'fin_report_hidden_categories'
export const REPORT_HIDDEN_CATEGORIES_EVENT_KEY = 'fin_report_hidden_categories_changed'
const SYSTEM_REPORT_HIDDEN_PAYEE_ID = 'system_report_hidden_categories'

export function getSavedAccountingRegime(): AccountingRegime {
  try {
    const saved = localStorage.getItem(ACCOUNTING_REGIME_STORAGE_KEY)
    if (saved === 'cash' || saved === 'accrual') {
      return saved
    }
  } catch {
    // fallback
  }
  return 'accrual' // Padrão nos Relatórios: Competência (Data da Compra)
}

export function saveAccountingRegime(regime: AccountingRegime): void {
  try {
    localStorage.setItem(ACCOUNTING_REGIME_STORAGE_KEY, regime)
  } catch {
    // fallback
  }
}

export function getSavedBudgetRegime(): AccountingRegime {
  try {
    const saved = localStorage.getItem(BUDGET_REGIME_STORAGE_KEY)
    if (saved === 'cash' || saved === 'accrual') {
      return saved
    }
  } catch {
    // fallback
  }
  return 'cash' // Padrão no Orçamento: Caixa (Faturas / Parcelado)
}

export function saveBudgetRegime(regime: AccountingRegime): void {
  try {
    localStorage.setItem(BUDGET_REGIME_STORAGE_KEY, regime)
  } catch {
    // fallback
  }
}

async function getSystemReportHiddenPayeeId(): Promise<string> {
  const client = getDbClient()
  if (!client) return SYSTEM_REPORT_HIDDEN_PAYEE_ID
  try {
    const { data } = await client.auth.getSession()
    const uid = data.session?.user?.id
    return uid ? `${SYSTEM_REPORT_HIDDEN_PAYEE_ID}_${uid}` : SYSTEM_REPORT_HIDDEN_PAYEE_ID
  } catch {
    return SYSTEM_REPORT_HIDDEN_PAYEE_ID
  }
}

function parseHiddenCategoryIds(raw: string | null | undefined): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    }
  } catch {
    // fallback
  }
  return []
}

function areStringArraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  const setA = new Set(a)
  return b.every(item => setA.has(item))
}

export function getSavedReportHiddenCategories(): string[] {
  try {
    const raw = localStorage.getItem(REPORT_HIDDEN_CATEGORIES_STORAGE_KEY)
    return parseHiddenCategoryIds(raw)
  } catch {
    // fallback
  }
  return []
}

/**
 * Aplica localmente as categorias ocultas dos relatórios recebidas do backend (ex.: /api/bootstrap)
 */
export function applyRemoteReportHiddenCategories(raw: string | null | undefined): string[] {
  if (typeof raw !== 'string') return getSavedReportHiddenCategories()
  const remoteIds = parseHiddenCategoryIds(raw)
  const localIds = getSavedReportHiddenCategories()
  if (!areStringArraysEqual(remoteIds, localIds)) {
    try {
      localStorage.setItem(REPORT_HIDDEN_CATEGORIES_STORAGE_KEY, JSON.stringify(remoteIds))
    } catch {
      // fallback
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(REPORT_HIDDEN_CATEGORIES_EVENT_KEY, { detail: { ids: remoteIds } }))
    }
  }
  return remoteIds
}

export function saveReportHiddenCategories(hiddenIds: string[]): void {
  const uniqueIds = Array.from(new Set(hiddenIds.filter(Boolean)))
  try {
    localStorage.setItem(REPORT_HIDDEN_CATEGORIES_STORAGE_KEY, JSON.stringify(uniqueIds))
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(REPORT_HIDDEN_CATEGORIES_EVENT_KEY, { detail: { ids: uniqueIds } }))
    }
  } catch {
    // fallback
  }

  const client = getDbClient()
  if (!client) return

  void (async () => {
    try {
      const targetId = await getSystemReportHiddenPayeeId()
      const now = new Date().toISOString()
      await (client.from('payees') as any).upsert({
        id: targetId,
        name: JSON.stringify(uniqueIds),
        created_at: now,
        updated_at: now,
      })
      if (targetId !== SYSTEM_REPORT_HIDDEN_PAYEE_ID) {
        await (client.from('payees') as any).delete().eq('id', SYSTEM_REPORT_HIDDEN_PAYEE_ID)
      }
    } catch (err) {
      console.warn('Falha ao sincronizar categorias ocultas dos relatórios no backend:', err)
    }
  })()
}

export async function syncReportHiddenCategoriesWithRemote(): Promise<string[]> {
  const client = getDbClient()
  if (!client) return getSavedReportHiddenCategories()

  try {
    const targetId = await getSystemReportHiddenPayeeId()
    const { data } = await (client.from('payees') as any)
      .select('*')
      .like('id', `${SYSTEM_REPORT_HIDDEN_PAYEE_ID}%`)
      .limit(1)
      .maybeSingle()

    if (data && typeof data.name === 'string') {
      const remoteIds = parseHiddenCategoryIds(data.name)
      const localIds = getSavedReportHiddenCategories()

      if (!areStringArraysEqual(remoteIds, localIds)) {
        try {
          localStorage.setItem(REPORT_HIDDEN_CATEGORIES_STORAGE_KEY, JSON.stringify(remoteIds))
        } catch {
          // fallback
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent(REPORT_HIDDEN_CATEGORIES_EVENT_KEY, { detail: { ids: remoteIds } }))
        }
      }

      if (data.id !== targetId && targetId !== SYSTEM_REPORT_HIDDEN_PAYEE_ID) {
        await (client.from('payees') as any).upsert({
          id: targetId,
          name: JSON.stringify(remoteIds),
          created_at: data.created_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        await (client.from('payees') as any).delete().eq('id', data.id)
      }

      return remoteIds
    } else {
      const localIds = getSavedReportHiddenCategories()
      if (localIds.length > 0) {
        const now = new Date().toISOString()
        await (client.from('payees') as any).upsert({
          id: targetId,
          name: JSON.stringify(localIds),
          created_at: now,
          updated_at: now,
        })
      }
    }
  } catch {
    // Silencioso em caso de falha transitória de rede
  }

  return getSavedReportHiddenCategories()
}

/** Usa a menor data das parcelas quando o registro do grupo não existe. */
export function buildGroupPurchaseDateMap(
  transactions: Transaction[],
  installmentGroups: InstallmentGroup[] = []
): Map<string, Date> {
  const dates = new Map<string, Date>()

  for (const group of installmentGroups) {
    if (group.id && group.startDate) {
      dates.set(group.id, new Date(group.startDate))
    }
  }

  // Fallback para grupos com transações mas sem entrada explícita em installmentGroups
  const minDateMap = new Map<string, number>()
  for (const tx of transactions) {
    if (tx.installmentGroupId && !dates.has(tx.installmentGroupId)) {
      const txTime = new Date(tx.date).getTime()
      const currMin = minDateMap.get(tx.installmentGroupId)
      if (currMin === undefined || txTime < currMin) {
        minDateMap.set(tx.installmentGroupId, txTime)
      }
    }
  }

  for (const [groupId, minTime] of minDateMap.entries()) {
    dates.set(groupId, new Date(minTime))
  }

  return dates
}

export function buildGroupPurchaseMonthMap(
  transactions: Transaction[],
  installmentGroups: InstallmentGroup[] = []
): Map<string, string> {
  const months = new Map<string, string>()
  for (const [groupId, date] of buildGroupPurchaseDateMap(transactions, installmentGroups)) {
    months.set(groupId, toMonthKey(date))
  }
  return months
}

/**
 * Calcula mapa de Despesas por Categoria para um determinado mês e regime contábil.
 */
export function calculateReportExpensesByCategory(
  transactions: Transaction[],
  installmentGroups: InstallmentGroup[],
  month: string,
  regime: AccountingRegime,
  hiddenCategoryIds?: Set<string> | string[],
  accounts?: Account[]
): Map<string, number> {
  const map = new Map<string, number>()
  const groupMonthMap = buildGroupPurchaseMonthMap(transactions, installmentGroups)
  const hiddenSet = hiddenCategoryIds ? new Set(hiddenCategoryIds) : null
  const accountMap = accounts ? new Map(accounts.map(a => [a.id!, a])) : undefined

  for (const tx of transactions) {
    let isExpense = tx.type === 'expense' && (accountMap && tx.accountId ? accountMap.get(tx.accountId)?.type !== 'off_budget' : true)
    if (tx.type === 'transfer' && accountMap) {
      const fromAcc = tx.accountId ? accountMap.get(tx.accountId) : undefined
      const toAcc = tx.transferAccountId ? accountMap.get(tx.transferAccountId) : undefined
      if (fromAcc?.type !== 'off_budget' && toAcc?.type === 'off_budget') {
        isExpense = true
      }
    }
    if (!isExpense) continue
    if (tx.categoryId && hiddenSet?.has(tx.categoryId)) continue
    if (!tx.categoryId && hiddenSet?.has('uncategorized_expense')) continue

    if (regime === 'accrual') {
      if (tx.installmentGroupId) {
        const purchaseMonth = groupMonthMap.get(tx.installmentGroupId)
        if (purchaseMonth !== month) continue
      } else {
        const txMonth = toMonthKey(new Date(tx.date))
        if (txMonth !== month) continue
      }
    } else {
      // Regime de Caixa: data efetiva da despesa / parcela
      const txMonth = toMonthKey(new Date(tx.date))
      if (txMonth !== month) continue
    }

    const catKey = tx.categoryId || 'uncategorized_expense'
    map.set(catKey, (map.get(catKey) || 0) + tx.amount)
  }

  return map
}

/**
 * Calcula mapa de Receitas por Categoria para um determinado mês e regime contábil.
 */
export function calculateReportIncomeByCategory(
  transactions: Transaction[],
  installmentGroups: InstallmentGroup[],
  month: string,
  regime: AccountingRegime,
  hiddenCategoryIds?: Set<string> | string[],
  accounts?: Account[]
): Map<string, number> {
  const map = new Map<string, number>()
  const groupMonthMap = buildGroupPurchaseMonthMap(transactions, installmentGroups)
  const hiddenSet = hiddenCategoryIds ? new Set(hiddenCategoryIds) : null
  const accountMap = accounts ? new Map(accounts.map(a => [a.id!, a])) : undefined

  for (const tx of transactions) {
    let isIncome = tx.type === 'income' && (accountMap && tx.accountId ? accountMap.get(tx.accountId)?.type !== 'off_budget' : true)
    if (tx.type === 'transfer' && accountMap) {
      const fromAcc = tx.accountId ? accountMap.get(tx.accountId) : undefined
      const toAcc = tx.transferAccountId ? accountMap.get(tx.transferAccountId) : undefined
      if (fromAcc?.type === 'off_budget' && toAcc?.type !== 'off_budget') {
        isIncome = true
      }
    }
    if (!isIncome) continue
    if (tx.categoryId && hiddenSet?.has(tx.categoryId)) continue
    if (
      !tx.categoryId &&
      (hiddenSet?.has('uncategorized_income') || (tx.payee && hiddenSet?.has(`payee_${tx.payee}`)))
    ) {
      continue
    }

    if (regime === 'accrual') {
      if (tx.installmentGroupId) {
        const purchaseMonth = groupMonthMap.get(tx.installmentGroupId)
        if (purchaseMonth !== month) continue
      } else {
        const txMonth = toMonthKey(new Date(tx.date))
        if (txMonth !== month) continue
      }
    } else {
      const txMonth = toMonthKey(new Date(tx.date))
      if (txMonth !== month) continue
    }

    const catKey = tx.categoryId || (tx.payee ? `payee_${tx.payee}` : 'uncategorized_income')
    map.set(catKey, (map.get(catKey) || 0) + tx.amount)
  }

  return map
}

/**
 * Resumo financeiro consolidado do mês conforme o regime contábil
 */
export function calculateReportSummary(
  transactions: Transaction[],
  installmentGroups: InstallmentGroup[],
  month: string,
  regime: AccountingRegime,
  hiddenCategoryIds?: Set<string> | string[],
  accounts?: Account[]
): {
  income: number
  expense: number
  netSavings: number
  savingsRate: number
} {
  const expenseMap = calculateReportExpensesByCategory(
    transactions,
    installmentGroups,
    month,
    regime,
    hiddenCategoryIds,
    accounts
  )
  const incomeMap = calculateReportIncomeByCategory(
    transactions,
    installmentGroups,
    month,
    regime,
    hiddenCategoryIds,
    accounts
  )

  let expense = 0
  for (const amt of expenseMap.values()) {
    expense += amt
  }

  let income = 0
  for (const amt of incomeMap.values()) {
    income += amt
  }

  const netSavings = income - expense
  const savingsRate = income > 0 ? (netSavings / income) * 100 : 0

  return {
    income,
    expense,
    netSavings,
    savingsRate,
  }
}

/**
 * Converte as despesas agregadas para o formato de itens do gráfico de pizza
 */
export function buildExpensePieItems(
  expenseMap: Map<string, number>,
  categoryGroups: CategoryGroup[],
  categories: Category[]
): CategoryPieItem[] {
  const list: CategoryPieItem[] = []
  const catMap = new Map(categories.map(c => [c.id!, c]))
  const groupMap = new Map(categoryGroups.map(g => [g.id!, g]))

  const expenseGroups = categoryGroups.filter(g => g.type !== 'income')

  // 1. Itera por grupos e categorias estruturadas
  for (const group of expenseGroups) {
    if (group.isHidden || isInitialSetupCategory(undefined, group.name)) continue
    const groupCategories = categories.filter(
      c => c.groupId === group.id && !c.isHidden && !isInitialSetupCategory(c.name, group.name)
    )

    for (const cat of groupCategories) {
      if (!cat.id) continue
      const amount = expenseMap.get(cat.id) ?? 0
      if (amount > 0) {
        list.push({
          id: cat.id,
          name: cat.name,
          groupName: group.name,
          amount,
        })
      }
    }
  }

  // 2. Adiciona despesas de categorias órfãs ou sem categoria
  const uncategorizedAmount = expenseMap.get('uncategorized_expense') ?? 0
  if (uncategorizedAmount > 0) {
    list.push({
      id: 'uncategorized_expense',
      name: i18n.t('reports.page.uncategorized'),
      groupName: i18n.t('reports.page.miscGroup'),
      amount: uncategorizedAmount,
    })
  }

  // 3. Adiciona eventuais categorias que não estão na hierarquia de grupos
  for (const [catId, amount] of expenseMap.entries()) {
    if (catId === 'uncategorized_expense') continue
    if (!list.some(item => item.id === catId) && amount > 0) {
      const cat = catMap.get(catId)
      const grp = cat ? groupMap.get(cat.groupId) : undefined
      list.push({
        id: catId,
        name: cat?.name || i18n.t('reports.page.miscCategory'),
        groupName: grp?.name || i18n.t('reports.page.generalGroup'),
        amount,
      })
    }
  }

  return list
}

/**
 * Converte as receitas agregadas para o formato de itens do gráfico de pizza
 */
export function buildIncomePieItems(
  incomeMap: Map<string, number>,
  categoryGroups: CategoryGroup[],
  categories: Category[]
): CategoryPieItem[] {
  const list: CategoryPieItem[] = []
  const catMap = new Map(categories.map(c => [c.id!, c]))
  const groupMap = new Map(categoryGroups.map(g => [g.id!, g]))

  const incomeGroups = categoryGroups.filter(g => g.type === 'income')

  for (const group of incomeGroups) {
    if (group.isHidden) continue
    const groupCategories = categories.filter(c => c.groupId === group.id && !c.isHidden)

    for (const cat of groupCategories) {
      if (!cat.id) continue
      const amount = incomeMap.get(cat.id) ?? 0
      if (amount > 0) {
        list.push({
          id: cat.id,
          name: cat.name,
          groupName: group.name,
          amount,
        })
      }
    }
  }

  for (const [catKey, amount] of incomeMap.entries()) {
    if (!list.some(item => item.id === catKey) && amount > 0) {
      const cat = catMap.get(catKey)
      const grp = cat ? groupMap.get(cat.groupId) : undefined
      const cleanName = cat?.name || catKey.replace(/^payee_/, '') || i18n.t('reports.page.miscIncome')

      list.push({
        id: catKey,
        name: cleanName,
        groupName: grp?.name || i18n.t('reports.page.incomeGroupFallback'),
        amount,
      })
    }
  }

  return list
}

/**
 * Retorna as transações de um determinado mês e regime contábil, ordenadas por data desc.
 */
export function getReportTransactionsForMonth(
  transactions: Transaction[],
  installmentGroups: InstallmentGroup[],
  month: string,
  regime: AccountingRegime,
  options?: {
    type?: 'expense' | 'income'
    categoryId?: string
    hiddenCategoryIds?: Set<string> | string[]
    selectedCategoryIds?: Set<string> | string[]
  },
  accounts?: Account[]
): Transaction[] {
  const groupMonthMap = buildGroupPurchaseMonthMap(transactions, installmentGroups)
  const hiddenSet = options?.hiddenCategoryIds ? new Set(options.hiddenCategoryIds) : null
  const selectedSet = options?.selectedCategoryIds ? new Set(options.selectedCategoryIds) : null
  const accountMap = accounts ? new Map(accounts.map(a => [a.id!, a])) : undefined

  return transactions
    .filter(tx => {
      let isExp = tx.type === 'expense' && (accountMap && tx.accountId ? accountMap.get(tx.accountId)?.type !== 'off_budget' : true)
      let isInc = tx.type === 'income' && (accountMap && tx.accountId ? accountMap.get(tx.accountId)?.type !== 'off_budget' : true)
      if (tx.type === 'transfer' && accountMap) {
        const fromAcc = tx.accountId ? accountMap.get(tx.accountId) : undefined
        const toAcc = tx.transferAccountId ? accountMap.get(tx.transferAccountId) : undefined
        if (fromAcc?.type !== 'off_budget' && toAcc?.type === 'off_budget') {
          isExp = true
        } else if (fromAcc?.type === 'off_budget' && toAcc?.type !== 'off_budget') {
          isInc = true
        }
      }

      // Filtragem por tipo
      if (options?.type === 'expense' && !isExp) return false
      if (options?.type === 'income' && !isInc) return false
      if (!options?.type && !isExp && !isInc) return false

      // Filtragem por categorias selecionadas especificamente no gráfico
      if (selectedSet && selectedSet.size > 0) {
        let matchesSelected = false
        if (tx.categoryId && selectedSet.has(tx.categoryId)) matchesSelected = true
        if (!tx.categoryId && isExp && selectedSet.has('uncategorized_expense')) {
          matchesSelected = true
        }
        if (
          !tx.categoryId &&
          isInc &&
          (selectedSet.has('uncategorized_income') || (tx.payee && selectedSet.has(`payee_${tx.payee}`)))
        ) {
          matchesSelected = true
        }
        if (!matchesSelected) return false
      }

      // Filtragem de categorias ocultas nos relatórios (se não for busca de categoria explícita)
      if (!options?.categoryId && !selectedSet && hiddenSet) {
        if (tx.categoryId && hiddenSet.has(tx.categoryId)) return false
        if (!tx.categoryId && isExp && hiddenSet.has('uncategorized_expense')) {
          return false
        }
        if (
          !tx.categoryId &&
          isInc &&
          (hiddenSet.has('uncategorized_income') || (tx.payee && hiddenSet.has(`payee_${tx.payee}`)))
        ) {
          return false
        }
      }

      // Filtragem de competência vs caixa
      if (regime === 'accrual' || isInc) {
        if (regime === 'accrual' && tx.installmentGroupId) {
          const purchaseMonth = groupMonthMap.get(tx.installmentGroupId)
          if (purchaseMonth !== month) return false
        } else {
          const txMonth = toMonthKey(new Date(tx.date))
          if (txMonth !== month) return false
        }
      } else {
        const txMonth = toMonthKey(new Date(tx.date))
        if (txMonth !== month) return false
      }

      // Filtragem por categoria opcional
      if (options?.categoryId) {
        const catId = options.categoryId
        if (catId === 'uncategorized_expense') {
          if (tx.categoryId || !isExp) return false
        } else if (catId === 'uncategorized_income') {
          if (tx.categoryId || !isInc) return false
        } else if (catId.startsWith('payee_')) {
          const payeeName = catId.replace(/^payee_/, '')
          if (tx.payee !== payeeName) return false
        } else {
          if (tx.categoryId !== catId) return false
        }
      }

      return true
    })
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
}

export interface MonthlyCategorySegment {
  id: string
  label: string
  sublabel?: string
  value: number
  color?: string
  count?: number
}

export interface MonthlyEvolutionItem {
  month: string // 'YYYY-MM'
  label: string // 'Jan', 'Fev' etc.
  fullLabel: string // 'Janeiro de 2026'
  expense: number
  income: number
  netSavings: number
  savingsRate: number
  expenseCount: number
  incomeCount: number
  expenseChangePercent?: number // vs mês anterior na série (negativo = gastou menos)
  incomeChangePercent?: number // vs mês anterior na série (positivo = ganhou mais)
  expenseSegments?: MonthlyCategorySegment[]
  incomeSegments?: MonthlyCategorySegment[]
}

const DEFAULT_EXPENSE_PALETTE = [
  '#f43f5e', '#f97316', '#ec4899', '#8b5cf6', '#3b82f6',
  '#06b6d4', '#eab308', '#d946ef', '#6366f1', '#14b8a6',
  '#fb7185', '#a855f7', '#fb923c', '#38bdf8', '#4ade80'
]

const DEFAULT_INCOME_PALETTE = [
  '#10b981', '#06b6d4', '#3b82f6', '#8b5cf6', '#14b8a6',
  '#22c55e', '#6366f1', '#eab308', '#f59e0b', '#0ea5e9',
  '#84cc16', '#a855f7', '#2dd4bf', '#38bdf8', '#fbbf24',
  '#4ade80', '#c084fc', '#818cf8', '#34d399', '#f97316'
]

function getDeterministicColor(key: string, palette: string[]): string {
  let hash = 0
  for (let i = 0; i < key.length; i++) {
    hash = (hash << 5) - hash + key.charCodeAt(i)
    hash |= 0
  }
  return palette[Math.abs(hash) % palette.length]
}

/**
 * Calcula a evolução mensal de receitas e despesas ao longo de uma lista ordenada de meses.
 */
export function calculateMonthlyEvolution(
  transactions: Transaction[],
  installmentGroups: InstallmentGroup[],
  months: string[],
  regime: AccountingRegime,
  hiddenCategoryIds?: Set<string> | string[],
  selectedCategoryIds?: Set<string> | string[],
  categories: Category[] = [],
  categoryGroups: CategoryGroup[] = [],
  accounts?: Account[]
): MonthlyEvolutionItem[] {
  const result: MonthlyEvolutionItem[] = []
  const selectedSet = selectedCategoryIds ? new Set(selectedCategoryIds) : null

  const catMap = new Map(categories.map(c => [c.id!, c]))
  const grpMap = new Map(categoryGroups.map(g => [g.id!, g]))
  const accountMap = accounts ? new Map(accounts.map(a => [a.id!, a])) : undefined

  const isTxExpense = (tx: Transaction) => {
    let isExp = tx.type === 'expense' && (accountMap && tx.accountId ? accountMap.get(tx.accountId)?.type !== 'off_budget' : true)
    if (tx.type === 'transfer' && accountMap) {
      const fromAcc = tx.accountId ? accountMap.get(tx.accountId) : undefined
      const toAcc = tx.transferAccountId ? accountMap.get(tx.transferAccountId) : undefined
      if (fromAcc?.type !== 'off_budget' && toAcc?.type === 'off_budget') {
        isExp = true
      }
    }
    return isExp
  }

  const isTxIncome = (tx: Transaction) => {
    let isInc = tx.type === 'income' && (accountMap && tx.accountId ? accountMap.get(tx.accountId)?.type !== 'off_budget' : true)
    if (tx.type === 'transfer' && accountMap) {
      const fromAcc = tx.accountId ? accountMap.get(tx.accountId) : undefined
      const toAcc = tx.transferAccountId ? accountMap.get(tx.transferAccountId) : undefined
      if (fromAcc?.type === 'off_budget' && toAcc?.type !== 'off_budget') {
        isInc = true
      }
    }
    return isInc
  }

  for (let i = 0; i < months.length; i++) {
    const m = months[i]
    let summary: { income: number; expense: number; netSavings: number; savingsRate: number }
    let monthTxs: Transaction[]

    if (selectedSet && selectedSet.size > 0) {
      monthTxs = getReportTransactionsForMonth(transactions, installmentGroups, m, regime, {
        hiddenCategoryIds,
        selectedCategoryIds: selectedSet,
      }, accounts)
      let expense = 0
      let income = 0
      for (const t of monthTxs) {
        if (isTxExpense(t)) expense += t.amount
        if (isTxIncome(t)) income += t.amount
      }
      const netSavings = income - expense
      const savingsRate = income > 0 ? (netSavings / income) * 100 : 0
      summary = { income, expense, netSavings, savingsRate }
    } else {
      summary = calculateReportSummary(transactions, installmentGroups, m, regime, hiddenCategoryIds, accounts)
      monthTxs = getReportTransactionsForMonth(transactions, installmentGroups, m, regime, {
        hiddenCategoryIds,
      }, accounts)
    }

    const expenseTxs = monthTxs.filter(isTxExpense)
    const incomeTxs = monthTxs.filter(isTxIncome)
    const expenseCount = expenseTxs.length
    const incomeCount = incomeTxs.length

    // Segmentos de Despesas por Categoria para o Mês
    const expenseCatMap = new Map<string, { id: string; label: string; sublabel?: string; value: number; count: number; color: string }>()
    for (const tx of expenseTxs) {
      const catId = tx.categoryId || 'uncategorized_expense'
      const cat = catMap.get(catId)
      const grp = cat?.groupId ? grpMap.get(cat.groupId) : undefined
      const label = cat?.name || (catId === 'uncategorized_expense' ? i18n.t('reports.page.uncategorized') : catId)
      const sublabel = grp?.name
      const color = getDeterministicColor(catId, DEFAULT_EXPENSE_PALETTE)

      const existing = expenseCatMap.get(catId)
      if (existing) {
        existing.value += tx.amount
        existing.count += 1
      } else {
        expenseCatMap.set(catId, {
          id: catId,
          label,
          sublabel,
          value: tx.amount,
          count: 1,
          color,
        })
      }
    }
    const expenseSegments = Array.from(expenseCatMap.values()).sort((a, b) => b.value - a.value)

    // Segmentos de Receitas por Categoria para o Mês
    const incomeCatMap = new Map<string, { id: string; label: string; sublabel?: string; value: number; count: number; color: string }>()
    for (const tx of incomeTxs) {
      const catId = tx.categoryId || (tx.payee ? `payee_${tx.payee}` : 'uncategorized_income')
      const cat = catMap.get(catId)
      const grp = cat?.groupId ? grpMap.get(cat.groupId) : undefined
      const label = cat?.name || (catId.startsWith('payee_') ? catId.replace(/^payee_/, '') : catId === 'uncategorized_income' ? i18n.t('reports.page.uncategorized') : catId)
      const sublabel = grp?.name
      const color = getDeterministicColor(catId, DEFAULT_INCOME_PALETTE)

      const existing = incomeCatMap.get(catId)
      if (existing) {
        existing.value += tx.amount
        existing.count += 1
      } else {
        incomeCatMap.set(catId, {
          id: catId,
          label,
          sublabel,
          value: tx.amount,
          count: 1,
          color,
        })
      }
    }
    const incomeSegments = Array.from(incomeCatMap.values()).sort((a, b) => b.value - a.value)

    const [yearStr, monthStr] = m.split('-')
    const date = new Date(Number(yearStr), Number(monthStr) - 1, 1)
    const intlLocale = getIntlLocale()
    const rawLabel = date.toLocaleDateString(intlLocale, { month: 'short' }).replace('.', '')
    const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1)
    const rawFullLabel = date.toLocaleDateString(intlLocale, { month: 'long', year: 'numeric' })
    const fullLabel = rawFullLabel.charAt(0).toUpperCase() + rawFullLabel.slice(1)

    let expenseChangePercent: number | undefined = undefined
    let incomeChangePercent: number | undefined = undefined

    if (i > 0) {
      const prev = result[i - 1]
      if (prev.expense > 0) {
        expenseChangePercent = ((summary.expense - prev.expense) / prev.expense) * 100
      } else if (summary.expense > 0) {
        expenseChangePercent = 100
      } else {
        expenseChangePercent = 0
      }

      if (prev.income > 0) {
        incomeChangePercent = ((summary.income - prev.income) / prev.income) * 100
      } else if (summary.income > 0) {
        incomeChangePercent = 100
      } else {
        incomeChangePercent = 0
      }
    }

    result.push({
      month: m,
      label,
      fullLabel,
      expense: summary.expense,
      income: summary.income,
      netSavings: summary.netSavings,
      savingsRate: summary.savingsRate,
      expenseCount,
      incomeCount,
      expenseChangePercent,
      incomeChangePercent,
      expenseSegments,
      incomeSegments,
    })
  }

  return result
}
