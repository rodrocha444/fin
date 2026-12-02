// src/components/pages/ReportsPage.tsx — Página de Relatórios Financeiros com Evolução Temporal, Detalhamento e Ocultação de Categorias
import { useState, useMemo, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  TrendingUp,
  TrendingDown,
  Filter,
} from 'lucide-react'
import { useMonthlyNetWorthVariation } from '@/hooks/useNetWorthHistory'
import { useFinancialData } from '@/context/FinancialDataContext'
import { formatCurrency, formatMonthLabel, currentMonth } from '@/utils/format'
import { useAccountingPeriod } from '@/utils/accountingPeriod'
import {
  getSavedReportHiddenCategories,
  saveReportHiddenCategories,
  syncReportHiddenCategoriesWithRemote,
  REPORT_HIDDEN_CATEGORIES_EVENT_KEY,
  REPORT_HIDDEN_CATEGORIES_STORAGE_KEY,
  calculateReportExpensesByCategory,
  calculateReportIncomeByCategory,
  buildExpensePieItems,
  buildIncomePieItems,
  getReportTransactionsForMonth,
} from '@/utils/accountingRegime'
import MonthNavigator from '@/components/atoms/MonthNavigator'
import CategoryPieCard, { type CategoryPieItem } from '@/components/molecules/CategoryPieCard'
import MonthlyEvolutionCard from '@/components/organisms/MonthlyEvolutionCard'
import CategoryTransactionsModal from '@/components/organisms/CategoryTransactionsModal'
import ReportSettingsModal from '@/components/organisms/ReportSettingsModal'
import AdvancedFinancialChart from '@/components/organisms/AdvancedFinancialChart'
import AccountFlowBreakdownCard, { type AccountFlowRow } from '@/components/organisms/AccountFlowBreakdownCard'
import ProGateCard from '@/components/molecules/ProGateCard'
import { usePlan } from '@/hooks/usePlan'
import type { Transaction } from '@/types'

interface TransactionsModalState {
  isOpen: boolean
  title: string
  description?: string
  month: string
  transactions: Transaction[]
  isIncome: boolean
  categoryId?: string
}

