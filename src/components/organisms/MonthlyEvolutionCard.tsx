// src/components/organisms/MonthlyEvolutionCard.tsx — Gráfico de Barras de Evolução Temporal com Divisão por Categorias e Altura Estendida
import { useState, useMemo } from 'react'
import { useTranslation, Trans } from 'react-i18next'
import {
  BarChart3,
  Layers,
  ArrowDownRight,
  ArrowUpRight,
  Info,
  Filter,
  X,
  Sparkles,
} from 'lucide-react'
import {
  format,
  subMonths,
  startOfYear,
  parseISO,
  addMonths,
} from 'date-fns'
import { useFinancialData } from '@/context/FinancialDataContext'
import { formatCurrency } from '@/utils/format'
import { useAccountingStartDate } from '@/utils/accountingPeriod'
import {
  calculateMonthlyEvolution,
  type MonthlyEvolutionItem,
} from '@/utils/accountingRegime'
import BarChart, { type BarChartItem, type BarChartSegment } from '@/components/atoms/BarChart'
import Select, { type SelectGroup } from '@/components/atoms/Select'

type TimeRangePreset = '6m' | '12m' | 'ytd' | 'all'
type EvolutionViewMode = 'expense' | 'income' | 'comparative'

interface MonthlyEvolutionCardProps {
  currentActiveMonth?: string
  hiddenCategoryIds?: Set<string>
  onSelectMonthBar: (month: string, type: 'expense' | 'income', categoryId?: string) => void
  onMonthChange?: (month: string) => void
}

