// src/components/molecules/CategoryPieCard.tsx — Card de Categorias com Gráficos de Pizza/Barras e Abertura de Transações
import { useState, useMemo, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CheckSquare,
  Square,
  Search,
  PieChart as PieIcon,
  BarChart2,
  ArrowDownRight,
  ArrowUpRight,
  Receipt,
  EyeOff,
  Filter,
  Lightbulb,
} from 'lucide-react'
import { useAlert } from '@/context/ConfirmContext'
import Modal from '@/components/atoms/Modal'
import MonthNavigator from '@/components/atoms/MonthNavigator'
import PieChart, { type PieSlice } from '@/components/atoms/PieChart'
import BarChart, { type BarChartItem } from '@/components/atoms/BarChart'
import { formatCurrency } from '@/utils/format'

export interface CategoryPieItem {
  id: string
  name: string
  amount: number
  groupName?: string
  color?: string
}

interface CategoryPieCardProps {
  expenseItems: CategoryPieItem[]
  incomeItems: CategoryPieItem[]
  defaultType?: 'expense' | 'income'
  month?: string
  onChangeMonth?: (month: string) => void
  minMonth?: string | null
  maxMonth?: string | null
  monthLabel?: string
  onSelectCategory?: (item: CategoryPieItem, type: 'expense' | 'income') => void
  onToggleHideCategory?: (categoryId: string) => void
  onOpenHiddenManager?: () => void
  hiddenCount?: number
}

// Paletas harmoniosas e contrastantes para despesas e receitas
const EXPENSE_PALETTE = [
  '#f43f5e', // rose
  '#f97316', // orange
  '#ec4899', // pink
  '#8b5cf6', // purple
  '#3b82f6', // blue
  '#06b6d4', // cyan
  '#eab308', // yellow
  '#d946ef', // fuchsia
  '#6366f1', // indigo
  '#14b8a6', // teal
  '#fb7185', // rose-light
  '#a855f7', // violet
]

const INCOME_PALETTE = [
  '#10b981', // emerald
  '#06b6d4', // cyan
  '#3b82f6', // blue
  '#8b5cf6', // violet
  '#14b8a6', // teal
  '#22c55e', // green
  '#6366f1', // indigo
  '#eab308', // yellow
  '#f59e0b', // amber
  '#0ea5e9', // sky
]