export default function ReportsPage() {
  const navigate = useNavigate()
  const { canAccessReports } = usePlan()
  const todayMonth = currentMonth()
  const [month, setMonth] = useState(() => currentMonth())
  const [modalState, setModalState] = useState<TransactionsModalState | null>(null)
  const [isCategoryFilterOpen, setIsCategoryFilterOpen] = useState(false)

  // Categorias ocultadas especificamente dos relatórios
  const [hiddenCategoryIds, setHiddenCategoryIds] = useState<Set<string>>(
    () => new Set(getSavedReportHiddenCategories())
  )

  // Mantém categorias ocultas sincronizadas com a nuvem e outras abas
  useEffect(() => {
    void syncReportHiddenCategoriesWithRemote().then(ids => {
      setHiddenCategoryIds(new Set(ids))
    })

    const handleHiddenChanged = (e: Event) => {
      const detailIds = (e as CustomEvent<{ ids?: string[] }>).detail?.ids
      setHiddenCategoryIds(new Set(detailIds ?? getSavedReportHiddenCategories()))
    }

    const handleStorage = (e: StorageEvent) => {
      if (e.key === REPORT_HIDDEN_CATEGORIES_STORAGE_KEY) {
        setHiddenCategoryIds(new Set(getSavedReportHiddenCategories()))
      }
    }

    window.addEventListener(REPORT_HIDDEN_CATEGORIES_EVENT_KEY, handleHiddenChanged)
    window.addEventListener('storage', handleStorage)
    return () => {
      window.removeEventListener(REPORT_HIDDEN_CATEGORIES_EVENT_KEY, handleHiddenChanged)
      window.removeEventListener('storage', handleStorage)
    }
  }, [])

  const {
    accounts = [],
    transactions = [],
    categories = [],
    categoryGroups = [],
    installmentGroups = [],
    debtAccounts = [],
    debtItems = [],
  } = useFinancialData()

  const monthlyVariation = useMonthlyNetWorthVariation(month)

  const handleMonthChange = (nextMonth: string) => {
    const maxAllowed = currentMonth()
    setMonth(nextMonth > maxAllowed ? maxAllowed : nextMonth)
  }

  // Ações de ocultar / exibir categorias dos relatórios
  const handleToggleHideCategory = (id: string) => {
    setHiddenCategoryIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      saveReportHiddenCategories(Array.from(next))
      return next
    })
  }

  const handleHideMultiple = (ids: string[]) => {
    setHiddenCategoryIds(prev => {
      const next = new Set(prev)
      ids.forEach(id => next.add(id))
      saveReportHiddenCategories(Array.from(next))
      return next
    })
  }

  const handleShowMultiple = (ids: string[]) => {
    setHiddenCategoryIds(prev => {
      const next = new Set(prev)
      ids.forEach(id => next.delete(id))
      saveReportHiddenCategories(Array.from(next))
      return next
    })
  }

  // ── 5. Abertura do Modal de Transações por Conta (Fluxo Detalhado) ──────────
  const handleAccountFlowSelect = (row: AccountFlowRow, periodLabel: string) => {
    setModalState({
      isOpen: true,
      title: row.name,
      description: `Movimentações em ${row.name} (${periodLabel})`,
      month,
      transactions: row.transactions,
      isIncome: row.netChange >= 0,
    })
  }

  const { startMonth } = useAccountingPeriod()

  const variationValue = monthlyVariation?.variation ?? 0
  const isPositiveVariation = variationValue >= 0
  const onBudgetVariation = monthlyVariation?.onBudgetVariation ?? 0
  const offBudgetVariation = monthlyVariation?.offBudgetVariation ?? 0

  // ── 1. Itens de Despesa do Mês para o Gráfico de Pizza/Barras ────────────────
  const expensePieItems: CategoryPieItem[] = useMemo(() => {
    const expenseMap = calculateReportExpensesByCategory(
      transactions,
      installmentGroups,
      month,
      'accrual',
      hiddenCategoryIds,
      accounts
    )
    return buildExpensePieItems(expenseMap, categoryGroups, categories)
  }, [transactions, installmentGroups, month, hiddenCategoryIds, categoryGroups, categories, accounts])

  // ── 2. Itens de Receita do Mês para o Gráfico de Pizza/Barras ────────────────
  const incomePieItems: CategoryPieItem[] = useMemo(() => {
    const incomeMap = calculateReportIncomeByCategory(
      transactions,
      installmentGroups,
      month,
      'accrual',
      hiddenCategoryIds,
      accounts
    )
    return buildIncomePieItems(incomeMap, categoryGroups, categories)
  }, [transactions, installmentGroups, month, hiddenCategoryIds, categoryGroups, categories, accounts])

  // ── 3. Abertura do Modal de Transações por Categoria ─────────────────────────
  const handleCategorySelect = (item: CategoryPieItem, type: 'expense' | 'income') => {
    const catTxs = getReportTransactionsForMonth(
      transactions,
      installmentGroups,
      month,
      'accrual',
      {
        type,
        categoryId: item.id,
      },
      accounts
    )

    const monthLabel = formatMonthLabel(month)

    setModalState({
      isOpen: true,
      title: item.name,
      description: `Lançamentos de ${item.name} em ${monthLabel}`,
      month,
      transactions: catTxs,
      isIncome: type === 'income',
      categoryId: item.id,
    })
  }

  // ── 4. Abertura do Modal de Transações por Barra Mensal ──────────────────────
  const handleMonthBarSelect = (
    barMonth: string,
    type: 'expense' | 'income',
    categoryId?: string
  ) => {
    const monthTxs = getReportTransactionsForMonth(
      transactions,
      installmentGroups,
      barMonth,
      'accrual',
      {
        type,
        categoryId,
        hiddenCategoryIds,
      },
      accounts
    )

    const monthLabel = formatMonthLabel(barMonth)

    let title: string
    let description: string

    if (categoryId) {
      const catObj = categories.find(c => c.id === categoryId)
      const catName =
        catObj?.name ||
        (categoryId.startsWith('payee_')
          ? categoryId.replace(/^payee_/, '')
          : categoryId.startsWith('uncategorized')
          ? 'Sem Categoria'
          : categoryId)
      title = catName
      description = `Lançamentos de ${catName} em ${monthLabel}`
    } else {
      title = type === 'expense' ? `Despesas de ${monthLabel}` : `Receitas de ${monthLabel}`
      description = `Todas as ${
        type === 'expense' ? 'despesas' : 'receitas'
      } de ${monthLabel}`
    }

    setModalState({
      isOpen: true,
      title,
      description,
      month: barMonth,
      transactions: monthTxs,
      isIncome: type === 'income',
      categoryId,
    })
  }

  if (!canAccessReports) {
    return (
      <ProGateCard
        title="Relatórios Financeiros Avançados"
        description="Acompanhe a evolução do seu patrimônio, distribuição de receitas e despesas por categoria e análise detalhada por conta."
      />
    )
  }

  return (
    <div className="fade-in bg-slate-950 min-h-full">
      {/* ── Header com Filtro de Categorias ────────────────────────────────── */}
      <div className="px-3 sm:px-6 py-2.5 border-b border-slate-800 bg-slate-900 sticky top-0 z-20">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-sm sm:text-base font-bold text-slate-100">Relatórios</h1>

          {/* Botão de Filtro de Categorias dos Relatórios */}
          <button
            type="button"
            onClick={() => setIsCategoryFilterOpen(true)}
            className={`relative h-8 px-2.5 flex items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-all flex-shrink-0 cursor-pointer ${
              hiddenCategoryIds.size > 0
                ? 'bg-rose-950 text-rose-300 border-rose-800 hover:bg-rose-900 shadow-sm'
                : 'bg-slate-950 text-slate-300 border-slate-800 hover:text-slate-100 hover:bg-slate-800'
            }`}
            title={
              hiddenCategoryIds.size > 0
                ? `Filtrar categorias (${hiddenCategoryIds.size} ${hiddenCategoryIds.size === 1 ? 'oculta' : 'ocultas'})`
                : 'Filtrar categorias dos relatórios'
            }
            aria-label="Filtrar categorias dos relatórios"
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Categorias</span>
            {hiddenCategoryIds.size > 0 && (
              <span className="min-w-[16px] h-4 px-1 flex items-center justify-center text-[10px] font-extrabold rounded-full bg-rose-500 text-white leading-none">
                {hiddenCategoryIds.size}
              </span>
            )}
          </button>
        </div>
      </div>

      <div className="p-3 sm:p-5 space-y-4 sm:space-y-5">
        {/* ── Resumo: Variação de Patrimônio no Mês ─────────────────────────── */}
        <div className="card report-card !p-3.5 sm:!p-4 border border-slate-800 space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <div
                  className={`p-1.5 rounded-lg border flex-shrink-0 ${
                    isPositiveVariation
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                      : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                  }`}
                >
                  {isPositiveVariation ? (
                    <TrendingUp className="w-3.5 h-3.5" />
                  ) : (
                    <TrendingDown className="w-3.5 h-3.5" />
                  )}
                </div>
                <span className="text-xs sm:text-sm font-semibold text-slate-200 leading-tight">
                  Variação de Patrimônio
                </span>
              </div>

              <MonthNavigator
                month={month}
                onChangeMonth={handleMonthChange}
                minMonth={startMonth}
                maxMonth={todayMonth}
                nextDisabledTitle="Não é possível visualizar meses futuros nos relatórios"
              />
            </div>
            <div className="flex items-baseline gap-2 flex-wrap">
              <p
                className={`text-lg sm:text-2xl font-extrabold tabular-nums ${
                  !monthlyVariation
                    ? 'text-slate-400'
                    : variationValue > 0
                    ? 'text-emerald-400'
                    : variationValue < 0
                    ? 'text-rose-400'
                    : 'text-slate-100'
                }`}
              >
                {monthlyVariation
                  ? `${variationValue > 0 ? '+' : ''}${formatCurrency(variationValue)}`
                  : '—'}
              </p>
              {monthlyVariation && monthlyVariation.startNetWorth !== 0 && (
                <span
                  className={`text-[11px] font-bold px-1.5 py-0.5 rounded-md border tabular-nums ${
                    isPositiveVariation
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                      : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                  }`}
                >
                  {monthlyVariation.variationPct > 0 ? '+' : ''}
                  {monthlyVariation.variationPct.toFixed(1)}%
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-slate-800/80">
            {/* Contas no Orçamento */}
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 space-y-1">
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 flex-shrink-0" />
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 truncate">
                  No Orçamento
                </span>
              </div>
              <div className="flex items-baseline gap-1.5 flex-wrap">
                <p
                  className={`text-sm sm:text-base font-extrabold tabular-nums ${
                    !monthlyVariation
                      ? 'text-slate-400'
                      : onBudgetVariation > 0
                      ? 'text-emerald-400'
                      : onBudgetVariation < 0
                      ? 'text-rose-400'
                      : 'text-slate-100'
                  }`}
                >
                  {monthlyVariation
                    ? `${onBudgetVariation > 0 ? '+' : ''}${formatCurrency(onBudgetVariation)}`
                    : '—'}
                </p>
                {monthlyVariation && monthlyVariation.startOnBudget !== 0 && (
                  <span
                    className={`text-[10px] font-bold px-1 py-0.5 rounded border tabular-nums ${
                      onBudgetVariation >= 0
                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                        : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                    }`}
                  >
                    {monthlyVariation.onBudgetVariationPct > 0 ? '+' : ''}
                    {monthlyVariation.onBudgetVariationPct.toFixed(1)}%
                  </span>
                )}
              </div>
            </div>

            {/* Contas Fora do Orçamento */}
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 space-y-1">
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 flex-shrink-0" />
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 truncate">
                  Fora do Orçamento
                </span>
              </div>
              <div className="flex items-baseline gap-1.5 flex-wrap">
                <p
                  className={`text-sm sm:text-base font-extrabold tabular-nums ${
                    !monthlyVariation
                      ? 'text-slate-400'
                      : offBudgetVariation > 0
                      ? 'text-emerald-400'
                      : offBudgetVariation < 0
                      ? 'text-rose-400'
                      : 'text-slate-100'
                  }`}
                >
                  {monthlyVariation
                    ? `${offBudgetVariation > 0 ? '+' : ''}${formatCurrency(offBudgetVariation)}`
                    : '—'}
                </p>
                {monthlyVariation && monthlyVariation.startOffBudget !== 0 && (
                  <span
                    className={`text-[10px] font-bold px-1 py-0.5 rounded border tabular-nums ${
                      offBudgetVariation >= 0
                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                        : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                    }`}
                  >
                    {monthlyVariation.offBudgetVariationPct > 0 ? '+' : ''}
                    {monthlyVariation.offBudgetVariationPct.toFixed(1)}%
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ── Gráfico Unificado de Distribuição por Categoria (Despesas / Receitas) ─ */}
        <CategoryPieCard
          expenseItems={expensePieItems}
          incomeItems={incomePieItems}
          month={month}
          onChangeMonth={handleMonthChange}
          minMonth={startMonth}
          maxMonth={todayMonth}
          monthLabel={formatMonthLabel(month)}
          onSelectCategory={handleCategorySelect}
          onToggleHideCategory={handleToggleHideCategory}
          onOpenHiddenManager={() => setIsCategoryFilterOpen(true)}
          hiddenCount={hiddenCategoryIds.size}
        />

        {/* ── Fluxo Detalhado por Conta (No Orçamento e Fora do Orçamento) ─────── */}
        <AccountFlowBreakdownCard
          month={month}
          onChangeMonth={handleMonthChange}
          minMonth={startMonth}
          maxMonth={todayMonth}
          accounts={accounts}
          transactions={transactions}
          installmentGroups={installmentGroups}
          debtAccounts={debtAccounts}
          debtItems={debtItems}
          onSelectAccount={handleAccountFlowSelect}
          onSelectDebtAccount={d => {
            if (d.id) navigate(`/debts/${d.id}`)
          }}
        />

        {/* ── Gráficos de Barras de Evolução Temporal de Despesas e Receitas ────── */}
        <MonthlyEvolutionCard
          hiddenCategoryIds={hiddenCategoryIds}
          onSelectMonthBar={handleMonthBarSelect}
        />

        {/* ── Terminal de Evolução e Análise Financeira ────────────────────────── */}
        <AdvancedFinancialChart />
      </div>

      {/* ── Modal de Transações Detalhadas ao Clicar em Qualquer Seção ────────── */}
      {modalState && modalState.isOpen && (
        <CategoryTransactionsModal
          category={modalState.categoryId ? { id: modalState.categoryId, name: modalState.title } : undefined}
          month={modalState.month}
          isIncome={modalState.isIncome}
          customTransactions={modalState.transactions}
          customTitle={modalState.title}
          customDescription={modalState.description}
          regime="accrual"
          onClose={() => setModalState(null)}
        />
      )}

      {/* ── Modal de Filtro de Categorias dos Relatórios ──────────────────────── */}
      <ReportSettingsModal
        isOpen={isCategoryFilterOpen}
        hiddenCategoryIds={hiddenCategoryIds}
        onToggleCategory={handleToggleHideCategory}
        onHideMultiple={handleHideMultiple}
        onShowMultiple={handleShowMultiple}
        onClose={() => setIsCategoryFilterOpen(false)}
      />
    </div>
  )
}
