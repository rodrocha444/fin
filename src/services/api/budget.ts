import { getClient, fetchAllRows } from './client'
import { rowToTransaction, rowToBudgetMonth, rowToAccount, rowToInstallmentGroup } from './types'
import { createId } from '@/utils/id'
import { isInitialSetupCategory, currentMonth, shiftMonth } from '@/utils/format'
import { buildGroupPurchaseMonthMap, type AccountingRegime } from '@/utils/accountingRegime'
import { computeAllCardsInvoicesForMonth, getInvoiceDueMonth } from '@/utils/invoices'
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
  const rows = await fetchAllRows('budget_months', { client })
  return rows.map(rowToBudgetMonth)
}

export async function getBudgetMonth(month: string): Promise<BudgetMonth[]> {
  const client = getClient()
  const { data, error } = await client.from('budget_months').select('*').eq('month', month)
  if (error) throw new Error(`Erro ao buscar orçamento do mês: ${error.message}`)
  return (data || []).map(rowToBudgetMonth)
}

export function toMonthKey(date: Date | string): string {
  const d = date instanceof Date ? date : new Date(date)
  const y = d.getFullYear()
  const m = d.getMonth() + 1
  return `${y}-${m < 10 ? '0' : ''}${m}`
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
  const [txsData, accsData, grpData] = await Promise.all([
    fetchAllRows('transactions', { client }),
    fetchAllRows('accounts', { client }),
    fetchAllRows('installment_groups', { client }),
  ])
  const txs = txsData.map(rowToTransaction)
  const accounts = accsData.map(rowToAccount)
  const instGroups = grpData.map(rowToInstallmentGroup)
  const activityMap = calculateMonthlyPurchases(txs, accounts, instGroups, month).get(month) ?? new Map<string, number>()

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
 *   • Cartão de crédito → mês de vencimento da fatura (respeita `statementClosingDay`)
 *   • Demais contas → mês da data da transação
 *
 * - Regime de Competência (accrual):
 *   • Parcelas → mês de início do grupo
 *   • Outros → mês da data da transação
 */
export function getExpenseEffectiveMonth(
  tx: Transaction,
  regime: AccountingRegime,
  groupMonthMap?: Map<string, string>,
  accountMap?: Map<string, Account>
): string | null {
  if (regime === 'accrual') {
    if (tx.installmentGroupId && groupMonthMap) {
      return groupMonthMap.get(tx.installmentGroupId) ?? null
    }
    return toMonthKey(tx.date)
  }

  const acc = tx.accountId && accountMap ? accountMap.get(tx.accountId) : undefined
  if (acc?.type === 'credit_card') {
    return getInvoiceDueMonth(tx.date, acc.statementClosingDay)
  }
  return toMonthKey(tx.date)
}

/** Consumo dos limites por mês de compra, incluindo todas as parcelas do grupo. */
export function calculateMonthlyPurchases(
  transactions: Transaction[],
  accounts: Account[] | Map<string, Account> | undefined,
  installmentGroups: InstallmentGroup[],
  firstMonth: string,
  lastMonth = firstMonth
): Map<string, Map<string, number>> {
  const purchases = new Map<string, Map<string, number>>()
  const accountMap = accounts instanceof Map ? accounts : new Map(accounts?.map(a => [a.id!, a]))
  const groupMonths = buildGroupPurchaseMonthMap(transactions, installmentGroups)

  for (const tx of transactions) {
    if (!tx.categoryId || accountMap.get(tx.accountId)?.type === 'off_budget') continue
    const leavesBudget = tx.type === 'transfer' && tx.transferAccountId &&
      accountMap.get(tx.transferAccountId)?.type === 'off_budget'
    if (tx.type !== 'expense' && !leavesBudget) continue

    const month = getExpenseEffectiveMonth(tx, 'accrual', groupMonths)
    if (!month || month < firstMonth || month > lastMonth) continue
    let amounts = purchases.get(month)
    if (!amounts) {
      amounts = new Map()
      purchases.set(month, amounts)
    }
    amounts.set(tx.categoryId, Math.round(((amounts.get(tx.categoryId) ?? 0) + tx.amount) * 100) / 100)
  }
  return purchases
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

    const txMonth = toMonthKey(tx.date)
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
  const activityMap = calculateMonthlyPurchases(transactions, accounts, installmentGroups, month).get(month)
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
      const activity = Math.round(Number(activityMap?.get(cat.id) ?? 0) * 100) / 100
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
 *   TBB = saldo em conta − saídas agendadas − limites restantes − faturas a pagar
 *   Com a receber soma as entradas agendadas e as receitas previstas ainda sem lançamento.
 *
 * Meses futuros — encadeamento:
 *   Semente real      = TBB(mês_atual)
 *   Semente projetada = TBB(mês_atual) + renda_pendente(mês_atual)
 *   Para cada mês de curMonth+1 até M, soma as receitas e desconta as despesas e reservas do mês.
 *   Nos meses sem orçamento próprio, usa o último orçamento conhecido como referência para o acumulado.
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
  const groupMap = new Map(categoryGroups.map(g => [g.id!, g]))
  const catMap = new Map(categories.map(c => [c.id!, c]))
  const curMonth = currentMonth()
  const isFutureMonth = month > curMonth
  const round = (v: number) => { const r = Math.round(v * 100) / 100; return Math.abs(r) < 0.005 ? 0 : r }

  const addCatAmount = (map: Map<string, number>, catId: string, amount: number) => {
    const updated = Math.round(((map.get(catId) ?? 0) + amount) * 100) / 100
    map.set(catId, Math.abs(updated) < 0.005 ? 0 : updated)
  }

  // Categorias de despesa (não ignoradas) e de receita pré-filtradas uma única vez
  const ignoredCategoryIds = new Set<string>()
  const expenseCategoryIds: string[] = []
  const incomeCategoryIds: string[] = []
  for (const cat of categories) {
    if (!cat.id) continue
    const grp = groupMap.get(cat.groupId)
    if (grp?.type === 'income') {
      ignoredCategoryIds.add(cat.id)
      incomeCategoryIds.push(cat.id)
    } else if (isInitialSetupCategory(cat.name, grp?.name)) {
      ignoredCategoryIds.add(cat.id)
    } else {
      expenseCategoryIds.push(cat.id)
    }
  }

  // ── Pré-agregação de budgetMonths em passada única O(B) ───────────────────
  const expBudgetByMonth = new Map<string, Map<string, number>>()
  const incBudgetByMonth = new Map<string, Map<string, number>>()
  const monthBudgetTotals = new Map<string, { income: number; expense: number; hasExplicitBudget: boolean }>()
  let latestPriorBudgetMonth: string | null = null

  for (const b of budgetMonths) {
    if (getRowBudgetType(b) !== regime) continue

    const budgeted = Number(b.budgeted ?? 0)
    let totals = monthBudgetTotals.get(b.month)
    if (!totals) {
      totals = { income: 0, expense: 0, hasExplicitBudget: true }
      monthBudgetTotals.set(b.month, totals)
    }

    const cat = catMap.get(b.categoryId)
    const grp = cat ? groupMap.get(cat.groupId) : undefined
    if (grp?.type === 'income') {
      totals.income += budgeted
      let incMap = incBudgetByMonth.get(b.month)
      if (!incMap) {
        incMap = new Map()
        incBudgetByMonth.set(b.month, incMap)
      }
      incMap.set(b.categoryId, budgeted)
    } else if (!ignoredCategoryIds.has(b.categoryId)) {
      if (cat) totals.expense += budgeted
      let expMap = expBudgetByMonth.get(b.month)
      if (!expMap) {
        expMap = new Map()
        expBudgetByMonth.set(b.month, expMap)
      }
      expMap.set(b.categoryId, budgeted)
    }

    if (b.month <= curMonth && budgeted > 0) {
      if (!latestPriorBudgetMonth || b.month > latestPriorBudgetMonth) {
        latestPriorBudgetMonth = b.month
      }
    }
  }

  const computePositiveAvailableFromMaps = (
    m: string,
    actMap: Map<string, number> | undefined
  ): number => {
    const expMap = expBudgetByMonth.get(m)
    let total = 0
    for (const catId of expenseCategoryIds) {
      const av = (expMap?.get(catId) ?? 0) - (actMap?.get(catId) ?? 0)
      if (av > 0.005) total += av
    }
    return total
  }

  const computeIncomeStatsFromMaps = (
    m: string,
    incomeMap: Map<string, number> | undefined
  ) => {
    const incBudget = incBudgetByMonth.get(m)
    let totalExpected = 0
    let pending = 0
    let received = 0
    for (const catId of incomeCategoryIds) {
      const exp = incBudget?.get(catId) ?? 0
      const rec = incomeMap?.get(catId) ?? 0
      totalExpected += exp
      received += rec
      if (exp > rec) pending += exp - rec
    }
    return { totalExpected, pending, received }
  }

  // ── Regime de Competência: cálculo econômico direto em passada única O(N) ──
  if (regime === 'accrual') {
    const groupMonthMap = buildGroupPurchaseMonthMap(transactions, installmentGroups)
    let totalIncome = 0
    let totalSpent = 0
    const incomeMap = new Map<string, number>()

    for (const tx of transactions) {
      const fromOffBudget = accountMap.get(tx.accountId)?.type === 'off_budget'
      const toOffBudget = tx.transferAccountId
        ? accountMap.get(tx.transferAccountId)?.type === 'off_budget'
        : false
      const isIncome = tx.type === 'income' ? !fromOffBudget
        : tx.type === 'transfer' && fromOffBudget && !toOffBudget
      const isExpense = tx.type === 'expense' ? !fromOffBudget
        : tx.type === 'transfer' && !fromOffBudget && toOffBudget

      if (isIncome && toMonthKey(tx.date) === month) {
        totalIncome += tx.amount
        if (tx.categoryId) addCatAmount(incomeMap, tx.categoryId, tx.amount)
      } else if (
        isExpense &&
        (!tx.categoryId || !ignoredCategoryIds.has(tx.categoryId)) &&
        getExpenseEffectiveMonth(tx, regime, groupMonthMap) === month
      ) {
        totalSpent += tx.amount
      }
    }

    let totalBudgeted = 0
    for (const b of budgetMonths) {
      if (b.month !== month) continue
      if (getRowBudgetType(b) !== 'accrual' || ignoredCategoryIds.has(b.categoryId)) continue
      totalBudgeted += Number(b.budgeted ?? 0)
    }

    const { totalExpected, pending: pendingExpected } = computeIncomeStatsFromMaps(month, incomeMap)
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

  const purchases = calculateMonthlyPurchases(
    transactions, accountMap, installmentGroups, isFutureMonth ? curMonth : month, month
  )

  // Contas checking ativas (saldo inicial somado uma única vez)
  const activeCheckingIds = new Set<string>()
  let initialCheckingBalance = 0
  for (const acc of accounts) {
    if (acc.type === 'checking' && acc.isActive !== false && acc.id) {
      activeCheckingIds.add(acc.id)
      initialCheckingBalance += Number(acc.initialBalance ?? 0)
    }
  }

  const tomorrow = new Date()
  tomorrow.setHours(24, 0, 0, 0)
  let checkingBalance = initialCheckingBalance
  let scheduledCheckingIncome = 0
  let scheduledCheckingOutflows = 0
  const checkingDelta = (tx: Transaction): number => {
    const fromChecking = activeCheckingIds.has(tx.accountId)
    if (tx.type === 'transfer') {
      const toChecking = tx.transferAccountId != null && activeCheckingIds.has(tx.transferAccountId)
      return (Number(toChecking) - Number(fromChecking)) * tx.amount
    }
    if (!fromChecking) return 0
    return tx.type === 'income' ? tx.amount : -tx.amount
  }
  const addCheckingMovement = (tx: Transaction) => {
    const delta = checkingDelta(tx)
    if (tx.date < tomorrow) checkingBalance += delta
    else if (delta > 0) scheduledCheckingIncome += delta
    else scheduledCheckingOutflows -= delta
  }

  // ── Mês atual/passado (Regime de Caixa): passada única O(N) ──────────────
  if (!isFutureMonth) {
    let totalIncome = 0
    const incomeMap = new Map<string, number>()
    const actMap = new Map<string, number>()

    for (const tx of transactions) {
      const txMonth = toMonthKey(tx.date)
      if (txMonth > month) continue

      addCheckingMovement(tx)

      if (tx.type === 'income') {
        if (txMonth !== month) continue
        const acc = tx.accountId ? accountMap.get(tx.accountId) : undefined
        if (acc?.type !== 'off_budget') {
          totalIncome += tx.amount
          if (tx.categoryId) addCatAmount(incomeMap, tx.categoryId, tx.amount)
        }
      } else if (tx.type === 'expense') {
        const acc = tx.accountId ? accountMap.get(tx.accountId) : undefined
        if (acc?.type !== 'off_budget' && tx.categoryId) {
          const effMonth = acc?.type === 'credit_card'
            ? getInvoiceDueMonth(tx.date, acc.statementClosingDay)
            : txMonth
          if (effMonth === month) {
            addCatAmount(actMap, tx.categoryId, tx.amount)
          }
        }
      } else if (tx.type === 'transfer') {
        const fromAcc = tx.accountId ? accountMap.get(tx.accountId) : undefined
        const toAcc = tx.transferAccountId ? accountMap.get(tx.transferAccountId) : undefined
        if (fromAcc?.type === 'off_budget' && toAcc?.type !== 'off_budget') {
          if (txMonth === month) {
            totalIncome += tx.amount
            if (tx.categoryId) addCatAmount(incomeMap, tx.categoryId, tx.amount)
          }
        } else if (fromAcc?.type !== 'off_budget' && toAcc?.type === 'off_budget' && tx.categoryId) {
          const effMonth = fromAcc?.type === 'credit_card'
            ? getInvoiceDueMonth(tx.date, fromAcc.statementClosingDay)
            : txMonth
          if (effMonth === month) {
            addCatAmount(actMap, tx.categoryId, tx.amount)
          }
        }
      }
    }

    let totalBudgeted = 0
    for (const b of budgetMonths) {
      if (b.month !== month) continue
      if (getRowBudgetType(b) !== regime || ignoredCategoryIds.has(b.categoryId)) continue
      totalBudgeted += Number(b.budgeted ?? 0)
    }

    let totalSpent = 0
    for (const [catId, spent] of actMap.entries()) {
      if (ignoredCategoryIds.has(catId)) continue
      totalSpent += spent
    }

    const { totalExpected, pending: pendingExpected } = computeIncomeStatsFromMaps(month, incomeMap)
    const positiveAvailable = round(computePositiveAvailableFromMaps(month, purchases.get(month)))
    const cardInvoices = computeAllCardsInvoicesForMonth(accounts, transactions, month)
    const ccDebt = round(cardInvoices.reduce((s, inv) => s + inv.remainingDue, 0))
    const rawTBB = round(checkingBalance) - round(scheduledCheckingOutflows) - positiveAvailable - ccDebt
    const projectedTBB = round(rawTBB + round(scheduledCheckingIncome) + round(pendingExpected))

    return {
      month,
      isFutureMonth: false,
      rolloverFromPreviousMonth: 0,
      rolloverCashFromPreviousMonth: 0,
      checkingBalance: round(checkingBalance),
      scheduledCheckingIncome: round(scheduledCheckingIncome),
      scheduledCheckingOutflows: round(scheduledCheckingOutflows),
      positiveAvailable,
      totalIncome: round(totalIncome),
      totalExpectedIncome: round(totalExpected),
      pendingExpectedIncome: round(pendingExpected),
      totalBudgeted: round(totalBudgeted),
      totalSpent: round(totalSpent),
      currentInvoicesDue: round(ccDebt),
      cardInvoices,
      toBeBudgeted: round(rawTBB),
      projectedToBeBudgeted: projectedTBB,
      isolatedToBeBudgeted: projectedTBB,
      plannedNetResult: round(totalExpected - totalBudgeted),
      actualNetResult: round(totalIncome - totalSpent),
    }
  }

  // ── Mês futuro (Regime de Caixa): agrupa os movimentos e projeta mês a mês ──
  const ccAccounts = accounts.filter(a => a.type === 'credit_card' && a.isActive !== false && a.id)
  const ccRunningDebt = new Map<string, number>()
  for (const acc of ccAccounts) {
    ccRunningDebt.set(acc.id!, Math.abs(Number(acc.initialBalance ?? 0)))
  }

  const cardMovementsByMonth = new Map<string, Map<string, { charges: number; payments: number }>>()
  const addCardMovement = (txMonth: string, cardId: string, field: 'charges' | 'payments', amount: number) => {
    if (txMonth <= curMonth) {
      const delta = field === 'charges' ? amount : -amount
      ccRunningDebt.set(cardId, (ccRunningDebt.get(cardId) ?? 0) + delta)
      return
    }
    if (txMonth > month) return
    let byCard = cardMovementsByMonth.get(txMonth)
    if (!byCard) {
      byCard = new Map()
      cardMovementsByMonth.set(txMonth, byCard)
    }
    const movement = byCard.get(cardId) ?? { charges: 0, payments: 0 }
    movement[field] += amount
    byCard.set(cardId, movement)
  }

  const checkingIncomeByMonth = new Map<string, number>()
  const checkingOutflowsByMonth = new Map<string, number>()
  const incomeByMonthCat = new Map<string, Map<string, number>>()
  const expenseByMonthCat = new Map<string, Map<string, number>>()
  const uncategorizedExpenseByMonth = new Map<string, number>()

  for (const tx of transactions) {
    const txMonth = toMonthKey(tx.date)
    if (txMonth > month) continue

    // Saldo e movimentos agendados em contas correntes.
    if (txMonth <= curMonth) {
      addCheckingMovement(tx)
    } else {
      const delta = checkingDelta(tx)
      if (delta > 0) {
        checkingIncomeByMonth.set(txMonth, (checkingIncomeByMonth.get(txMonth) ?? 0) + delta)
      } else if (delta < 0) {
        checkingOutflowsByMonth.set(txMonth, (checkingOutflowsByMonth.get(txMonth) ?? 0) - delta)
      }
    }

    const fromAcc = tx.accountId ? accountMap.get(tx.accountId) : undefined
    const toAcc = tx.transferAccountId ? accountMap.get(tx.transferAccountId) : undefined
    const expEffMonth = fromAcc?.type === 'credit_card'
      ? getInvoiceDueMonth(tx.date, fromAcc.statementClosingDay)
      : txMonth

    if (tx.type === 'transfer' && tx.transferAccountId && ccRunningDebt.has(tx.transferAccountId)) {
      addCardMovement(txMonth, tx.transferAccountId, 'payments', tx.amount)
    }
    if (ccRunningDebt.has(tx.accountId) && (tx.type !== 'transfer' || tx.accountId !== tx.transferAccountId)) {
      addCardMovement(expEffMonth, tx.accountId, 'charges', tx.type === 'income' ? -tx.amount : tx.amount)
    }

    // Receitas previstas e atividade por categoria.
    if (tx.type === 'income') {
      if (txMonth < curMonth) continue
      if (fromAcc?.type !== 'off_budget' && tx.categoryId) {
        let mMap = incomeByMonthCat.get(txMonth)
        if (!mMap) {
          mMap = new Map()
          incomeByMonthCat.set(txMonth, mMap)
        }
        addCatAmount(mMap, tx.categoryId, tx.amount)
      }
    } else if (tx.type === 'expense') {
      if (expEffMonth < curMonth || expEffMonth > month) continue
      if (fromAcc?.type !== 'off_budget') {
        if (tx.categoryId) {
          let mMap = expenseByMonthCat.get(expEffMonth)
          if (!mMap) {
            mMap = new Map()
            expenseByMonthCat.set(expEffMonth, mMap)
          }
          addCatAmount(mMap, tx.categoryId, tx.amount)
        } else if (expEffMonth > curMonth) {
          uncategorizedExpenseByMonth.set(expEffMonth, (uncategorizedExpenseByMonth.get(expEffMonth) ?? 0) + tx.amount)
        }
      }
    } else if (tx.type === 'transfer') {
      if (fromAcc?.type === 'off_budget' && toAcc?.type !== 'off_budget') {
        if (txMonth < curMonth) continue
        if (tx.categoryId) {
          let mMap = incomeByMonthCat.get(txMonth)
          if (!mMap) {
            mMap = new Map()
            incomeByMonthCat.set(txMonth, mMap)
          }
          addCatAmount(mMap, tx.categoryId, tx.amount)
        }
      } else if (fromAcc?.type !== 'off_budget' && toAcc?.type === 'off_budget') {
        if (expEffMonth < curMonth || expEffMonth > month) continue
        if (tx.categoryId) {
          let mMap = expenseByMonthCat.get(expEffMonth)
          if (!mMap) {
            mMap = new Map()
            expenseByMonthCat.set(expEffMonth, mMap)
          }
          addCatAmount(mMap, tx.categoryId, tx.amount)
        } else if (expEffMonth > curMonth) {
          uncategorizedExpenseByMonth.set(expEffMonth, (uncategorizedExpenseByMonth.get(expEffMonth) ?? 0) + tx.amount)
        }
      }
    }
  }

  // Semente = TBB real (Em Caixa) e TBB projetado (Com Previsto) do mês atual.
  const curPositiveAvailable = round(computePositiveAvailableFromMaps(curMonth, purchases.get(curMonth)))
  const reservedInvoiceDebt = new Map<string, number>()
  let curCCDebt = 0
  for (const [cardId, rawDebt] of ccRunningDebt) {
    const debt = round(rawDebt)
    const due = Math.max(0, debt)
    curCCDebt += due
    reservedInvoiceDebt.set(cardId, due)
    ccRunningDebt.set(cardId, Math.min(0, debt))
  }
  const { pending: curPending } = computeIncomeStatsFromMaps(curMonth, incomeByMonthCat.get(curMonth))

  const curRealTBB = round(checkingBalance) - round(scheduledCheckingOutflows) - curPositiveAvailable - curCCDebt
  let realSeed = curRealTBB
  let projSeed = curRealTBB + round(scheduledCheckingIncome) + round(curPending)

  // Último orçamento mensal conhecido para projetar meses sem orçamento próprio.
  const curTotals = monthBudgetTotals.get(curMonth) ?? { income: 0, expense: 0, hasExplicitBudget: false }
  let lastKnownIncome = curTotals.income
  let lastBudgetMonth = curMonth

  if ((!curTotals.hasExplicitBudget || (lastKnownIncome === 0 && curTotals.expense === 0)) && latestPriorBudgetMonth) {
    const priorTotals = monthBudgetTotals.get(latestPriorBudgetMonth)
    if (priorTotals) {
      lastKnownIncome = priorTotals.income
      lastBudgetMonth = latestPriorBudgetMonth
    }
  }

  // Iterar de curMonth+1 até o mês selecionado (inclusive) em O(M)
  let m = shiftMonth(curMonth, 1)
  let selectedMonthPositiveAvail = 0
  let selectedMonthTotalBudgeted = 0
  let selectedMonthTotalExpectedIncome = 0
  let selectedMonthPendingIncome = 0
  let selectedMonthCheckingIncome = 0
  let selectedMonthCheckingOutflows = 0
  let selectedMonthTotalSpent = 0
  let selectedMonthUncategorizedSpent = 0
  let selectedMonthInvoicesDue = 0
  let selectedMonthReleasedInvoiceReserves = 0
  let selectedMonthCardInvoices: BudgetSummary['cardInvoices'] = []
  let inheritedProjection: BudgetSummary['inheritedProjection']
  let rolloverReal = curRealTBB
  let rolloverProj = projSeed

  while (m <= month) {
    const mTotals = monthBudgetTotals.get(m) ?? { income: 0, expense: 0, hasExplicitBudget: false }

    const mIncomeStats = computeIncomeStatsFromMaps(m, incomeByMonthCat.get(m))
    const mCheckingIncome = round(checkingIncomeByMonth.get(m) ?? 0)
    const mCheckingOutflows = round(checkingOutflowsByMonth.get(m) ?? 0)
    const mActMap = expenseByMonthCat.get(m)
    const mPositiveAvail = round(computePositiveAvailableFromMaps(m, purchases.get(m)))

    let categorizedSpent = 0
    if (mActMap) {
      for (const [catId, spent] of mActMap.entries()) {
        if (!ignoredCategoryIds.has(catId)) categorizedSpent += spent
      }
    }
    const uncategorizedSpent = uncategorizedExpenseByMonth.get(m) ?? 0

    const movements = cardMovementsByMonth.get(m)
    let releasedInvoiceReserves = 0
    const cardInvoices = ccAccounts.map(acc => {
      const cardId = acc.id!
      const { charges = 0, payments = 0 } = movements?.get(cardId) ?? {}
      const alreadyReserved = reservedInvoiceDebt.get(cardId) ?? 0
      const paidFromPriorReserves = Math.min(alreadyReserved, round(payments))
      const balance = round((ccRunningDebt.get(cardId) ?? 0) + charges - (payments - paidFromPriorReserves))
      const remainingDue = Math.max(0, balance)
      // Pagamentos baixam primeiro a dívida já reservada em meses anteriores.
      releasedInvoiceReserves += paidFromPriorReserves
      reservedInvoiceDebt.set(cardId, round(alreadyReserved - paidFromPriorReserves + remainingDue))
      ccRunningDebt.set(cardId, Math.min(0, balance))
      return {
        accountId: cardId,
        accountName: acc.name,
        accountColor: acc.color,
        statementClosingDay: acc.statementClosingDay,
        paymentDueDay: acc.paymentDueDay,
        monthCharges: Math.max(0, round(charges)),
        monthPayments: round(payments),
        remainingDue,
        previousBalance: 0,
      }
    })
    const invoicesDue = round(cardInvoices.reduce((sum, invoice) => sum + invoice.remainingDue, 0))

    const useBaseline = !mTotals.hasExplicitBudget

    if (mTotals.hasExplicitBudget) {
      lastKnownIncome = mTotals.income
      lastBudgetMonth = m
    }

    const remainingLimits = useBaseline
      ? round(computePositiveAvailableFromMaps(lastBudgetMonth, purchases.get(m)))
      : mPositiveAvail
    const cashExpenseImpact = remainingLimits + mCheckingOutflows + invoicesDue - releasedInvoiceReserves
    const cashIncomeImpact = useBaseline
      ? Math.max(round(lastKnownIncome), mCheckingIncome)
      : round(mIncomeStats.pending) + mCheckingIncome

    if (m === month) {
      selectedMonthPositiveAvail = mPositiveAvail
      selectedMonthTotalBudgeted = mTotals.expense
      selectedMonthTotalExpectedIncome = mTotals.income
      selectedMonthPendingIncome = mIncomeStats.pending
      selectedMonthCheckingIncome = mCheckingIncome
      selectedMonthCheckingOutflows = mCheckingOutflows
      selectedMonthTotalSpent = categorizedSpent
      selectedMonthUncategorizedSpent = uncategorizedSpent
      selectedMonthInvoicesDue = invoicesDue
      selectedMonthReleasedInvoiceReserves = round(releasedInvoiceReserves)
      selectedMonthCardInvoices = cardInvoices
      if (useBaseline) {
        inheritedProjection = {
          income: round(cashIncomeImpact),
          reservedExpenses: round(remainingLimits),
        }
      }
      rolloverReal = realSeed
      rolloverProj = projSeed
    }

    realSeed = round(realSeed + mCheckingIncome - cashExpenseImpact)
    projSeed = round(projSeed + cashIncomeImpact - cashExpenseImpact)

    m = shiftMonth(m, 1)
  }

  const isolatedTBB =
    selectedMonthCheckingIncome + round(selectedMonthPendingIncome) -
    selectedMonthPositiveAvail -
    selectedMonthCheckingOutflows -
    selectedMonthInvoicesDue

  return {
    month,
    isFutureMonth: true,
    rolloverFromPreviousMonth: round(rolloverProj),
    rolloverCashFromPreviousMonth: round(rolloverReal),
    inheritedProjection,
    checkingBalance: round(checkingBalance),
    scheduledCheckingOutflows: selectedMonthCheckingOutflows,
    releasedInvoiceReserves: selectedMonthReleasedInvoiceReserves,
    positiveAvailable: round(selectedMonthPositiveAvail),
    totalIncome: round(selectedMonthCheckingIncome),
    totalExpectedIncome: round(selectedMonthTotalExpectedIncome),
    pendingExpectedIncome: round(selectedMonthPendingIncome),
    totalBudgeted: round(selectedMonthTotalBudgeted),
    totalSpent: round(selectedMonthTotalSpent),
    uncategorizedSpent: round(selectedMonthUncategorizedSpent),
    currentInvoicesDue: selectedMonthInvoicesDue,
    cardInvoices: selectedMonthCardInvoices,
    toBeBudgeted: round(realSeed),
    projectedToBeBudgeted: round(projSeed),
    isolatedToBeBudgeted: round(isolatedTBB),
    plannedNetResult: round(selectedMonthTotalExpectedIncome - selectedMonthTotalBudgeted),
    actualNetResult: round(selectedMonthCheckingIncome - selectedMonthTotalSpent),
  }
}

