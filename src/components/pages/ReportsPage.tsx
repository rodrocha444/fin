// src/components/pages/ReportsPage.tsx — Página de Relatórios Financeiros com Evolução Temporal, Detalhamento e Ocultação de Categorias
import { useState, useMemo, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  TrendingUp,
  TrendingDown,
  Settings,
} from 'lucide-react'
import { useMonthlyNetWorthVariation } from '@/hooks/useNetWorthHistory'
import { useFinancialData } from '@/context/FinancialDataContext'
import { formatCurrency, formatMonthLabel, currentMonth, shiftMonth } from '@/utils/format'
import { useAccountingPeriod } from '@/utils/accountingPeriod'
import {
  type AccountingRegime,
  getSavedAccountingRegime,
  saveAccountingRegime,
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
import ReportSettingsModal, { type ReportSettingsTab } from '@/components/organisms/ReportSettingsModal'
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
  const [month, setMonth] = useState(() => currentMonth())
  const [regime, setRegime] = useState<AccountingRegime>(() => getSavedAccountingRegime())
  const [modalState, setModalState] = useState<TransactionsModalState | null>(null)
  const [settingsModal, setSettingsModal] = useState<{ isOpen: boolean; tab: ReportSettingsTab }>({
    isOpen: false,
    tab: 'regime',
  })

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

  const handleRegimeChange = (newRegime: AccountingRegime) => {
    setRegime(newRegime)
    saveAccountingRegime(newRegime)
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

  const handleResetAllHidden = () => {
    setHiddenCategoryIds(new Set())
    saveReportHiddenCategories([])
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
      regime,
      hiddenCategoryIds,
      accounts
    )
    return buildExpensePieItems(expenseMap, categoryGroups, categories)
  }, [transactions, installmentGroups, month, regime, hiddenCategoryIds, categoryGroups, categories, accounts])

  // ── 2. Itens de Receita do Mês para o Gráfico de Pizza/Barras ────────────────
  const incomePieItems: CategoryPieItem[] = useMemo(() => {
    const incomeMap = calculateReportIncomeByCategory(
      transactions,
      installmentGroups,
      month,
      regime,
      hiddenCategoryIds,
      accounts
    )
    return buildIncomePieItems(incomeMap, categoryGroups, categories)
  }, [transactions, installmentGroups, month, regime, hiddenCategoryIds, categoryGroups, categories, accounts])

  // ── 3. Abertura do Modal de Transações por Categoria ─────────────────────────
  const handleCategorySelect = (item: CategoryPieItem, type: 'expense' | 'income') => {
    const catTxs = getReportTransactionsForMonth(
      transactions,
      installmentGroups,
      month,
      regime,
      {
        type,
        categoryId: item.id,
      },
      accounts
    )

    const monthLabel = formatMonthLabel(month)
    const regimeLabel = regime === 'accrual' ? 'Data da Compra' : 'Por Fatura'

    setModalState({
      isOpen: true,
      title: item.name,
      description: `Lançamentos de ${item.name} em ${monthLabel} (${regimeLabel})`,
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
      regime,
      {
        type,
        categoryId,
        hiddenCategoryIds,
      },
      accounts
    )

    const monthLabel = formatMonthLabel(barMonth)
    const regimeLabel = regime === 'accrual' ? 'Data da Compra' : 'Por Fatura'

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
      description = `Lançamentos de ${catName} em ${monthLabel} (${regimeLabel})`
    } else {
      title = type === 'expense' ? `Despesas de ${monthLabel}` : `Receitas de ${monthLabel}`
      description = `Todas as ${
        type === 'expense' ? 'despesas' : 'receitas'
      } de ${monthLabel} (${regimeLabel})`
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
        description="Acompanhe a evolução do seu patrimônio, distribuição de receitas e despesas por categoria e alternância entre regime de caixa e competência."
      />
    )
  }

  return (
    <div className="fade-in pb-16 bg-slate-950 min-h-full">
      {/* ── Header com Seletor de Mês e Configurações ──────────────────────── */}
      <div className="px-3 sm:px-6 py-2.5 border-b border-slate-800 bg-slate-900 sticky top-0 z-20">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div aria-hidden="true" />

          {/* Seletor de Mês */}
          <MonthNavigator
            month={month}
            onChangeMonth={setMonth}
            minMonth={startMonth}
            maxMonth={shiftMonth(currentMonth(), 12)}
            nextDisabledTitle="Limite de 12 meses no futuro atingido"
            size="lg"
            showStatusBadge
          />

          {/* Botão de Configurações dos Relatórios (Regime e Filtro de Categorias) */}
          <button
            type="button"
            onClick={() => setSettingsModal({ isOpen: true, tab: 'regime' })}
            className={`relative justify-self-end h-8 w-8 flex items-center justify-center rounded-lg border transition-all flex-shrink-0 cursor-pointer ${
              hiddenCategoryIds.size > 0
                ? 'bg-rose-950/50 text-rose-300 border-rose-800/60 hover:bg-rose-900/40 shadow-sm'
                : 'bg-slate-950/80 text-slate-400 border-slate-800 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
            title={`Configurações dos relatórios (${regime === 'accrual' ? 'Competência' : 'Caixa'}${
              hiddenCategoryIds.size > 0 ? ` · ${hiddenCategoryIds.size} oculta(s)` : ''
            })`}
            aria-label="Configurações dos relatórios"
          >
            <Settings className="w-4 h-4" />
            {hiddenCategoryIds.size > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 flex items-center justify-center text-[9px] font-extrabold rounded-full bg-rose-500 text-white leading-none shadow-sm">
                {hiddenCategoryIds.size}
              </span>
            )}
          </button>
        </div>
      </div>

      <div className="p-3 sm:p-5 space-y-4 sm:space-y-5">
        {/* ── Resumo: Variação de Patrimônio no Mês ─────────────────────────── */}
        <div className="card !p-3.5 sm:!p-4 bg-slate-900 border border-slate-800 space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-400">Variação de Patrimônio</span>
              <div
                className={`p-1.5 rounded-lg border ${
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

        {/* ── Gráficos de Barras de Evolução Temporal de Despesas e Receitas ────── */}
        <MonthlyEvolutionCard
          currentActiveMonth={month}
          regime={regime}
          hiddenCategoryIds={hiddenCategoryIds}
          onSelectMonthBar={handleMonthBarSelect}
          onMonthChange={setMonth}
        />

        {/* ── Gráfico Unificado de Distribuição por Categoria (Despesas / Receitas) ─ */}
        <CategoryPieCard
          expenseItems={expensePieItems}
          incomeItems={incomePieItems}
          monthLabel={formatMonthLabel(month)}
          onSelectCategory={handleCategorySelect}
          onToggleHideCategory={handleToggleHideCategory}
          onOpenHiddenManager={() => setSettingsModal({ isOpen: true, tab: 'categories' })}
          hiddenCount={hiddenCategoryIds.size}
        />

        {/* ── Fluxo Detalhado por Conta (No Orçamento e Fora do Orçamento) ─────── */}
        <AccountFlowBreakdownCard
          month={month}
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
          regime={regime}
          onClose={() => setModalState(null)}
        />
      )}

      {/* ── Modal de Configurações dos Relatórios (Regime + Categorias) ───────── */}
      <ReportSettingsModal
        isOpen={settingsModal.isOpen}
        initialTab={settingsModal.tab}
        regime={regime}
        onRegimeChange={handleRegimeChange}
        hiddenCategoryIds={hiddenCategoryIds}
        onToggleCategory={handleToggleHideCategory}
        onHideMultiple={handleHideMultiple}
        onShowMultiple={handleShowMultiple}
        onResetAll={handleResetAllHidden}
        onClose={() => setSettingsModal(prev => ({ ...prev, isOpen: false }))}
      />
    </div>
  )
}
