import { getClient } from './client'
import { rowToTransaction, rowToBudgetMonth, rowToAccount, rowToInstallmentGroup } from './types'
import { createId } from '@/utils/id'
import { format, addMonths } from 'date-fns'
import { isInitialSetupCategory, currentMonth, shiftMonth } from '@/utils/format'
import { isDateBeforeAccountingStart, isMonthBeforeAccountingStart } from '@/utils/accountingPeriod'
import { buildGroupPurchaseMonthMap, type AccountingRegime } from '@/utils/accountingRegime'
import {
  computeAllCardsInvoicesForMonth,
  computeTotalCCRemainingDue,
} from '@/utils/invoices'
import { notifyDataChanged } from './events'
import type {
  Account,
  CategoryGroup,
  Category,
  BudgetMonth,
  BudgetType,
  Transaction,
  InstallmentGroup,
  GroupBudgetRow,
  CategoryBudgetRow,
  IncomeGroupBudgetRow,
  IncomeCategoryBudgetRow,
  BudgetSummary,
} from '@/types'

export async function getBudgetMonths(): Promise<BudgetMonth[]> {
  const client = getClient()
  const { data, error } = await client.from('budget_months').select('*')
  if (error) throw new Error(`Erro ao buscar orçamentos: ${error.message}`)
  return (data || []).map(rowToBudgetMonth)
}

export async function getBudgetMonth(month: string): Promise<BudgetMonth[]> {
  const client = getClient()
  const { data, error } = await client.from('budget_months').select('*').eq('month', month)
  if (error) throw new Error(`Erro ao buscar orçamento do mês: ${error.message}`)
  return (data || []).map(rowToBudgetMonth)
}

export function toMonthKey(date: Date): string {
  return format(date, 'yyyy-MM')
}

export function getRowBudgetType(r: { id?: string; budget_type?: string | null; budgetType?: BudgetType }): BudgetType {
  if (r.budget_type === 'accrual' || r.budgetType === 'accrual' || r.id?.startsWith('accrual:')) {
    return 'accrual'
  }
  return (r.budget_type as BudgetType) || (r.budgetType as BudgetType) || 'cash'
}

