import { toMonthKey, calculateActivityByCategory } from './budget'
import { isInitialSetupCategory, formatCurrency, formatDate } from '@/utils/format'
import i18n from '@/i18n'
import type { AccountingRegime } from '@/utils/accountingRegime'
import type {
  Transaction,
  Category,
  CategoryGroup,
  BudgetMonth,
  PendingIssue,
  Account,
  InstallmentGroup,
} from '@/types'

export function computeUncategorizedIssue(
  transactions: Transaction[],
  accounts?: Account[]
): PendingIssue | null {
  const accountMap = accounts ? new Map(accounts.map(a => [a.id!, a])) : undefined

  // Regra 1: Transações sem categoria (inclui receitas, despesas e transferências entre contas on-budget e off-budget)
  const uncategorized = transactions
    .filter(t => {
      if (t.categoryId) return false
      if (t.type === 'transfer') {
        if (!accountMap) return false
        const fromAcc = t.accountId ? accountMap.get(t.accountId) : undefined
        const toAcc = t.transferAccountId ? accountMap.get(t.transferAccountId) : undefined
        const isFromOnBudget = fromAcc && fromAcc.type !== 'off_budget'
        const isToOnBudget = toAcc && toAcc.type !== 'off_budget'
        // Transferência entre on-budget e off-budget afeta o orçamento e requer categoria
        const affectsBudget = (isFromOnBudget && !isToOnBudget) || (!isFromOnBudget && isToOnBudget)
        return affectsBudget
      }
      // Se for receita ou despesa em conta off-budget, NÃO requer categoria (apenas rastreamento patrimonial)
      if (accountMap && t.accountId) {
        const acc = accountMap.get(t.accountId)
        if (acc?.type === 'off_budget') {
          return false
        }
      }
      return true
    })
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())

  if (uncategorized.length === 0) return null

  return {
    id: 'uncategorized_txs',
    ruleId: 'uncategorized_transactions',
    title: i18n.t('budget.issues.uncategorizedTitle', { count: uncategorized.length }),
    description: i18n.t('budget.issues.uncategorizedDesc'),
    severity: 'warning',
    count: uncategorized.length,
    items: uncategorized.map(t => ({
      id: t.id!,
      title:
        t.payee ||
        (t.type === 'transfer'
          ? i18n.t('budget.issues.fallbackTransfer')
          : t.type === 'income'
            ? i18n.t('budget.issues.fallbackIncome')
            : i18n.t('budget.issues.fallbackExpense')),
      subtitle: formatDate(t.date),
      amount: t.amount,
      type: t.type,
      data: t,
    })),
  }
}

export function computeOverspentIssue(
  transactions: Transaction[],
  categories: Category[],
  categoryGroups: CategoryGroup[],
  budgetMonths: BudgetMonth[],
  accounts?: Account[],
  targetMonth?: string,
  regime: AccountingRegime = 'cash',
  installmentGroups: InstallmentGroup[] = []
): PendingIssue | null {
  // Regra 2: Categorias estouradas / sem cobertura no mês ativo (não aplicável a meses finalizados)
  const curMonth = toMonthKey(new Date())
  const activeMonth = targetMonth || curMonth
  if (activeMonth < curMonth) {
    return null
  }
  const activityMap = calculateActivityByCategory(transactions, activeMonth, accounts, regime, installmentGroups)
  const budgetByCategory = new Map(
    budgetMonths
      .filter(b => b.month === activeMonth && (b.budgetType || 'cash') === regime)
      .map(b => [b.categoryId, b.budgeted])
  )
  const categoryMap = new Map(categories.map(c => [c.id!, c]))
  const groupMap = new Map(categoryGroups.map(g => [g.id!, g]))

  const overspent: Array<{ id: string; title: string; subtitle: string; amount: number }> = []

  for (const [catId, spent] of activityMap.entries()) {
    const budgeted = budgetByCategory.get(catId) ?? 0
    const cat = categoryMap.get(catId)
    const grp = cat ? groupMap.get(cat.groupId) : undefined
    if (cat && isInitialSetupCategory(cat.name, grp?.name)) continue
    if (spent > budgeted + 0.005 && cat && !cat.isHidden) {
      const excess = Math.round((spent - budgeted) * 100) / 100
      overspent.push({
        id: catId,
        title: cat.name,
        subtitle: i18n.t('budget.issues.overspentItemSubtitle', {
          budgeted: formatCurrency(budgeted),
          spent: formatCurrency(spent),
          excess: formatCurrency(excess),
        }),
        amount: excess,
      })
    }
  }

  if (overspent.length === 0) return null

  return {
    id: 'overspent_categories',
    ruleId: 'overspent_categories',
    title: i18n.t('budget.issues.overspentTitle', { count: overspent.length }),
    description: i18n.t('budget.issues.overspentDesc', {
      regime:
        regime === 'accrual'
          ? i18n.t('budget.regime.accrualLabel')
          : i18n.t('budget.regime.cashLabel'),
    }),
    severity: 'error',
    count: overspent.length,
    items: overspent,
  }
}

export function computePendingIssues(
  transactions: Transaction[],
  categories: Category[],
  categoryGroups: CategoryGroup[],
  budgetMonths: BudgetMonth[],
  accounts?: Account[],
  targetMonth?: string,
  regime: AccountingRegime = 'cash',
  installmentGroups: InstallmentGroup[] = []
): PendingIssue[] {
  const issues: PendingIssue[] = []

  const uncategorizedIssue = computeUncategorizedIssue(transactions, accounts)
  if (uncategorizedIssue) issues.push(uncategorizedIssue)

  const overspentIssue = computeOverspentIssue(
    transactions,
    categories,
    categoryGroups,
    budgetMonths,
    accounts,
    targetMonth,
    regime,
    installmentGroups
  )
  if (overspentIssue) issues.push(overspentIssue)

  return issues
}