export default function CategoryPieCard({
  expenseItems,
  incomeItems,
  defaultType = 'expense',
  month,
  onChangeMonth,
  minMonth,
  maxMonth,
  monthLabel,
  onSelectCategory,
  onToggleHideCategory,
  onOpenHiddenManager,
  hiddenCount = 0,
}: CategoryPieCardProps) {
  const { t } = useTranslation()
  const showAlert = useAlert()
  const [type, setType] = useState<'expense' | 'income'>(defaultType)
  const isExpense = type === 'expense'
  const items = isExpense ? expenseItems : incomeItems
  const title = isExpense ? t('reports.pieCard.expensesTitle') : t('reports.pieCard.incomeTitle')
  const defaultPalette = isExpense ? EXPENSE_PALETTE : INCOME_PALETTE

  const [chartMode, setChartMode] = useState<'pie' | 'bar'>('pie')

  // Ordena por maior valor primeiro
  const sortedItems = useMemo(() => {
    return [...items]
      .filter(item => item.amount > 0)
      .sort((a, b) => b.amount - a.amount)
  }, [items])

  // Atribui cor estável para cada categoria
  const coloredItems = useMemo(() => {
    return sortedItems.map((item, index) => ({
      ...item,
      color: item.color || defaultPalette[index % defaultPalette.length],
    }))
  }, [sortedItems, defaultPalette])

  // Estado de categorias selecionadas (por padrão todas ativas)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => {
    return new Set(sortedItems.map(i => i.id))
  })

  const [search, setSearch] = useState('')
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false)

  // Atualiza a seleção caso a lista de itens mude (ex: troca de mês)
  useEffect(() => {
    setSelectedIds(new Set(sortedItems.map(i => i.id)))
    setSearch('')
  }, [sortedItems])

  const handleCloseFilterModal = () => {
    setIsFilterModalOpen(false)
    setSearch('')
  }

  const toggleCategory = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation()
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const handleSelectAll = () => {
    setSelectedIds(new Set(coloredItems.map(i => i.id)))
  }

  const handleDeselectAll = () => {
    setSelectedIds(new Set())
  }

  // Itens ativos de acordo com os checkboxes
  const activeItems = useMemo(() => {
    return coloredItems.filter(item => selectedIds.has(item.id))
  }, [coloredItems, selectedIds])

  // Total ativo calculado
  const activeTotal = useMemo(() => {
    return activeItems.reduce((sum, item) => sum + item.amount, 0)
  }, [activeItems])

  // Total geral sem filtro de checkbox
  const rawTotal = useMemo(() => {
    return coloredItems.reduce((sum, item) => sum + item.amount, 0)
  }, [coloredItems])

  // Dados formatados para o componente PieChart
  const pieData: PieSlice[] = useMemo(() => {
    return activeItems.map(item => ({
      id: item.id,
      label: item.name,
      value: item.amount,
      color: item.color,
    }))
  }, [activeItems])

  // Dados formatados para o BarChart horizontal
  const barData: BarChartItem[] = useMemo(() => {
    return activeItems.map(item => ({
      id: item.id,
      label: item.name,
      sublabel: item.groupName,
      value: item.amount,
      color: item.color,
    }))
  }, [activeItems])

  // Filtragem para a listagem com busca
  const displayItems = useMemo(() => {
    if (!search.trim()) return coloredItems
    const q = search.toLowerCase()
    return coloredItems.filter(
      i => i.name.toLowerCase().includes(q) || (i.groupName && i.groupName.toLowerCase().includes(q))
    )
  }, [coloredItems, search])

  const allSelected = coloredItems.length > 0 && selectedIds.size === coloredItems.length
  const noneSelected = selectedIds.size === 0
  const hasActiveFilter = coloredItems.length > 0 && selectedIds.size < coloredItems.length

  return (
    <div className="card report-card p-4 sm:p-5 border border-slate-800 space-y-4 flex flex-col justify-start h-full">
      {/* Cabeçalho do Card */}
      <div className="flex flex-col gap-3 pb-3 border-b border-slate-800/80 flex-shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div
              className={`p-2 rounded-xl border flex-shrink-0 ${
                isExpense
                  ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                  : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
              }`}
            >
              {isExpense ? <ArrowDownRight className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-100 leading-tight">{title}</h3>
              {monthLabel && !onChangeMonth && <p className="text-[11px] text-slate-500 truncate">{monthLabel}</p>}
            </div>
          </div>

          {month && onChangeMonth && (
            <MonthNavigator
              month={month}
              onChangeMonth={onChangeMonth}
              minMonth={minMonth}
              maxMonth={maxMonth}
              nextDisabledTitle={t('reports.page.futureDisabledTitle')}
            />
          )}
        </div>

        <div className="flex items-stretch gap-2 w-full">
          {/* Seletor Despesas / Receitas */}
          <div className="flex-[2] min-w-0 flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
            <button
              type="button"
              onClick={() => setType('expense')}
              className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg font-semibold transition-all ${
                isExpense
                  ? 'bg-rose-600 text-white shadow-sm shadow-rose-600/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ArrowDownRight className="w-3.5 h-3.5 flex-shrink-0" />
              <span className="truncate">{t('reports.pieCard.expensesTab')}</span>
            </button>

            <button
              type="button"
              onClick={() => setType('income')}
              className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg font-semibold transition-all ${
                !isExpense
                  ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ArrowUpRight className="w-3.5 h-3.5 flex-shrink-0" />
              <span className="truncate">{t('reports.pieCard.incomeTab')}</span>
            </button>
          </div>

          {/* Seletor Pizza / Barras */}
          <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 flex-shrink-0 sm:flex-1">
            <button
              type="button"
              onClick={() => setChartMode('pie')}
              className={`flex-1 flex items-center justify-center px-2.5 py-2 rounded-lg transition-colors ${
                chartMode === 'pie'
                  ? 'bg-slate-800 text-indigo-400 shadow-sm'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
              title={t('reports.pieCard.pieViewTitle')}
            >
              <PieIcon className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setChartMode('bar')}
              className={`flex-1 flex items-center justify-center px-2.5 py-2 rounded-lg transition-colors ${
                chartMode === 'bar'
                  ? 'bg-slate-800 text-indigo-400 shadow-sm'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
              title={t('reports.pieCard.barViewTitle')}
            >
              <BarChart2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Botão de Filtro de Categorias */}
          <button
            type="button"
            onClick={() => setIsFilterModalOpen(true)}
            disabled={coloredItems.length === 0}
            className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-semibold transition-colors flex-shrink-0 sm:flex-1 disabled:opacity-40 disabled:cursor-not-allowed ${
              hasActiveFilter
                ? 'bg-indigo-950 border-indigo-500 text-indigo-200 hover:bg-indigo-900'
                : 'bg-slate-950 border-slate-800 text-slate-300 hover:text-slate-100 hover:border-slate-700'
            }`}
            title={t('reports.pieCard.filterBtnTitle')}
          >
            <Filter className="w-3.5 h-3.5 flex-shrink-0" />
            <span className="hidden sm:inline">{t('reports.pieCard.filterBtn')}</span>
            {hasActiveFilter && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-500 text-white tabular-nums leading-none">
                {activeItems.length}/{coloredItems.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {coloredItems.length === 0 ? (
        <div className="py-12 flex flex-col items-center justify-center text-center space-y-2 text-slate-500">
          <PieIcon className="w-10 h-10 text-slate-700 stroke-[1.5]" />
          <p className="text-xs font-medium text-slate-400">
            {isExpense ? t('reports.pieCard.emptyExpenses') : t('reports.pieCard.emptyIncome')}
          </p>
          <p className="text-[11px] text-slate-600">
            {t('reports.pieCard.emptyHint')}
          </p>
          {hiddenCount > 0 && onOpenHiddenManager && (
            <button
              type="button"
              onClick={onOpenHiddenManager}
              className="btn-secondary text-[11px] py-1 px-2.5 mt-2 inline-flex items-center gap-1.5"
            >
              <EyeOff className="w-3 h-3 text-rose-400" />
              <span>{t('reports.pieCard.viewHiddenBtn', { count: hiddenCount })}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="w-full">
          {chartMode === 'pie' ? (
            <div className="relative flex flex-col items-center justify-center py-2">
              <PieChart
                data={pieData}
                size={240}
                innerRadiusRatio={0.64}
                centerLabel={isExpense ? t('reports.pieCard.expensesTab') : t('reports.pieCard.incomeTab')}
                centerValue={activeTotal}
                centerSublabel={t('reports.pieCard.activeCountSublabel', {
                  active: activeItems.length,
                  total: coloredItems.length,
                })}
                emptyMessage={t('reports.pieCard.emptySelectionMsg')}
                onSliceClick={slice => {
                  const target = coloredItems.find(i => i.id === slice.id)
                  if (target && onSelectCategory) {
                    onSelectCategory(target, type)
                  }
                }}
              />
              {onSelectCategory && (
                <button
                  type="button"
                  onClick={() => {
                    void showAlert({
                      title: t('reports.pieCard.tipTitle'),
                      message: t('reports.pieCard.tipMessage'),
                      buttonText: t('reports.pieCard.tipBtn'),
                      variant: 'info',
                    })
                  }}
                  className="absolute bottom-0 right-0 h-7 w-7 flex items-center justify-center rounded-lg bg-slate-950 border border-slate-800 text-amber-400 hover:text-amber-300 hover:bg-slate-800 hover:border-slate-700 transition-colors cursor-pointer"
                  title={t('reports.pieCard.tipIconTitle')}
                  aria-label={t('reports.pieCard.tipIconTitle')}
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ) : (
            <div className="py-2">
              <BarChart
                items={barData}
                orientation="horizontal"
                type={type}
                emptyMessage={t('reports.pieCard.emptySelectionMsg')}
                onBarClick={bar => {
                  const target = coloredItems.find(i => i.id === bar.id)
                  if (target && onSelectCategory) {
                    onSelectCategory(target, type)
                  }
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* Modal de Filtro de Categorias do Gráfico */}
      <Modal
        isOpen={isFilterModalOpen}
        onClose={handleCloseFilterModal}
        size="md"
        title={isExpense ? t('reports.pieCard.filterModalExpensesTitle') : t('reports.pieCard.filterModalIncomeTitle')}
        description={t('reports.pieCard.filterModalDesc', {
          active: activeItems.length,
          total: coloredItems.length,
          monthSuffix: monthLabel ? ` · ${monthLabel}` : '',
        })}
        icon={
          <div className="p-2 rounded-xl bg-indigo-950 border border-indigo-800 text-indigo-400">
            <Filter className="w-4 h-4" />
          </div>
        }
        contentClassName="p-4 sm:p-5 space-y-3"
        footer={
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[10px] text-slate-400 block">{t('reports.pieCard.chartTotalLabel')}</span>
              <span className="text-sm font-bold text-slate-100 tabular-nums">
                {formatCurrency(activeTotal)}
              </span>
            </div>
            <button
              type="button"
              onClick={handleCloseFilterModal}
              className="btn-primary text-xs px-4 py-2"
            >
              {t('reports.pieCard.doneBtn')}
            </button>
          </div>
        }
      >
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSelectAll}
                disabled={allSelected}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-indigo-300 disabled:opacity-40 disabled:hover:text-slate-400 transition-colors"
                title={t('reports.pieCard.selectAllTitle')}
              >
                <CheckSquare className="w-3.5 h-3.5 text-indigo-400" />
                <span>{t('reports.pieCard.selectAllBtn')}</span>
              </button>

              <span className="text-slate-700">·</span>

              <button
                type="button"
                onClick={handleDeselectAll}
                disabled={noneSelected}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-rose-300 disabled:opacity-40 disabled:hover:text-slate-400 transition-colors"
                title={t('reports.pieCard.deselectAllTitle')}
              >
                <Square className="w-3.5 h-3.5 text-slate-500" />
                <span>{t('reports.pieCard.deselectAllBtn')}</span>
              </button>
            </div>

            <span className="text-[11px] text-slate-500 tabular-nums">
              {t('reports.pieCard.activeRatio', {
                active: activeItems.length,
                total: coloredItems.length,
              })}
            </span>
          </div>

          {coloredItems.length > 4 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={t('reports.pieCard.searchPlaceholder')}
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-indigo-500"
              />
            </div>
          )}
        </div>

        <div className="space-y-1.5 select-none">
          {displayItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              {t('reports.pieCard.noCategorySearch', { query: search })}
            </div>
          ) : (
            displayItems.map(item => {
              const isChecked = selectedIds.has(item.id)
              const pct =
                activeTotal > 0 && isChecked
                  ? ((item.amount / activeTotal) * 100).toFixed(1)
                  : rawTotal > 0
                  ? ((item.amount / rawTotal) * 100).toFixed(1)
                  : '0.0'

              return (
                <div
                  key={item.id}
                  onClick={() => toggleCategory(item.id)}
                  className={`group flex items-center justify-between p-2.5 rounded-xl border transition-all cursor-pointer ${
                    isChecked
                      ? 'bg-slate-950 hover:bg-slate-800 border-slate-800 text-slate-200'
                      : 'bg-slate-900 hover:bg-slate-800 border-slate-800/50 text-slate-500 opacity-60'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={e => toggleCategory(item.id, e)}
                      className={`w-4 h-4 rounded-md flex items-center justify-center border transition-all flex-shrink-0 ${
                        isChecked
                          ? 'bg-indigo-600 border-indigo-500 text-white'
                          : 'border-slate-700 bg-slate-900'
                      }`}
                      title={isChecked ? t('reports.pieCard.removeFromChartTitle') : t('reports.pieCard.includeInChartTitle')}
                    >
                      {isChecked && <CheckSquare className="w-3.5 h-3.5" />}
                    </button>

                    <span
                      className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                      style={{
                        backgroundColor: item.color,
                      }}
                    />

                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium truncate leading-tight">
                        {item.name}
                      </p>
                      {item.groupName && (
                        <p className="text-[10px] text-slate-500 truncate leading-tight mt-0.5">
                          {item.groupName}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0 ml-2">
                    <div className="text-right mr-1">
                      <span className="text-xs font-semibold tabular-nums block text-slate-200">
                        {formatCurrency(item.amount)}
                      </span>
                      <span className="text-[10px] font-medium text-slate-400 tabular-nums block">
                        {pct}%
                      </span>
                    </div>

                    {onSelectCategory && (
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation()
                          handleCloseFilterModal()
                          onSelectCategory(item, type)
                        }}
                        className="p-1 rounded-lg text-slate-500 hover:text-indigo-300 hover:bg-slate-800 transition-colors"
                        title={t('reports.pieCard.viewCategoryTxsTitle')}
                      >
                        <Receipt className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {onToggleHideCategory && (
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation()
                          onToggleHideCategory(item.id)
                        }}
                        className="p-1 rounded-lg text-slate-600 hover:text-rose-400 hover:bg-rose-950 transition-colors"
                        title={t('reports.pieCard.hideCategoryPermanentlyTitle')}
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      </Modal>
    </div>
  )
}