export async function setBudget(
  month: string,
  categoryId: string,
  budgeted: number,
  notify: boolean = true,
  budgetType: BudgetType = 'cash'
): Promise<void> {
  const client = getClient()
  const { data: rows } = await client
    .from('budget_months')
    .select('*')
    .eq('month', month)
    .eq('category_id', categoryId)

  const matching = (rows || []).filter(r => getRowBudgetType(r) === budgetType)

  if (matching.length > 0) {
    const primaryId = matching[0].id
    const { error } = await client
      .from('budget_months')
      .update({ budgeted, budget_type: budgetType, updated_at: new Date().toISOString() })
      .eq('id', primaryId)

    if (error) {
      // Fallback se a coluna budget_type não existir no banco (o primaryId já identifica o regime)
      const { error: fbErr } = await client
        .from('budget_months')
        .update({ budgeted, updated_at: new Date().toISOString() })
        .eq('id', primaryId)
      if (fbErr) throw new Error(`Erro ao salvar orçamento: ${fbErr.message}`)
    }

    // Deletar duplicatas excedentes se existirem
    if (matching.length > 1) {
      const duplicateIds = matching.slice(1).map(r => r.id).filter(Boolean)
      if (duplicateIds.length > 0) {
        await client.from('budget_months').delete().in('id', duplicateIds)
      }
    }
  } else {
    const id = budgetType === 'accrual' ? `accrual:${createId()}` : createId()
    const { error } = await client.from('budget_months').insert({
      id,
      month,
      category_id: categoryId,
      budget_type: budgetType,
      budgeted,
      activity: 0,
      available: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })

    if (error) {
      // Fallback se a coluna budget_type não existir no banco (o prefixo 'accrual:' no ID preserva o regime)
      const { error: fbErr } = await client.from('budget_months').insert({
        id,
        month,
        category_id: categoryId,
        budgeted,
        activity: 0,
        available: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      if (fbErr) {
        // Se ainda falhar, tenta update pelo ID gerado
        const { error: updErr } = await client
          .from('budget_months')
          .update({ budgeted, updated_at: new Date().toISOString() })
          .eq('id', id)
        if (updErr) throw new Error(`Erro ao salvar orçamento: ${updErr.message}`)
      }
    }
  }
  if (notify) {
    notifyDataChanged('budget_months', 'upsert')
  }
}

export interface CopyBudgetResult {
  success: boolean
  copiedCount: number
  prevMonth: string
  targetMonth: string
}

export interface ReplicateBudgetResult {
  success: boolean
  sourceMonth: string
  replicatedMonths: string[]
  copiedCategoriesCount: number
}

export async function copyFromPreviousMonth(
  targetMonth: string,
  budgetType: BudgetType = 'cash',
  sourceMonthOverride?: string,
  notify: boolean = true
): Promise<CopyBudgetResult> {
  const client = getClient()
  let prevMonth = sourceMonthOverride || shiftMonth(targetMonth, -1)

  let { data: prevBudgets, error: prevErr } = await client
    .from('budget_months')
    .select('*')
    .eq('month', prevMonth)

  if (prevErr) throw new Error(`Erro ao buscar orçamentos do mês anterior: ${prevErr.message}`)

  let filtered = (prevBudgets || []).filter(b => getRowBudgetType(b) === budgetType)

  // Se o mês anterior imediato não tiver dados e não foi forçado um mês específico,
  // busca o mês mais recente anterior a targetMonth que tenha orçamento configurado
  if (filtered.length === 0 && !sourceMonthOverride) {
    const { data: recentRows } = await client
      .from('budget_months')
      .select('*')
      .lt('month', targetMonth)
      .order('month', { ascending: false })

    const candidateMonths = Array.from(
      new Set(
        (recentRows || [])
          .filter(r => getRowBudgetType(r) === budgetType && Number(r.budgeted ?? 0) > 0)
          .map(r => r.month)
      )
    )

    if (candidateMonths.length > 0) {
      prevMonth = candidateMonths[0]
      filtered = (recentRows || []).filter(r => r.month === prevMonth && getRowBudgetType(r) === budgetType)
    }
  }

  if (filtered.length === 0) {
    return { success: false, copiedCount: 0, prevMonth, targetMonth }
  }

  // Deduplica caso haja entradas múltiplas para a mesma categoria no mês anterior
  const categoryBudgetMap = new Map<string, number>()
  for (const prev of filtered) {
    if (prev.category_id) {
      categoryBudgetMap.set(prev.category_id, Number(prev.budgeted || 0))
    }
  }

  if (categoryBudgetMap.size === 0) {
    return { success: false, copiedCount: 0, prevMonth, targetMonth }
  }

  // Carrega registros existentes no mês destino em uma única query
  const { data: currentBudgets, error: currErr } = await client
    .from('budget_months')
    .select('*')
    .eq('month', targetMonth)

  if (currErr) throw new Error(`Erro ao buscar orçamentos atuais: ${currErr.message}`)

  // Mapeia registros atuais por category_id para o budgetType atual
  const currentMap = new Map<string, any[]>()
  for (const row of currentBudgets || []) {
    if (getRowBudgetType(row) === budgetType) {
      const list = currentMap.get(row.category_id) || []
      list.push(row)
      currentMap.set(row.category_id, list)
    }
  }

  // Atualiza ou insere em paralelo
  const operations: Promise<void>[] = []

  for (const [categoryId, budgeted] of categoryBudgetMap.entries()) {
    const existing = currentMap.get(categoryId)

    if (existing && existing.length > 0) {
      const primaryId = existing[0].id
      operations.push(
        (async () => {
          const { error } = await client
            .from('budget_months')
            .update({ budgeted, budget_type: budgetType, updated_at: new Date().toISOString() })
            .eq('id', primaryId)

          if (error) {
            const { error: fbErr } = await client
              .from('budget_months')
              .update({ budgeted, updated_at: new Date().toISOString() })
              .eq('id', primaryId)
            if (fbErr) throw new Error(`Erro ao atualizar orçamento: ${fbErr.message}`)
          }

          if (existing.length > 1) {
            const duplicateIds = existing.slice(1).map((r: any) => r.id).filter(Boolean)
            if (duplicateIds.length > 0) {
              await client.from('budget_months').delete().in('id', duplicateIds)
            }
          }
        })()
      )
    } else {
      const id = budgetType === 'accrual' ? `accrual:${createId()}` : createId()
      operations.push(
        (async () => {
          const { error } = await client.from('budget_months').insert({
            id,
            month: targetMonth,
            category_id: categoryId,
            budget_type: budgetType,
            budgeted,
            activity: 0,
            available: 0,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })

          if (error) {
            const { error: fbErr } = await client.from('budget_months').insert({
              id,
              month: targetMonth,
              category_id: categoryId,
              budgeted,
              activity: 0,
              available: 0,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            if (fbErr) {
              const { error: updErr } = await client
                .from('budget_months')
                .update({ budgeted, updated_at: new Date().toISOString() })
                .eq('id', id)
              if (updErr) throw new Error(`Erro ao inserir orçamento: ${updErr.message}`)
            }
          }
        })()
      )
    }
  }

  await Promise.all(operations)
  if (notify) {
    notifyDataChanged('budget_months', 'upsert')
  }

  return {
    success: true,
    copiedCount: categoryBudgetMap.size,
    prevMonth,
    targetMonth,
  }
}

export async function replicateBudget(
  sourceMonth: string,
  targetMonthsCount: number,
  budgetType: BudgetType = 'cash'
): Promise<ReplicateBudgetResult> {
  const client = getClient()

  // 1. Obter registros do mês de origem
  const { data: sourceBudgets, error: srcErr } = await client
    .from('budget_months')
    .select('*')
    .eq('month', sourceMonth)

  if (srcErr) throw new Error(`Erro ao buscar orçamento de origem: ${srcErr.message}`)

  const filtered = (sourceBudgets || []).filter(b => getRowBudgetType(b) === budgetType)
  if (filtered.length === 0) {
    return { success: false, sourceMonth, replicatedMonths: [], copiedCategoriesCount: 0 }
  }

  const categoryBudgetMap = new Map<string, number>()
  for (const prev of filtered) {
    if (prev.category_id) {
      categoryBudgetMap.set(prev.category_id, Number(prev.budgeted || 0))
    }
  }

  if (categoryBudgetMap.size === 0) {
    return { success: false, sourceMonth, replicatedMonths: [], copiedCategoriesCount: 0 }
  }

  // 2. Replicar para cada mês subsequente
  const replicatedMonths: string[] = []
  for (let i = 1; i <= targetMonthsCount; i++) {
    const tMonth = shiftMonth(sourceMonth, i)
    replicatedMonths.push(tMonth)
    await copyFromPreviousMonth(tMonth, budgetType, sourceMonth, false)
  }

  notifyDataChanged('budget_months', 'upsert')

  return {
    success: true,
    sourceMonth,
    replicatedMonths,
    copiedCategoriesCount: categoryBudgetMap.size,
  }
}

export async function clearMonthBudgets(month: string, budgetType: BudgetType = 'cash'): Promise<void> {
  const client = getClient()
  const { data: rows } = await client.from('budget_months').select('*').eq('month', month)
  const toClear = (rows || []).filter(r => getRowBudgetType(r) === budgetType)
  for (const r of toClear) {
    await client.from('budget_months').update({ budgeted: 0, updated_at: new Date().toISOString() }).eq('id', r.id)
  }
  notifyDataChanged('budget_months', 'update')
}

export async function coverMonthSpent(
  month: string,
  rows?: GroupBudgetRow[],
  budgetType: BudgetType = 'cash'
): Promise<void> {
  if (rows && rows.length > 0) {
    for (const groupRow of rows) {
      for (const catRow of groupRow.categories) {
        if (catRow.category.id) {
          await setBudget(month, catRow.category.id, catRow.activity, false, budgetType)
        }
      }
    }
    notifyDataChanged('budget_months', 'upsert')
    return
  }

  const client = getClient()
  const { data: txsData, error: txsErr } = await client.from('transactions').select('*')
  if (txsErr) throw new Error(`Erro ao buscar transações: ${txsErr.message}`)
  const { data: accsData } = await client.from('accounts').select('*')
  const { data: grpData } = await client.from('installment_groups').select('*')
  const txs = (txsData || []).map(rowToTransaction)
  const accounts = (accsData || []).map(rowToAccount)
  const instGroups = (grpData || []).map(rowToInstallmentGroup)
  const activityMap = calculateActivityByCategory(txs, month, accounts, budgetType, instGroups)

  for (const [catId, spent] of activityMap.entries()) {
    await setBudget(month, catId, spent, false, budgetType)
  }

  notifyDataChanged('budget_months', 'upsert')
}

// ─────────────────────────────────────────────────────────────────────────────
// Funções puras de cálculo (em memória)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Determina o mês orçamentário efetivo de uma transação de despesa.
 *
 * - Regime de Caixa (cash):
 *   • Mês da data da transação (unificado com Relatórios)
 *
 * - Regime de Competência (accrual):
 *   • Parcelas → mês de início do grupo
 *   • Outros → mês da data da transação
 */
function getExpenseEffectiveMonth(
  tx: Transaction,
  regime: AccountingRegime,
  groupMonthMap?: Map<string, string>
): string | null {
  const txDate = new Date(tx.date)

  if (regime === 'accrual') {
    if (tx.installmentGroupId && groupMonthMap) {
      return groupMonthMap.get(tx.installmentGroupId) ?? null
    }
    return toMonthKey(txDate)
  }

  return toMonthKey(txDate)
}

/**
 * Calcula o mapa de atividade (gastos) por categoria para o mês selecionado.
 * Considera o regime contábil e o tipo de conta (cartão usa dia de fechamento).
 */
export function calculateActivityByCategory(
  transactions: Transaction[],
  month: string,
  accounts?: Account[] | Map<string, Account>,
  regime: AccountingRegime = 'cash',
  installmentGroups: InstallmentGroup[] = []
): Map<string, number> {
  const map = new Map<string, number>()
  const accountMap = accounts
    ? (Array.isArray(accounts) ? new Map(accounts.map(a => [a.id!, a])) : accounts)
    : new Map<string, Account>()
  const groupMonthMap = regime === 'accrual'
    ? buildGroupPurchaseMonthMap(transactions, installmentGroups)
    : undefined

  for (const tx of transactions) {
    if (isDateBeforeAccountingStart(tx.date)) continue

    let isExpense = false
    if (tx.type === 'expense') {
      const acc = tx.accountId ? accountMap.get(tx.accountId) : undefined
      isExpense = acc?.type !== 'off_budget'
    } else if (tx.type === 'transfer') {
      const fromAcc = tx.accountId ? accountMap.get(tx.accountId) : undefined
      const toAcc = tx.transferAccountId ? accountMap.get(tx.transferAccountId) : undefined
      // On-budget → off-budget: conta como despesa (saída do orçamento)
      isExpense = fromAcc?.type !== 'off_budget' && toAcc?.type === 'off_budget'
    }
    if (!isExpense) continue

    const effectiveMonth = getExpenseEffectiveMonth(tx, regime, groupMonthMap)
    if (effectiveMonth !== month) continue

    if (tx.categoryId) {
      const current = map.get(tx.categoryId) ?? 0
      const updated = Math.round((current + tx.amount) * 100) / 100
      map.set(tx.categoryId, Math.abs(updated) < 0.005 ? 0 : updated)
    }
  }
  return map
}

/**
 * Calcula o mapa de receitas recebidas por categoria para o mês selecionado.
 * Receitas sempre usam a data real da transação (sem ajuste de fatura).
 */
export function calculateIncomeByCategory(
  transactions: Transaction[],
  month: string,
  accounts?: Account[] | Map<string, Account>
): Map<string, number> {
  const map = new Map<string, number>()
  const accountMap = accounts
    ? (Array.isArray(accounts) ? new Map(accounts.map(a => [a.id!, a])) : accounts)
    : new Map<string, Account>()

  for (const tx of transactions) {
    if (isDateBeforeAccountingStart(tx.date)) continue

    let isIncome = false
    if (tx.type === 'income') {
      const acc = tx.accountId ? accountMap.get(tx.accountId) : undefined
      isIncome = acc?.type !== 'off_budget'
    } else if (tx.type === 'transfer') {
      const fromAcc = tx.accountId ? accountMap.get(tx.accountId) : undefined
      const toAcc = tx.transferAccountId ? accountMap.get(tx.transferAccountId) : undefined
      // Off-budget → on-budget: conta como receita (entrada no orçamento)
      isIncome = fromAcc?.type === 'off_budget' && toAcc?.type !== 'off_budget'
    }
    if (!isIncome) continue

    const txMonth = toMonthKey(new Date(tx.date))
    if (txMonth !== month) continue

    if (tx.categoryId) {
      const current = map.get(tx.categoryId) ?? 0
      const updated = Math.round((current + tx.amount) * 100) / 100
      map.set(tx.categoryId, Math.abs(updated) < 0.005 ? 0 : updated)
    }
  }
  return map
}

export function calculateBudgetRows(
  month: string,
  categoryGroups: CategoryGroup[],
  categories: Category[],
  budgetMonths: BudgetMonth[],
  transactions: Transaction[],
  accounts?: Account[],
  regime: AccountingRegime = 'cash',
  installmentGroups: InstallmentGroup[] = []
): GroupBudgetRow[] {
  const activityMap = calculateActivityByCategory(transactions, month, accounts, regime, installmentGroups)
  const budgetByCategory = new Map(
    budgetMonths
      .filter(b => b.month === month && getRowBudgetType(b) === regime)
      .map(b => [b.categoryId, b])
  )

  const expenseGroups = categoryGroups.filter(g => g.type !== 'income')
  const rows: GroupBudgetRow[] = []

  for (const group of expenseGroups) {
    if (group.isHidden || isInitialSetupCategory(undefined, group.name)) continue
    const groupCategories = categories.filter(
      c => c.groupId === group.id && !c.isHidden && !isInitialSetupCategory(c.name, group.name)
    )
    if (groupCategories.length === 0) continue

    const catRows: CategoryBudgetRow[] = []

    for (const cat of groupCategories) {
      if (!cat.id) continue
      const budgetRec = budgetByCategory.get(cat.id)
      const budgeted = Math.round(Number(budgetRec?.budgeted ?? 0) * 100) / 100
      const activity = Math.round(Number(activityMap.get(cat.id) ?? 0) * 100) / 100
      const rawAvailable = budgeted - activity
      const available = Math.abs(rawAvailable) < 0.005 ? 0 : Math.round(rawAvailable * 100) / 100

      catRows.push({
        category: cat,
        budgeted: Math.abs(budgeted) < 0.005 ? 0 : budgeted,
        activity: Math.abs(activity) < 0.005 ? 0 : activity,
        available,
      })
    }

    const totalBudgeted = Math.round(catRows.reduce((s, r) => s + r.budgeted, 0) * 100) / 100
    const totalActivity = Math.round(catRows.reduce((s, r) => s + r.activity, 0) * 100) / 100
    const totalAvailable = Math.round(catRows.reduce((s, r) => s + r.available, 0) * 100) / 100

    rows.push({
      group,
      categories: catRows,
      totalBudgeted: Math.abs(totalBudgeted) < 0.005 ? 0 : totalBudgeted,
      totalActivity: Math.abs(totalActivity) < 0.005 ? 0 : totalActivity,
      totalAvailable: Math.abs(totalAvailable) < 0.005 ? 0 : totalAvailable,
    })
  }

  return rows
}

export function calculateIncomeBudgetRows(
  month: string,
  categoryGroups: CategoryGroup[],
  categories: Category[],
  budgetMonths: BudgetMonth[],
  transactions: Transaction[],
  accounts?: Account[],
  regime: AccountingRegime = 'cash'
): IncomeGroupBudgetRow[] {
  const incomeMap = calculateIncomeByCategory(transactions, month, accounts)
  const budgetByCategory = new Map(
    budgetMonths
      .filter(b => b.month === month && getRowBudgetType(b) === regime)
      .map(b => [b.categoryId, b])
  )
  const incomeGroups = categoryGroups.filter(g => g.type === 'income')
  const rows: IncomeGroupBudgetRow[] = []

  for (const group of incomeGroups) {
    if (group.isHidden) continue
    const groupCategories = categories.filter(c => c.groupId === group.id && !c.isHidden)
    if (groupCategories.length === 0) continue

    const catRows: IncomeCategoryBudgetRow[] = []

    for (const cat of groupCategories) {
      if (!cat.id) continue
      const budgetRec = budgetByCategory.get(cat.id)
      const expected = Math.round(Number(budgetRec?.budgeted ?? 0) * 100) / 100
      const received = Math.round(Number(incomeMap.get(cat.id) ?? 0) * 100) / 100
      const rawDiff = expected - received
      const difference = Math.abs(rawDiff) < 0.005 ? 0 : Math.round(rawDiff * 100) / 100

      catRows.push({
        category: cat,
        expected: Math.abs(expected) < 0.005 ? 0 : expected,
        received: Math.abs(received) < 0.005 ? 0 : received,
        difference,
      })
    }

    const totalExpected = Math.round(catRows.reduce((s, r) => s + r.expected, 0) * 100) / 100
    const totalReceived = Math.round(catRows.reduce((s, r) => s + r.received, 0) * 100) / 100
    const totalDiff = Math.round(catRows.reduce((s, r) => s + r.difference, 0) * 100) / 100

    rows.push({
      group,
      categories: catRows,
      totalExpected: Math.abs(totalExpected) < 0.005 ? 0 : totalExpected,
      totalReceived: Math.abs(totalReceived) < 0.005 ? 0 : totalReceived,
      totalDifference: Math.abs(totalDiff) < 0.005 ? 0 : totalDiff,
    })
  }

  return rows
}

/**
 * Calcula o resumo "Disponível a Orçar" (TBB — To Be Budgeted) para o mês.
 *
 * Mês atual/passado:
 *   TBB = Σ(saldo checking) − disponível_positivo_nas_categorias − fatura_CC_fechando_no_mês
 *
 * Meses futuros — encadeamento:
 *   Semente real      = TBB(mês_atual)
 *   Semente projetada = TBB(mês_atual) + renda_pendente(mês_atual)
 *   Para cada mês de curMonth+1 até M:
 *     despesa_caixa(m) = disponível_positivo(m) + fatura_CC(m)  (evita dupla contagem de compras no CC já orçadas)
 *     real      -= despesa_caixa(m)
 *     projetado += renda_pendente(m) − despesa_caixa(m)
 *
 * O campo rolloverFromPreviousMonth expõe o saldo livre acumulado trazido do mês imediatamente anterior (M - 1).
 */
export function calculateBudgetSummary(
  month: string,
  accounts: Account[],
  categoryGroups: CategoryGroup[],
  categories: Category[],
  budgetMonths: BudgetMonth[],
  transactions: Transaction[],
  regime: AccountingRegime = 'cash',
  installmentGroups: InstallmentGroup[] = []
): BudgetSummary {
  const accountMap = new Map(accounts.map(a => [a.id!, a]))
  const validTxs = transactions.filter(t => !isDateBeforeAccountingStart(t.date))
  const groupMap = new Map(categoryGroups.map(g => [g.id!, g]))
  const catMap = new Map(categories.map(c => [c.id!, c]))
  const curMonth = currentMonth()
  const isFutureMonth = month > curMonth
  const round = (v: number) => { const r = Math.round(v * 100) / 100; return Math.abs(r) < 0.005 ? 0 : r }

  // Categorias ignoradas no orçamento de despesas
  const ignoredCategoryIds = new Set<string>()
  for (const cat of categories) {
    if (!cat.id) continue
    const grp = groupMap.get(cat.groupId)
    if (grp?.type === 'income' || isInitialSetupCategory(cat.name, grp?.name)) {
      ignoredCategoryIds.add(cat.id)
    }
  }

  // ── Saldo real das contas checking até um mês específico (exclui lançamentos futuros) ──
  const computeCheckingBalanceUpToMonth = (m: string): number => {
    let total = 0
    for (const acc of accounts) {
      if (acc.type !== 'checking' || acc.isActive === false || !acc.id) continue
      let bal = Number(acc.initialBalance ?? 0)
      for (const tx of validTxs) {
        if (toMonthKey(new Date(tx.date)) > m) continue
        if (tx.accountId === acc.id) {
          if (tx.type === 'income') bal += tx.amount
          else if (tx.type === 'expense' || tx.type === 'transfer') bal -= tx.amount
        }
        if (tx.transferAccountId === acc.id && tx.type === 'transfer') bal += tx.amount
      }
      total += bal
    }
    return total
  }

  // ── Helper: despesas e receitas diretas em contas checking agendadas em um mês futuro ──
  const computeCheckingCashflowInMonth = (m: string): { income: number; expense: number } => {
    let income = 0
    let expense = 0
    for (const tx of validTxs) {
      if (toMonthKey(new Date(tx.date)) !== m) continue
      const fromAcc = tx.accountId ? accountMap.get(tx.accountId) : undefined
      const toAcc = tx.transferAccountId ? accountMap.get(tx.transferAccountId) : undefined

      if (tx.type === 'income' && fromAcc?.type === 'checking' && fromAcc.isActive !== false) {
        income += tx.amount
      } else if (tx.type === 'expense' && fromAcc?.type === 'checking' && fromAcc.isActive !== false) {
        expense += tx.amount
      } else if (tx.type === 'transfer') {
        // On-budget checking -> off_budget: saída de caixa do orçamento
        if (fromAcc?.type === 'checking' && fromAcc.isActive !== false && toAcc?.type === 'off_budget') {
          expense += tx.amount
        }
        // Off_budget -> checking: entrada de caixa no orçamento
        if (fromAcc?.type === 'off_budget' && toAcc?.type === 'checking' && toAcc.isActive !== false) {
          income += tx.amount
        }
      }
    }
    return { income, expense }
  }

  // ── Helper: disponível positivo nas categorias de despesa para um mês ─────
  const computePositiveAvailable = (m: string): number => {
    const expMap = new Map<string, number>()
    for (const b of budgetMonths) {
      if (b.month !== m || isMonthBeforeAccountingStart(b.month)) continue
      if (getRowBudgetType(b) !== regime || ignoredCategoryIds.has(b.categoryId)) continue
      expMap.set(b.categoryId, Number(b.budgeted ?? 0))
    }
    const actMap = calculateActivityByCategory(transactions, m, accounts, regime, installmentGroups)
    let total = 0
    for (const cat of categories) {
      if (!cat.id) continue
      const grp = groupMap.get(cat.groupId)
      if (grp?.type === 'income' || isInitialSetupCategory(cat.name, grp?.name)) continue
      const av = (expMap.get(cat.id) ?? 0) - (actMap.get(cat.id) ?? 0)
      if (av > 0.005) total += av
    }
    return total
  }

  // ── Helper: saldo devedor real dos cartões de crédito até o mês m (respeitando ciclo de fatura) ──
  const computeCCDebtUpToMonth = (m: string): number => {
    return computeTotalCCRemainingDue(accounts, transactions, m)
  }

  // ── Helper: renda orçada e renda pendente para um mês ─────────────────────
  const computeIncomeStats = (m: string) => {
    const incomeMap = calculateIncomeByCategory(transactions, m, accounts)
    const incomeBudgetMap = new Map(
      budgetMonths.filter(b => b.month === m && getRowBudgetType(b) === regime).map(b => [b.categoryId, b])
    )
    let totalExpected = 0
    let pending = 0
    let received = 0
    for (const cat of categories) {
      if (!cat.id) continue
      const grp = groupMap.get(cat.groupId)
      if (grp?.type !== 'income') continue
      const exp = Number(incomeBudgetMap.get(cat.id)?.budgeted ?? 0)
      const rec = incomeMap.get(cat.id) ?? 0
      totalExpected += exp
      received += rec
      if (exp > rec) pending += exp - rec
    }
    return { totalExpected, pending, received }
  }

  // ── Helper: despesas orçadas e renda orçada de um mês (para chaining) ─────
  const computeMonthBudgetTotals = (m: string): { income: number; expense: number; hasExplicitBudget: boolean } => {
    let income = 0
    let expense = 0
    let hasExplicitBudget = false
    for (const b of budgetMonths) {
      if (b.month !== m || isMonthBeforeAccountingStart(b.month)) continue
      if (getRowBudgetType(b) !== regime) continue
      hasExplicitBudget = true
      const cat = catMap.get(b.categoryId)
      if (!cat) continue
      const grp = groupMap.get(cat.groupId)
      if (grp?.type === 'income') {
        income += Number(b.budgeted ?? 0)
      } else if (!ignoredCategoryIds.has(b.categoryId)) {
        expense += Number(b.budgeted ?? 0)
      }
    }
    return { income, expense, hasExplicitBudget }
  }

  // ── Regime de Competência: cálculo econômico direto para qualquer mês (passado, atual ou futuro) ──
  if (regime === 'accrual') {
    // Total orçado em despesas no mês
    let totalBudgeted = 0
    for (const b of budgetMonths) {
      if (b.month !== month || isMonthBeforeAccountingStart(b.month)) continue
      if (getRowBudgetType(b) !== 'accrual' || ignoredCategoryIds.has(b.categoryId)) continue
      totalBudgeted += Number(b.budgeted ?? 0)
    }

    // Receitas reais do mês
    let totalIncome = 0
    for (const tx of validTxs) {
      if (toMonthKey(new Date(tx.date)) !== month) continue
      if (tx.type === 'income') {
        const acc = accountMap.get(tx.accountId)
        if (acc?.type !== 'off_budget') totalIncome += tx.amount
      } else if (tx.type === 'transfer') {
        const fromAcc = tx.accountId ? accountMap.get(tx.accountId) : undefined
        const toAcc = tx.transferAccountId ? accountMap.get(tx.transferAccountId) : undefined
        if (fromAcc?.type === 'off_budget' && toAcc?.type !== 'off_budget') totalIncome += tx.amount
      }
    }

    // Atividade/gastos reais do mês no regime de competência
    const actMap = calculateActivityByCategory(transactions, month, accounts, 'accrual', installmentGroups)
    let totalSpent = 0
    for (const [catId, spent] of actMap.entries()) {
      if (ignoredCategoryIds.has(catId)) continue
      totalSpent += spent
    }

    const { totalExpected, pending: pendingExpected } = computeIncomeStats(month)
    const plannedNetResult = totalExpected > 0 ? totalExpected - totalBudgeted : totalIncome - totalBudgeted
    const actualNetResult = totalIncome - totalSpent

    return {
      month,
      isFutureMonth,
      rolloverFromPreviousMonth: 0,
      totalIncome: round(totalIncome),
      totalExpectedIncome: round(totalExpected),
      pendingExpectedIncome: round(isFutureMonth ? totalExpected : pendingExpected),
      totalBudgeted: round(totalBudgeted),
      totalSpent: round(totalSpent),
      currentInvoicesDue: 0,
      toBeBudgeted: round(isFutureMonth ? plannedNetResult : actualNetResult),
      projectedToBeBudgeted: round(plannedNetResult),
      isolatedToBeBudgeted: round(plannedNetResult),
      plannedNetResult: round(plannedNetResult),
      actualNetResult: round(actualNetResult),
    }
  }

  // ── Mês atual/passado (Regime de Caixa): cálculo direto ───────────────────
  if (!isFutureMonth) {
    // Receitas reais do mês
    let totalIncome = 0
    for (const tx of validTxs) {
      if (toMonthKey(new Date(tx.date)) !== month) continue
      if (tx.type === 'income') {
        const acc = accountMap.get(tx.accountId)
        if (acc?.type !== 'off_budget') totalIncome += tx.amount
      } else if (tx.type === 'transfer') {
        const fromAcc = tx.accountId ? accountMap.get(tx.accountId) : undefined
        const toAcc = tx.transferAccountId ? accountMap.get(tx.transferAccountId) : undefined
        if (fromAcc?.type === 'off_budget' && toAcc?.type !== 'off_budget') totalIncome += tx.amount
      }
    }

    // Total orçado em despesas no mês
    let totalBudgeted = 0
    for (const b of budgetMonths) {
      if (b.month !== month || isMonthBeforeAccountingStart(b.month)) continue
      if (getRowBudgetType(b) !== regime || ignoredCategoryIds.has(b.categoryId)) continue
      totalBudgeted += Number(b.budgeted ?? 0)
    }

    // Atividade/gastos reais do mês no regime ativo
    const actMap = calculateActivityByCategory(transactions, month, accounts, regime, installmentGroups)
    let totalSpent = 0
    for (const [catId, spent] of actMap.entries()) {
      if (ignoredCategoryIds.has(catId)) continue
      totalSpent += spent
    }

    const { totalExpected, pending: pendingExpected } = computeIncomeStats(month)

    const checkingBalance = computeCheckingBalanceUpToMonth(month)
    const positiveAvailable = computePositiveAvailable(month)
    const cardInvoices = computeAllCardsInvoicesForMonth(accounts, transactions, month)
    const ccDebt = round(cardInvoices.reduce((s, inv) => s + inv.remainingDue, 0))

    const rawTBB = checkingBalance - positiveAvailable - ccDebt

    return {
      month,
      isFutureMonth: false,
      rolloverFromPreviousMonth: 0,
      rolloverCashFromPreviousMonth: 0,
      checkingBalance: round(checkingBalance),
      positiveAvailable: round(positiveAvailable),
      totalIncome: round(totalIncome),
      totalExpectedIncome: round(totalExpected),
      pendingExpectedIncome: round(pendingExpected),
      totalBudgeted: round(totalBudgeted),
      totalSpent: round(totalSpent),
      currentInvoicesDue: round(ccDebt),
      cardInvoices,
      toBeBudgeted: round(rawTBB),
      projectedToBeBudgeted: round(rawTBB + pendingExpected),
      isolatedToBeBudgeted: round(rawTBB + pendingExpected),
      plannedNetResult: round(totalExpected - totalBudgeted),
      actualNetResult: round(totalIncome - totalSpent),
    }
  }

  // ── Mês futuro: encadeamento a partir do mês atual ───────────────────────
  // Semente = TBB real (Em Caixa) e TBB projetado (Com Previsto) do mês atual.
  const curCheckingBalance = computeCheckingBalanceUpToMonth(curMonth)
  const curPositiveAvailable = computePositiveAvailable(curMonth)
  const curCCDebt = computeCCDebtUpToMonth(curMonth)
  const { pending: curPending } = computeIncomeStats(curMonth)

  const curRealTBB = curCheckingBalance - curPositiveAvailable - curCCDebt
  let realSeed = curRealTBB
  let projSeed = curRealTBB + curPending

  // Rastrear último orçamento mensal conhecido para servir de baseline para meses intermediários não preenchidos
  const curTotals = computeMonthBudgetTotals(curMonth)
  let lastKnownIncome = curTotals.income
  let lastKnownExpense = curTotals.expense

  // Se o mês atual ainda não tiver orçamento configurado, busca o mês mais recente anterior que possua orçamento
  if (!curTotals.hasExplicitBudget || (lastKnownIncome === 0 && lastKnownExpense === 0)) {
    const priorBudgets = budgetMonths
      .filter(b => b.month <= curMonth && getRowBudgetType(b) === regime && !isMonthBeforeAccountingStart(b.month))
      .sort((a, b) => b.month.localeCompare(a.month))

    const candidateMonth = priorBudgets.find(b => Number(b.budgeted ?? 0) > 0)?.month
    if (candidateMonth) {
      const priorTotals = computeMonthBudgetTotals(candidateMonth)
      lastKnownIncome = priorTotals.income
      lastKnownExpense = priorTotals.expense
    }
  }

  // Helper: gastos/compromissos reais do mês futuro m (categorizados + sem categoria)
  const computeMonthSpent = (m: string): { categorized: number; uncategorized: number; total: number } => {
    const actMap = calculateActivityByCategory(transactions, m, accounts, regime, installmentGroups)
    let categorized = 0
    for (const [catId, spent] of actMap.entries()) {
      if (ignoredCategoryIds.has(catId)) continue
      categorized += spent
    }

    let uncategorized = 0
    for (const tx of validTxs) {
      if (tx.categoryId) continue
      let isExpense = false
      if (tx.type === 'expense') {
        const acc = tx.accountId ? accountMap.get(tx.accountId) : undefined
        isExpense = acc?.type !== 'off_budget'
      } else if (tx.type === 'transfer') {
        const fromAcc = tx.accountId ? accountMap.get(tx.accountId) : undefined
        const toAcc = tx.transferAccountId ? accountMap.get(tx.transferAccountId) : undefined
        isExpense = fromAcc?.type !== 'off_budget' && toAcc?.type === 'off_budget'
      }
      if (!isExpense) continue
      if (getExpenseEffectiveMonth(tx, regime) === m) {
        uncategorized += tx.amount
      }
    }

    return { categorized, uncategorized, total: categorized + uncategorized }
  }

  // Iterar de curMonth+1 até o mês selecionado (inclusive)
  const [curY, curM] = curMonth.split('-').map(Number)
  let d = addMonths(new Date(curY, curM - 1, 1), 1)
  let prevCCDebt = curCCDebt
  let selectedMonthCC = 0
  let selectedMonthPositiveAvail = 0
  let selectedMonthTotalBudgeted = 0
  let selectedMonthTotalExpectedIncome = 0
  let selectedMonthPendingIncome = 0
  let selectedMonthCheckingIncome = 0
  let selectedMonthTotalSpent = 0
  let selectedMonthUncategorizedSpent = 0
  let rolloverReal = curRealTBB
  let rolloverProj = projSeed

  while (format(d, 'yyyy-MM') <= month) {
    const m = format(d, 'yyyy-MM')
    const mTotals = computeMonthBudgetTotals(m)
    const currCCDebt = computeCCDebtUpToMonth(m)
    // Acréscimo líquido de fatura de cartão vencendo no mês m (apenas para exibição em currentInvoicesDue)
    const mCC = Math.max(0, round(currCCDebt - prevCCDebt))
    prevCCDebt = currCCDebt

    const mIncomeStats = computeIncomeStats(m)
    const mCheckingFlow = computeCheckingCashflowInMonth(m)
    const mPositiveAvail = computePositiveAvailable(m)
    const mSpent = computeMonthSpent(m)

    const useBaseline = !mTotals.hasExplicitBudget && m < month

    if (mTotals.hasExplicitBudget) {
      lastKnownIncome = mTotals.income
      lastKnownExpense = mTotals.expense
    }

    if (m === month) {
      selectedMonthCC = mCC
      selectedMonthPositiveAvail = mPositiveAvail
      selectedMonthTotalBudgeted = mTotals.expense
      selectedMonthTotalExpectedIncome = mTotals.income
      selectedMonthPendingIncome = mIncomeStats.pending
      selectedMonthCheckingIncome = mCheckingFlow.income
      selectedMonthTotalSpent = mSpent.categorized
      selectedMonthUncategorizedSpent = mSpent.uncategorized
      // O saldo herdado do mês anterior é o acumulado antes de abater o mês selecionado
      rolloverReal = realSeed
      rolloverProj = projSeed
    }

    // Impacto de despesas do mês m: envelopes disponíveis restantes + gastos já comprometidos no mês
    // (equivale a totalBudgeted + estouros de categoria + despesas sem categoria, sem herdar créditos/pagamentos de faturas antigas).
    const cashExpenseImpact = useBaseline
      ? Math.max(lastKnownExpense, mSpent.total)
      : mPositiveAvail + mSpent.total
    const cashIncomeImpact = useBaseline
      ? lastKnownIncome
      : mIncomeStats.pending + mCheckingFlow.income

    // real (Em Caixa): não conta receitas previstas futuras, apenas o saldo já em conta + lançamentos reais
    realSeed += mCheckingFlow.income - cashExpenseImpact
    // projetado (Com Previsto): inclui renda prevista pendente do mês
    projSeed += cashIncomeImpact - cashExpenseImpact

    d = addMonths(d, 1)
  }

  const futureCardInvoices = computeAllCardsInvoicesForMonth(accounts, transactions, month)
  // Isolado no Mês: considera estritamente receitas previstas e compromissos do próprio mês
  // (positiveAvailable + totalSpent === totalBudgeted + estouros de categoria).
  const isolatedTBB =
    selectedMonthTotalExpectedIncome -
    selectedMonthPositiveAvail -
    selectedMonthTotalSpent -
    selectedMonthUncategorizedSpent

  return {
    month,
    isFutureMonth: true,
    rolloverFromPreviousMonth: round(rolloverProj),
    rolloverCashFromPreviousMonth: round(rolloverReal),
    checkingBalance: round(curCheckingBalance),
    positiveAvailable: round(selectedMonthPositiveAvail),
    totalIncome: round(selectedMonthCheckingIncome),
    totalExpectedIncome: round(selectedMonthTotalExpectedIncome),
    pendingExpectedIncome: round(selectedMonthPendingIncome),
    totalBudgeted: round(selectedMonthTotalBudgeted),
    totalSpent: round(selectedMonthTotalSpent),
    currentInvoicesDue: round(selectedMonthCC),
    cardInvoices: futureCardInvoices,
    toBeBudgeted: round(realSeed),
    projectedToBeBudgeted: round(projSeed),
    isolatedToBeBudgeted: round(isolatedTBB),
    plannedNetResult: round(selectedMonthTotalExpectedIncome - selectedMonthTotalBudgeted),
    actualNetResult: round(selectedMonthCheckingIncome - selectedMonthTotalSpent),
  }
}