export default function MonthlyEvolutionCard({
  currentActiveMonth,
  hiddenCategoryIds,
  onSelectMonthBar,
  onMonthChange,
}: MonthlyEvolutionCardProps) {
  const { t, i18n } = useTranslation()
  const [rangePreset, setRangePreset] = useState<TimeRangePreset>('6m')
  const [viewMode, setViewMode] = useState<EvolutionViewMode>('expense')
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('')
  const [isStackedView, setIsStackedView] = useState<boolean>(true)

  const {
    accounts = [],
    transactions = [],
    installmentGroups = [],
    categories = [],
    categoryGroups = [],
  } = useFinancialData()

  // Lista de categorias disponíveis para filtro no modo atual
  const availableCategoryOptions = useMemo(() => {
    const list: Array<{ id: string; name: string; groupName?: string }> = []
    const hiddenSet = hiddenCategoryIds ?? new Set()
    const groupMap = new Map(categoryGroups.map(g => [g.id!, g]))
    const catMap = new Map(categories.map(c => [c.id!, c]))
    const accountMap = new Map(accounts.map(a => [a.id!, a]))

    const isIncomeGroup = (g?: { name?: string; type?: string }) => {
      if (!g) return false
      if (g.type === 'income') return true
      const lower = (g.name || '').toLowerCase()
      return (
        lower.includes('renda') ||
        lower.includes('receita') ||
        lower.includes('ganho') ||
        lower.includes('entrada') ||
        lower.includes('income') ||
        lower.includes('earning') ||
        lower.includes('salary') ||
        lower.includes('ingreso') ||
        lower.includes('salario')
      )
    }

    if (viewMode === 'expense') {
      const expenseGroups = categoryGroups.filter(g => !isIncomeGroup(g))
      for (const group of expenseGroups) {
        if (group.isHidden) continue
        const groupCats = categories.filter(c => c.groupId === group.id && !c.isHidden)
        for (const cat of groupCats) {
          if (!cat.id || hiddenSet.has(cat.id)) continue
          list.push({ id: cat.id, name: cat.name, groupName: group.name })
        }
      }
      if (!hiddenSet.has('uncategorized_expense')) {
        list.push({ id: 'uncategorized_expense', name: t('reports.page.uncategorizedExpenses') })
      }
    } else if (viewMode === 'income') {
      const incomeGroups = categoryGroups.filter(isIncomeGroup)
      for (const group of incomeGroups) {
        if (group.isHidden) continue
        const groupCats = categories.filter(c => c.groupId === group.id && !c.isHidden)
        for (const cat of groupCats) {
          if (!cat.id || hiddenSet.has(cat.id)) continue
          list.push({ id: cat.id, name: cat.name, groupName: group.name })
        }
      }
      if (!hiddenSet.has('uncategorized_income')) {
        list.push({ id: 'uncategorized_income', name: t('reports.page.uncategorizedIncome') })
      }
    }

    // Inclusão de quaisquer outras categorias cadastradas correspondentes ao modo
    for (const cat of categories) {
      if (!cat.id || hiddenSet.has(cat.id) || list.some(item => item.id === cat.id)) continue
      const grp = groupMap.get(cat.groupId)
      const isInc = isIncomeGroup(grp)
      if ((viewMode === 'income' && isInc) || (viewMode === 'expense' && !isInc)) {
        list.push({
          id: cat.id,
          name: cat.name,
          groupName: grp?.name || (viewMode === 'income' ? t('reports.page.incomeGroupFallback') : t('reports.page.generalGroup')),
        })
      }
    }

    // Inclusão dinâmica a partir de transações registradas para garantir que NENHUMA categoria usada fique de fora
    for (const tx of transactions) {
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

      if (viewMode === 'income' && isInc) {
        if (tx.categoryId && !hiddenSet.has(tx.categoryId) && !list.some(item => item.id === tx.categoryId)) {
          const cat = catMap.get(tx.categoryId)
          const grp = cat?.groupId ? groupMap.get(cat.groupId) : undefined
          list.push({
            id: tx.categoryId,
            name: cat?.name || t('reports.page.miscCategory'),
            groupName: grp?.name || t('reports.page.incomeGroupFallback'),
          })
        } else if (!tx.categoryId && tx.payee) {
          const payeeKey = `payee_${tx.payee}`
          if (!hiddenSet.has(payeeKey) && !list.some(item => item.id === payeeKey)) {
            list.push({
              id: payeeKey,
              name: tx.payee,
              groupName: t('reports.page.byPayeeGroup'),
            })
          }
        }
      } else if (viewMode === 'expense' && isExp) {
        if (tx.categoryId && !hiddenSet.has(tx.categoryId) && !list.some(item => item.id === tx.categoryId)) {
          const cat = catMap.get(tx.categoryId)
          const grp = cat?.groupId ? groupMap.get(cat.groupId) : undefined
          list.push({
            id: tx.categoryId,
            name: cat?.name || t('reports.page.miscCategory'),
            groupName: grp?.name || t('reports.page.expensesGroupFallback'),
          })
        }
      }
    }

    return list
  }, [viewMode, categoryGroups, categories, hiddenCategoryIds, transactions, accounts, t])

  // Agrupa as categorias disponíveis pelo grupo de categorias para o componente Select
  const categorySelectGroups = useMemo<SelectGroup[]>(() => {
    const groupMap = new Map<string, SelectGroup['options']>()
    const ungrouped: SelectGroup['options'] = []

    for (const opt of availableCategoryOptions) {
      if (opt.groupName) {
        const list = groupMap.get(opt.groupName)
        const item = { value: opt.id, label: opt.name }
        if (list) list.push(item)
        else groupMap.set(opt.groupName, [item])
      } else {
        ungrouped.push({ value: opt.id, label: opt.name })
      }
    }

    const result: SelectGroup[] = Array.from(groupMap.entries()).map(([label, options]) => ({
      label,
      options,
    }))

    if (ungrouped.length > 0) {
      result.push({ label: t('reports.page.othersGroup'), options: ungrouped })
    }

    return result
  }, [availableCategoryOptions, t])

  // Nome da categoria atualmente selecionada
  const selectedCategoryObj = useMemo(() => {
    if (!selectedCategoryId) return null
    if (selectedCategoryId === 'uncategorized_expense') {
      return { id: 'uncategorized_expense', name: t('reports.page.uncategorized') }
    }
    if (selectedCategoryId === 'uncategorized_income') {
      return { id: 'uncategorized_income', name: t('reports.page.uncategorized') }
    }
    if (selectedCategoryId.startsWith('payee_')) {
      const payeeName = selectedCategoryId.replace(/^payee_/, '')
      return { id: selectedCategoryId, name: payeeName }
    }
    const cat = categories.find(c => c.id === selectedCategoryId)
    if (cat) return cat
    const opt = availableCategoryOptions.find(o => o.id === selectedCategoryId)
    if (opt) return { id: opt.id, name: opt.name }
    return { id: selectedCategoryId, name: selectedCategoryId }
  }, [selectedCategoryId, categories, availableCategoryOptions, t])

  const accStart = useAccountingStartDate()

  // Gera a lista de meses com base no preset selecionado (sempre até o mês atual, sem meses futuros)
  const monthsList = useMemo(() => {
    const today = new Date()
    const referenceDate = parseISO(`${format(today, 'yyyy-MM')}-01`)

    let start: Date
    const end: Date = referenceDate

    if (rangePreset === '6m') {
      start = subMonths(referenceDate, 5)
    } else if (rangePreset === '12m') {
      start = subMonths(referenceDate, 11)
    } else if (rangePreset === 'ytd') {
      start = startOfYear(referenceDate)
    } else {
      // 'all' (Tudo) - Desde o início contábil até o mês atual
      let earliestDate: Date | null = accStart ? parseISO(`${accStart}-01`) : null

      if (!earliestDate) {
        for (const tx of transactions) {
          if (!tx.date) continue
          const d = new Date(tx.date)
          if (!isNaN(d.getTime())) {
            if (!earliestDate || d < earliestDate) {
              earliestDate = d
            }
          }
        }
      }

      if (earliestDate && !isNaN(earliestDate.getTime())) {
        start = parseISO(`${format(earliestDate, 'yyyy-MM')}-01`)
      } else {
        start = subMonths(referenceDate, 11)
      }

      const maxPast = subMonths(referenceDate, 35)
      if (start < maxPast) {
        start = maxPast
      }
      if (start > referenceDate) {
        start = referenceDate
      }
    }

    const list: string[] = []
    let curr = start
    while (curr <= end || format(curr, 'yyyy-MM') === format(end, 'yyyy-MM')) {
      const mKey = format(curr, 'yyyy-MM')
      if (!list.includes(mKey)) {
        list.push(mKey)
      }
      curr = addMonths(curr, 1)
      if (list.length >= 36) break
    }

    return list
  }, [rangePreset, transactions, accStart])

  // Dados calculados para a série temporal (com suporte a filtro de categoria)
  const selectedCategoryIds = useMemo(() => {
    return selectedCategoryId ? [selectedCategoryId] : undefined
  }, [selectedCategoryId])

  const evolutionData: MonthlyEvolutionItem[] = useMemo(() => {
    return calculateMonthlyEvolution(
      transactions,
      installmentGroups,
      monthsList,
      'accrual',
      hiddenCategoryIds,
      selectedCategoryIds,
      categories,
      categoryGroups,
      accounts
    )
  }, [
    transactions,
    installmentGroups,
    monthsList,
    hiddenCategoryIds,
    selectedCategoryIds,
    categories,
    categoryGroups,
    accounts,
    i18n.language,
  ])

  // Estatísticas agregadas do período
  const stats = useMemo(() => {
    if (evolutionData.length === 0) {
      return {
        totalExpense: 0,
        totalIncome: 0,
        avgExpense: 0,
        avgIncome: 0,
      }
    }

    const totalExpense = evolutionData.reduce((s, it) => s + it.expense, 0)
    const totalIncome = evolutionData.reduce((s, it) => s + it.income, 0)
    const avgExpense = totalExpense / evolutionData.length
    const avgIncome = totalIncome / evolutionData.length

    return {
      totalExpense,
      totalIncome,
      avgExpense,
      avgIncome,
    }
  }, [evolutionData])

  // Converte os dados da evolução para os itens do BarChart
  const barChartItems: BarChartItem[] = useMemo(() => {
    return evolutionData.map(item => {
      const isSelected = Boolean(currentActiveMonth && item.month === currentActiveMonth)

      if (viewMode === 'expense') {
        let badge: string | undefined = undefined
        let badgeVariant: 'success' | 'danger' | 'neutral' | 'info' = 'neutral'

        if (item.expenseChangePercent !== undefined) {
          const val = item.expenseChangePercent
          if (val < -0.1) {
            badge = `↓ ${Math.abs(val).toFixed(0)}%`
            badgeVariant = 'success'
          } else if (val > 0.1) {
            badge = `↑ ${val.toFixed(0)}%`
            badgeVariant = 'danger'
          } else {
            badge = '= 0%'
            badgeVariant = 'neutral'
          }
        }

        const segments: BarChartSegment[] | undefined =
          isStackedView && !selectedCategoryId
            ? item.expenseSegments?.map(s => ({
                id: s.id,
                label: s.label,
                sublabel: s.sublabel,
                value: s.value,
                color: s.color || '#f43f5e',
                count: s.count,
              }))
            : undefined

        return {
          id: item.month,
          label: item.label,
          sublabel: item.month.split('-')[0].slice(2),
          fullLabel: selectedCategoryObj
            ? `${selectedCategoryObj.name} · ${item.fullLabel}`
            : item.fullLabel,
          value: item.expense,
          color: isSelected ? '#fb7185' : '#f43f5e',
          badge,
          badgeVariant,
          count: item.expenseCount,
          isActive: isSelected,
          segments,
        }
      }

      if (viewMode === 'income') {
        let badge: string | undefined = undefined
        let badgeVariant: 'success' | 'danger' | 'neutral' | 'info' = 'neutral'

        if (item.incomeChangePercent !== undefined) {
          const val = item.incomeChangePercent
          if (val > 0.1) {
            badge = `↑ ${val.toFixed(0)}%`
            badgeVariant = 'success'
          } else if (val < -0.1) {
            badge = `↓ ${Math.abs(val).toFixed(0)}%`
            badgeVariant = 'danger'
          } else {
            badge = '= 0%'
            badgeVariant = 'neutral'
          }
        }

        const segments: BarChartSegment[] | undefined =
          isStackedView && !selectedCategoryId
            ? item.incomeSegments?.map(s => ({
                id: s.id,
                label: s.label,
                sublabel: s.sublabel,
                value: s.value,
                color: s.color || '#10b981',
                count: s.count,
              }))
            : undefined

        return {
          id: item.month,
          label: item.label,
          sublabel: item.month.split('-')[0].slice(2),
          fullLabel: selectedCategoryObj
            ? `${selectedCategoryObj.name} · ${item.fullLabel}`
            : item.fullLabel,
          value: item.income,
          color: isSelected ? '#34d399' : '#10b981',
          badge,
          badgeVariant,
          count: item.incomeCount,
          isActive: isSelected,
          segments,
        }
      }

      const expenseSegments: BarChartSegment[] | undefined = isStackedView
        ? item.expenseSegments?.map(s => ({
            id: s.id,
            label: s.label,
            sublabel: s.sublabel,
            value: s.value,
            color: s.color || '#f43f5e',
            count: s.count,
          }))
        : undefined

      const incomeSegments: BarChartSegment[] | undefined = isStackedView
        ? item.incomeSegments?.map(s => ({
            id: s.id,
            label: s.label,
            sublabel: s.sublabel,
            value: s.value,
            color: s.color || '#10b981',
            count: s.count,
          }))
        : undefined

      return {
        id: item.month,
        label: item.label,
        sublabel: item.month.split('-')[0].slice(2),
        fullLabel: t('reports.evolution.balancePrefix', {
          month: item.fullLabel,
          amount: formatCurrency(item.netSavings),
        }),
        value: item.expense,
        secondaryValue: item.income,
        color: isSelected ? '#fb7185' : '#f43f5e',
        secondaryColor: isSelected ? '#34d399' : '#10b981',
        count: item.expenseCount + item.incomeCount,
        isActive: isSelected,
        segments: expenseSegments,
        secondarySegments: incomeSegments,
      }
    })
  }, [evolutionData, viewMode, currentActiveMonth, selectedCategoryObj, isStackedView, selectedCategoryId, t])

  return (
    <div className="card report-card p-4 sm:p-5 border border-slate-800 space-y-3">
      {/* ── Cabeçalho do Card ────────────────────────────────────────────────── */}
      <div className="flex items-center gap-2.5 min-w-0 pb-3 border-b border-slate-800/80">
        <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 flex-shrink-0">
          <BarChart3 className="w-4 h-4" />
        </div>
        <h2 className="text-sm sm:text-base font-bold text-slate-100 leading-tight min-w-0">
          {selectedCategoryObj
            ? t('reports.evolution.titleCategory', { name: selectedCategoryObj.name })
            : t('reports.evolution.titleDefault')}
        </h2>
      </div>

      {/* ── Filtros, Seletor de Categoria e KPIs do Período ──────────────────── */}
      <div className="flex flex-col gap-2 w-full">
          {/* Seletor de Modo (Despesas, Receitas, Comparativo) */}
          <div className="grid grid-cols-3 gap-1 w-full bg-slate-950/80 p-1 rounded-xl border border-slate-800 text-[11px] sm:text-xs">
            <button
              type="button"
              onClick={() => {
                setViewMode('expense')
                setSelectedCategoryId('')
              }}
              className={`w-full flex items-center justify-center gap-1.5 px-1.5 sm:px-2.5 py-2 rounded-lg font-semibold transition-all ${
                viewMode === 'expense'
                  ? 'bg-rose-600 text-white shadow-sm shadow-rose-600/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ArrowDownRight className="w-3.5 h-3.5 flex-shrink-0" />
              <span className="truncate">{t('reports.evolution.tabExpense')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setViewMode('income')
                setSelectedCategoryId('')
              }}
              className={`w-full flex items-center justify-center gap-1.5 px-1.5 sm:px-2.5 py-2 rounded-lg font-semibold transition-all ${
                viewMode === 'income'
                  ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ArrowUpRight className="w-3.5 h-3.5 flex-shrink-0" />
              <span className="truncate">{t('reports.evolution.tabIncome')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setViewMode('comparative')
                setSelectedCategoryId('')
              }}
              className={`w-full flex items-center justify-center gap-1.5 px-1.5 sm:px-2.5 py-2 rounded-lg font-semibold transition-all ${
                viewMode === 'comparative'
                  ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5 flex-shrink-0" />
              <span className="truncate">{t('reports.evolution.tabComparative')}</span>
            </button>
          </div>

          {/* Seletor de Período (6M, 12M, YTD, Tudo) */}
          <div className="grid grid-cols-4 gap-1 w-full bg-slate-950/80 p-1 rounded-xl border border-slate-800 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setRangePreset('6m')}
              className={`w-full px-2 py-2 rounded-lg text-center transition-colors ${
                rangePreset === '6m'
                  ? 'bg-slate-800 text-slate-100 shadow-sm'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              6M
            </button>
            <button
              type="button"
              onClick={() => setRangePreset('12m')}
              className={`w-full px-2 py-2 rounded-lg text-center transition-colors ${
                rangePreset === '12m'
                  ? 'bg-slate-800 text-slate-100 shadow-sm'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              12M
            </button>
            <button
              type="button"
              onClick={() => setRangePreset('ytd')}
              className={`w-full px-2 py-2 rounded-lg text-center transition-colors ${
                rangePreset === 'ytd'
                  ? 'bg-slate-800 text-slate-100 shadow-sm'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              YTD
            </button>
            <button
              type="button"
              onClick={() => setRangePreset('all')}
              title={t('reports.evolution.rangeAllTitle')}
              className={`w-full px-2 py-2 rounded-lg text-center transition-colors ${
                rangePreset === 'all'
                  ? 'bg-slate-800 text-slate-100 shadow-sm'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              {t('reports.evolution.rangeAll')}
            </button>
          </div>

          {/* Seletor de Categoria + Toggle Empilhado/Consolidado */}
          {((viewMode !== 'comparative' && availableCategoryOptions.length > 0) || !selectedCategoryId) && (
            <div className="flex items-stretch gap-2 w-full">
              {viewMode !== 'comparative' && availableCategoryOptions.length > 0 && (
                <div className="flex-1 min-w-0 flex items-center gap-1 bg-slate-950/90 pl-2.5 pr-1.5 py-0.5 rounded-xl border border-slate-800 text-xs shadow-inner">
                  <Filter className="w-3.5 h-3.5 text-indigo-400 flex-shrink-0" />
                  <Select
                    value={selectedCategoryId}
                    onChange={setSelectedCategoryId}
                    size="sm"
                    variant="ghost"
                    align="right"
                    dropdownMinWidth={240}
                    className="flex-1 min-w-0"
                    triggerClassName="px-1 py-1.5 font-semibold text-xs text-slate-200"
                    emptyOptionLabel={
                      viewMode === 'income'
                        ? t('reports.evolution.allIncomeOption')
                        : t('reports.evolution.allExpensesOption')
                    }
                    groups={categorySelectGroups}
                  />
                  {selectedCategoryId && (
                    <button
                      type="button"
                      onClick={() => setSelectedCategoryId('')}
                      className="text-slate-400 hover:text-rose-400 p-1 transition-colors"
                      title={t('reports.evolution.clearCategoryTitle')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              {!selectedCategoryId && (
                <button
                  type="button"
                  onClick={() => setIsStackedView(prev => !prev)}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-all ${
                    viewMode === 'comparative' || availableCategoryOptions.length === 0
                      ? 'w-full'
                      : 'flex-shrink-0'
                  } ${
                    isStackedView
                      ? 'bg-indigo-950/80 text-indigo-300 border-indigo-800/60 shadow-sm'
                      : 'bg-slate-950/80 text-slate-400 border-slate-800 hover:text-slate-200'
                  }`}
                  title={isStackedView ? t('reports.evolution.stackedTitle') : t('reports.evolution.singleBarTitle')}
                >
                  <Layers className="w-3.5 h-3.5 flex-shrink-0" />
                  <span
                    className={
                      viewMode === 'comparative' || availableCategoryOptions.length === 0
                        ? 'inline'
                        : 'hidden sm:inline'
                    }
                  >
                    {isStackedView ? t('reports.evolution.stackedLabel') : t('reports.evolution.singleBarLabel')}
                  </span>
                </button>
              )}
            </div>
          )}

        {/* ── Badge de Categoria Selecionada Ativa ─────────────────────────────── */}
        {selectedCategoryObj && (
          <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-indigo-950/30 border border-indigo-800/40 text-xs text-indigo-200 animate-in fade-in duration-150">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-3.5 h-3.5 text-indigo-400 flex-shrink-0" />
              <span className="truncate">
                <Trans
                  i18nKey="reports.evolution.categoryBanner"
                  values={{ name: selectedCategoryObj.name }}
                  components={{ 1: <strong /> }}
                />
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedCategoryId('')}
              className="btn-secondary text-[11px] py-1 px-2 text-indigo-300 hover:text-slate-100 flex-shrink-0"
            >
              {t('reports.evolution.viewAllCategoriesBtn')}
            </button>
          </div>
        )}

        {/* ── KPIs Rápidos do Período ───────────────────────────────────────── */}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800/80 space-y-1">
            <span className="text-[10px] text-slate-500 font-medium block truncate">
              {selectedCategoryObj
                ? t('reports.evolution.avgCategory', { name: selectedCategoryObj.name })
                : viewMode === 'income'
                ? t('reports.evolution.avgIncome')
                : t('reports.evolution.avgExpense')}
            </span>
            <p className="text-sm font-bold text-slate-200 tabular-nums">
              {formatCurrency(viewMode === 'income' ? stats.avgIncome : stats.avgExpense)}
            </p>
          </div>

          <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800/80 space-y-1">
            <span className="text-[10px] text-slate-500 font-medium block truncate">
              {selectedCategoryObj
                ? t('reports.evolution.totalCategory', { name: selectedCategoryObj.name })
                : viewMode === 'income'
                ? t('reports.evolution.totalIncome')
                : t('reports.evolution.totalExpense')}
            </span>
            <p
              className={`text-sm font-bold tabular-nums ${
                viewMode === 'income' ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {formatCurrency(viewMode === 'income' ? stats.totalIncome : stats.totalExpense)}
            </p>
          </div>
        </div>
      </div>

      {/* ── Legenda de Comparativo se ativo ─────────────────────────────────── */}
      {viewMode === 'comparative' && (
        <div className="flex items-center justify-center gap-4 text-xs pt-1">
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-rose-500" />
            <span className="text-slate-300">{t('reports.evolution.tabExpense')}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-emerald-500" />
            <span className="text-slate-300">{t('reports.evolution.tabIncome')}</span>
          </div>
        </div>
      )}

      {/* ── Área do Gráfico de Barras Altas ─────────────────────────────────── */}
      <div className="pt-2">
        <BarChart
          items={barChartItems}
          height={340}
          orientation="vertical"
          type={viewMode === 'income' ? 'income' : 'expense'}
          isStacked={isStackedView}
          showAverageLine={viewMode !== 'comparative'}
          onBarClick={item => {
            const targetType = viewMode === 'income' ? 'income' : 'expense'
            onSelectMonthBar(item.id, targetType, selectedCategoryId || undefined)
            if (onMonthChange && item.id !== currentActiveMonth) {
              onMonthChange(item.id)
            }
          }}
          onSegmentClick={(item, seg) => {
            const targetType = viewMode === 'income' ? 'income' : 'expense'
            onSelectMonthBar(item.id, targetType, seg.id)
            if (onMonthChange && item.id !== currentActiveMonth) {
              onMonthChange(item.id)
            }
          }}
        />
      </div>

      {/* ── Rodapé Informativo ──────────────────────────────────────────────── */}
      <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-800/60">
        <div className="flex items-center gap-1.5">
          <Info className="w-3.5 h-3.5 text-indigo-400" />
          <span>{t('reports.evolution.accrualFootnote')}</span>
        </div>

        {currentActiveMonth && (
          <span className="hidden sm:inline text-slate-600">
            <Trans
              i18nKey="reports.evolution.highlightedMonth"
              values={{ month: currentActiveMonth }}
              components={{ 1: <strong className="text-indigo-400" /> }}
            />
          </span>
        )}
      </div>
    </div>
  )
}
