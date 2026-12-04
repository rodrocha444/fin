import { useState, useEffect, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation, Trans } from 'react-i18next'
import {
  Copy,
  Trash2,
  MoreHorizontal,
  CheckCheck,
  Loader2,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  ArrowUpRight,
  Layers,
  Tags,
} from 'lucide-react'
import { useBudgetRows, useIncomeBudgetRows, useBudgetSummary } from '@/hooks/useBudget'
import { useBudgetMonthParam } from '@/hooks/useBudgetMonthParam'
import { useFinancialData } from '@/context/FinancialDataContext'
import { setBudget, copyFromPreviousMonth, clearMonthBudgets, coverMonthSpent } from '@/services/api/budget'
import { formatCurrency, formatMonthLabel, shiftMonth } from '@/utils/format'
import type { AccountingRegime } from '@/utils/accountingRegime'
import { useConfirm, useAlert } from '@/context/ConfirmContext'
import MonthNavigator from '@/components/atoms/MonthNavigator'
import PendingIssuesCard from '@/components/organisms/PendingIssuesCard'
import CategoryTransactionsModal from '@/components/organisms/CategoryTransactionsModal'
import AdjustEnvelopeModal from '@/components/organisms/AdjustEnvelopeModal'
import BudgetHeroBreakdown from '@/components/organisms/BudgetHeroBreakdown'
import BudgetCardInvoiceModal from '@/components/organisms/BudgetCardInvoiceModal'
import Modal from '@/components/atoms/Modal'
import type {
  Category,
  CategoryBudgetRow,
  GroupBudgetRow,
  IncomeCategoryBudgetRow,
  IncomeGroupBudgetRow,
} from '@/types'

export interface CategoryModalData {
  category: Category
  budgeted?: number
  activity?: number
  available?: number
  isIncome?: boolean
}

// ── Linhas de Receitas / Renda (2 Colunas) ────────────────────

function IncomeCategoryRow({
  row,
  month,
  budgetRegime = 'cash',
  hidePlanning = false,
  onSelectCategory,
  onAdjustIncome,
  isRowSaving = false,
}: {
  row: IncomeCategoryBudgetRow
  month: string
  budgetRegime?: AccountingRegime
  hidePlanning?: boolean
  onSelectCategory: (data: CategoryModalData) => void
  onAdjustIncome?: (row: IncomeCategoryBudgetRow) => void
  isRowSaving?: boolean
}) {
  const { t } = useTranslation()
  const toReceive = Math.max(0, Math.round((row.expected - row.received) * 100) / 100)
  const hasToReceive = toReceive > 0.005

  const toReceiveColor = hasToReceive
    ? 'text-emerald-400 bg-emerald-950/40 border-emerald-800/40'
    : 'text-slate-400 bg-slate-800/50 border-slate-700/50'

  return (
    <tr className="group hover:bg-slate-800/30 transition-colors border-b border-slate-800/50 last:border-b-0">
      {/* Coluna 1: Categoria + Resumo & Progresso */}
      <td
        onClick={() =>
          onSelectCategory({
            category: row.category,
            budgeted: row.expected,
            activity: row.received,
            isIncome: true,
          })
        }
        className="py-2.5 pl-3 sm:pl-4 pr-2 cursor-pointer"
        title={t('budget.table.incomeTxTooltip')}
      >
        <div className="flex flex-col min-w-0 pr-1">
          <span
            className="text-xs sm:text-sm font-medium text-slate-200 group-hover:text-emerald-300 transition-colors break-words leading-tight"
            title={row.category.name}
          >
            {row.category.name}
          </span>
        </div>
      </td>

      {/* Coluna 2: Recebido */}
      <td
        onClick={() =>
          onSelectCategory({
            category: row.category,
            budgeted: row.expected,
            activity: row.received,
            isIncome: true,
          })
        }
        className={`py-2.5 text-right cursor-pointer select-none ${hidePlanning ? 'pl-2 pr-3 sm:pr-4' : 'px-2'}`}
        title={t('budget.table.incomeReceivedTooltip')}
      >
        <span className="text-xs sm:text-sm font-semibold tabular-nums text-slate-200">
          {row.received > 0.005 ? formatCurrency(row.received) : <span className="text-slate-500 font-normal">{formatCurrency(0)}</span>}
        </span>
      </td>

      {/* Coluna 3: A Receber / Status (oculto em meses finalizados) */}
      {!hidePlanning && (
        <td
          onClick={(e) => {
            if (isRowSaving) return
            e.stopPropagation()
            if (onAdjustIncome) {
              onAdjustIncome(row)
            } else {
              onSelectCategory({
                category: row.category,
                budgeted: row.expected,
                activity: row.received,
                isIncome: true,
              })
            }
          }}
          className="py-2.5 pl-2 pr-3 sm:pr-4 text-right cursor-pointer select-none"
          title={t('budget.table.adjustIncomeTooltip')}
        >
          <div className="flex items-center justify-end">
            {isRowSaving ? (
              <div className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-950/40 border border-emerald-500/30 text-emerald-400 text-xs animate-pulse">
                <Loader2 className="w-3.5 h-3.5 animate-spin flex-shrink-0" />
                <span className="tabular-nums font-medium text-[11px]">{t('common.actions.saving')}</span>
              </div>
            ) : (
              <div
                className={`inline-flex items-center justify-center px-2.5 py-1 rounded-lg border text-xs sm:text-sm tabular-nums font-semibold transition-colors hover:brightness-110 active:scale-95 ${toReceiveColor}`}
              >
                {hasToReceive
                  ? formatCurrency(toReceive)
                  : <span className="text-slate-500 font-normal">{formatCurrency(0)}</span>}
              </div>
            )}
          </div>
        </td>
      )}
    </tr>
  )
}

function BudgetTableColGroup({ hidePlanning }: { hidePlanning: boolean }) {
  return (
    <colgroup>
      {hidePlanning ? (
        <>
          <col className="w-[65%] sm:w-[70%]" />
          <col className="w-[35%] sm:w-[30%]" />
        </>
      ) : (
        <>
          <col className="w-[46%] sm:w-[48%]" />
          <col className="w-[27%] sm:w-[26%]" />
          <col className="w-[27%] sm:w-[26%]" />
        </>
      )}
    </colgroup>
  )
}

function IncomeGroupRow({
  row,
  month,
  budgetRegime = 'cash',
  hidePlanning = false,
  onSelectCategory,
  onAdjustIncome,
  savingCategoryId,
}: {
  row: IncomeGroupBudgetRow
  month: string
  budgetRegime?: AccountingRegime
  hidePlanning?: boolean
  onSelectCategory: (data: CategoryModalData) => void
  onAdjustIncome?: (row: IncomeCategoryBudgetRow) => void
  savingCategoryId?: string | null
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(true)

  const totalReceived = row.totalReceived || 0
  const totalToReceive =
    Math.round(
      row.categories.reduce(
        (sum, cat) => sum + Math.max(0, Math.round((cat.expected - cat.received) * 100) / 100),
        0
      ) * 100
    ) / 100
  const hasTotalToReceive = totalToReceive > 0.005
  const totalToReceiveColor = hasTotalToReceive
    ? 'text-emerald-400'
    : 'text-slate-500 font-normal'

  return (
    <div className="rounded-xl border border-slate-800 budget-group-card overflow-hidden">
      <table className="w-full table-fixed">
        <BudgetTableColGroup hidePlanning={hidePlanning} />
        <tbody>
          <tr
            className={`group/grow cursor-pointer select-none border-emerald-800 bg-emerald-950 transition-colors hover:bg-emerald-900 active:bg-emerald-800 ${open ? 'border-b' : ''}`}
            onClick={() => setOpen(o => !o)}
          >
            <td className="py-3.5 pl-3 pr-2 sm:pl-4">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <div className="h-5 w-1 shrink-0 rounded-full bg-emerald-400" />
                <span className="text-emerald-400 group-hover/grow:text-emerald-200 transition-transform flex-shrink-0">
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${open ? '' : '-rotate-90'}`} />
                </span>
                <span
                  className="min-w-0 break-words text-xs font-extrabold uppercase leading-tight tracking-wide text-emerald-100 sm:text-sm"
                  title={row.group.name}
                >
                  {row.group.name}
                </span>
              </div>
            </td>

            {/* Subtotal Recebido */}
            <td
              className={`py-2.5 text-right select-none ${hidePlanning ? 'pl-2 pr-3 sm:pr-4' : 'px-2'}`}
              title={t('budget.table.groupReceivedTooltip')}
            >
              <span className="text-xs sm:text-sm font-bold tabular-nums text-emerald-100">
                {totalReceived > 0.005 ? formatCurrency(totalReceived) : <span className="text-slate-500 font-normal">{formatCurrency(0)}</span>}
              </span>
            </td>

            {/* Subtotal A Receber (oculto em meses finalizados) */}
            {!hidePlanning && (
              <td
                className="py-2.5 pl-2 pr-3 sm:pr-4 text-right select-none"
                title={t('budget.table.groupToReceiveTooltip')}
              >
                <span className={`inline-block pr-2.5 text-xs sm:text-sm font-bold tabular-nums ${totalToReceiveColor}`}>
                  {hasTotalToReceive ? formatCurrency(totalToReceive) : formatCurrency(0)}
                </span>
              </td>
            )}
          </tr>
          {open &&
            row.categories.map(c => (
              <IncomeCategoryRow
                key={c.category.id}
                row={c}
                month={month}
                budgetRegime={budgetRegime}
                hidePlanning={hidePlanning}
                onSelectCategory={onSelectCategory}
                onAdjustIncome={onAdjustIncome}
                isRowSaving={savingCategoryId === c.category.id}
              />
            ))}
        </tbody>
      </table>
    </div>
  )
}

// ── Linha de categoria de Despesas (2 Colunas) ─────────────────

function CategoryRow({
  row,
  month,
  budgetRegime = 'cash',
  hidePlanning = false,
  onSelectCategory,
  onAdjustEnvelope,
  isRowSaving = false,
}: {
  row: CategoryBudgetRow
  month: string
  budgetRegime?: AccountingRegime
  hidePlanning?: boolean
  onSelectCategory: (data: CategoryModalData) => void
  onAdjustEnvelope: (row: CategoryBudgetRow) => void
  isRowSaving?: boolean
}) {
  const { t } = useTranslation()
  const spent = Math.abs(row.activity || 0)
  const available = row.available || 0
  const isOverspent = !hidePlanning && available < -0.005

  const availColor = isOverspent
    ? 'text-rose-400 bg-rose-950/60 border-rose-800/60'
    : available > 0.005
    ? 'text-emerald-400 bg-emerald-950/40 border-emerald-800/40'
    : 'text-slate-400 bg-slate-800/50 border-slate-700/50'

  return (
    <tr
      className={`group transition-colors border-b border-slate-800/50 last:border-b-0 ${
        isOverspent ? 'budget-row-overspent' : 'hover:bg-slate-800/30'
      }`}
    >
      {/* Coluna 1: Categoria */}
      <td
        onClick={() =>
          onSelectCategory({
            category: row.category,
            budgeted: row.budgeted,
            activity: row.activity,
            available: row.available,
            isIncome: false,
          })
        }
        className={`py-2.5 pl-3 sm:pl-4 pr-2 cursor-pointer ${
          isOverspent ? 'border-l-2 border-l-rose-500' : ''
        }`}
        title={t('budget.table.categoryTxTooltip')}
      >
        <div className="flex flex-col min-w-0 pr-1">
          <span
            className="text-xs sm:text-sm font-medium text-slate-200 group-hover:text-indigo-300 transition-colors break-words leading-tight"
            title={row.category.name}
          >
            {row.category.name}
          </span>
        </div>
      </td>

      {/* Coluna 2: Gasto */}
      <td
        onClick={() =>
          onSelectCategory({
            category: row.category,
            budgeted: row.budgeted,
            activity: row.activity,
            available: row.available,
            isIncome: false,
          })
        }
        className={`py-2.5 text-right cursor-pointer select-none ${hidePlanning ? 'pl-2 pr-3 sm:pr-4' : 'px-2'}`}
        title={t('budget.table.categorySpentTooltip')}
      >
        <span className="text-xs sm:text-sm font-semibold tabular-nums text-slate-200">
          {spent > 0.005 ? formatCurrency(spent) : <span className="text-slate-500 font-normal">{formatCurrency(0)}</span>}
        </span>
      </td>

      {/* Coluna 3: Saldo Disponível (oculto em meses finalizados) */}
      {!hidePlanning && (
        <td
          onClick={(e) => {
            if (isRowSaving) return
            e.stopPropagation()
            onAdjustEnvelope(row)
          }}
          className="py-2.5 pl-2 pr-3 sm:pr-4 text-right cursor-pointer select-none"
          title={
            isOverspent
              ? t('budget.table.adjustOverspentTooltip', { amount: formatCurrency(Math.abs(available)) })
              : t('budget.table.adjustAvailableTooltip')
          }
        >
          <div className="flex items-center justify-end">
            {isRowSaving ? (
              <div className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-950/40 border border-indigo-500/30 text-indigo-400 text-xs animate-pulse">
                <Loader2 className="w-3.5 h-3.5 animate-spin flex-shrink-0" />
                <span className="tabular-nums font-medium text-[11px]">{t('common.actions.saving')}</span>
              </div>
            ) : (
              <div
                className={`inline-flex items-center justify-center px-2.5 py-1 rounded-lg border text-xs sm:text-sm tabular-nums font-semibold transition-colors hover:brightness-110 active:scale-95 ${availColor}`}
              >
                {isOverspent || available > 0.005
                  ? formatCurrency(Math.abs(available))
                  : <span className="text-slate-500 font-normal">{formatCurrency(0)}</span>}
              </div>
            )}
          </div>
        </td>
      )}
    </tr>
  )
}

// ── Linha de grupo de Despesas (2 Colunas) ────────────────────

function GroupRow({
  row,
  month,
  budgetRegime = 'cash',
  hidePlanning = false,
  onSelectCategory,
  onAdjustEnvelope,
  savingCategoryId,
}: {
  row: GroupBudgetRow
  month: string
  budgetRegime?: AccountingRegime
  hidePlanning?: boolean
  onSelectCategory: (data: CategoryModalData) => void
  onAdjustEnvelope: (row: CategoryBudgetRow) => void
  savingCategoryId?: string | null
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(true)

  const totalSpent = Math.abs(row.totalActivity || 0)
  const totalAvailable = row.totalAvailable || 0
  const isOverspent = totalAvailable < -0.005
  const totalAvailColor = isOverspent
    ? 'text-rose-400'
    : totalAvailable > 0.005
    ? 'text-emerald-400'
    : 'text-slate-500 font-normal'

  return (
    <div className="rounded-xl border border-slate-800 budget-group-card overflow-hidden">
      <table className="w-full table-fixed">
        <BudgetTableColGroup hidePlanning={hidePlanning} />
        <tbody>
          <tr
            className={`group/grow cursor-pointer select-none border-indigo-800 bg-indigo-950 transition-colors hover:bg-indigo-900 active:bg-indigo-800 ${open ? 'border-b' : ''}`}
            onClick={() => setOpen(o => !o)}
          >
            <td className="py-3.5 pl-3 pr-2 sm:pl-4">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <div className="h-5 w-1 shrink-0 rounded-full bg-indigo-400" />
                <span className="text-indigo-400 group-hover/grow:text-indigo-200 transition-transform flex-shrink-0">
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${open ? '' : '-rotate-90'}`} />
                </span>
                <span
                  className="min-w-0 break-words text-xs font-extrabold uppercase leading-tight tracking-wide text-indigo-100 sm:text-sm"
                  title={row.group.name}
                >
                  {row.group.name}
                </span>
              </div>
            </td>

            {/* Subtotal Gasto */}
            <td
              className={`py-2.5 text-right select-none ${hidePlanning ? 'pl-2 pr-3 sm:pr-4' : 'px-2'}`}
              title={t('budget.table.groupSpentTooltip')}
            >
              <span className="text-xs sm:text-sm font-bold tabular-nums text-indigo-100">
                {totalSpent > 0.005 ? formatCurrency(totalSpent) : <span className="text-slate-500 font-normal">{formatCurrency(0)}</span>}
              </span>
            </td>

            {/* Subtotal Disponível (oculto em meses finalizados) */}
            {!hidePlanning && (
              <td
                className="py-2.5 pl-2 pr-3 sm:pr-4 text-right select-none"
                title={t('budget.table.groupAvailableTooltip')}
              >
                <span className={`inline-block pr-2.5 text-xs sm:text-sm font-bold tabular-nums ${totalAvailColor}`}>
                  {isOverspent || totalAvailable > 0.005
                    ? formatCurrency(Math.abs(totalAvailable))
                    : formatCurrency(0)}
                </span>
              </td>
            )}
          </tr>
          {open &&
            row.categories.map(cat => (
              <CategoryRow
                key={cat.category.id}
                row={cat}
                month={month}
                budgetRegime={budgetRegime}
                hidePlanning={hidePlanning}
                onSelectCategory={onSelectCategory}
                onAdjustEnvelope={onAdjustEnvelope}
                isRowSaving={savingCategoryId === cat.category.id}
              />
            ))}
        </tbody>
      </table>
    </div>
  )
}

// ── Página principal ──────────────────────────────────────────

export default function BudgetPage() {
  const { t } = useTranslation()
  const { month, setMonth, todayMonth, maxMonth } = useBudgetMonthParam()
  const monthSearch = month === todayMonth ? '' : `?month=${month}`
  const [loadedMonth, setLoadedMonth] = useState(month)
  const [showMenu, setShowMenu] = useState(false)
  const [selectedCategoryModal, setSelectedCategoryModal] = useState<CategoryModalData | null>(null)
  const [adjustEnvelopeData, setAdjustEnvelopeData] = useState<{
    category: Category
    budgeted: number
    activity: number
    available: number
    isIncome?: boolean
  } | null>(null)
  const [savingCategoryId, setSavingCategoryId] = useState<string | null>(null)
  const [showHelpModal, setShowHelpModal] = useState(false)
  const [showHeroBreakdown, setShowHeroBreakdown] = useState(false)
  const [selectedInvoiceAccountId, setSelectedInvoiceAccountId] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<'projected' | 'cash'>(() => {
    try {
      const saved = localStorage.getItem('fin_budget_view_mode')
      return saved === 'cash' || saved === 'projected' ? saved : 'projected'
    } catch {
      return 'projected'
    }
  })
  const [futureViewMode, setFutureViewMode] = useState<'accumulated' | 'isolated'>(() => {
    try {
      const saved = localStorage.getItem('fin_budget_future_view_mode')
      return saved === 'isolated' || saved === 'accumulated' ? saved : 'accumulated'
    } catch {
      return 'accumulated'
    }
  })

  const handleViewModeChange = (mode: 'projected' | 'cash') => {
    setViewMode(mode)
    try {
      localStorage.setItem('fin_budget_view_mode', mode)
    } catch {
      // ignore
    }
  }

  const handleFutureViewModeChange = (mode: 'accumulated' | 'isolated') => {
    setFutureViewMode(mode)
    try {
      localStorage.setItem('fin_budget_future_view_mode', mode)
    } catch {
      // ignore
    }
  }

  const { isInitialSyncing } = useFinancialData()
  const rows = useBudgetRows(loadedMonth)
  const incomeRows = useIncomeBudgetRows(loadedMonth)
  const summary = useBudgetSummary(loadedMonth)
  const isMonthChanging = month !== loadedMonth
  const isBudgetLoading = isInitialSyncing || isMonthChanging || !summary || !rows || !incomeRows

  useEffect(() => {
    if (month === loadedMonth) return
    let timeoutId: ReturnType<typeof setTimeout> | undefined
    const rafId = requestAnimationFrame(() => {
      timeoutId = setTimeout(() => {
        setLoadedMonth(month)
      }, 0)
    })
    return () => {
      cancelAnimationFrame(rafId)
      if (timeoutId !== undefined) clearTimeout(timeoutId)
    }
  }, [month, loadedMonth])

  const handleMonthChange = (newMonth: string) => {
    if (newMonth === month) return
    setShowMenu(false)
    setSelectedCategoryModal(null)
    setAdjustEnvelopeData(null)
    setSelectedInvoiceAccountId(null)
    setMonth(newMonth)
  }

  const confirm = useConfirm()
  const alert = useAlert()
  const [isProcessingBudget, setIsProcessingBudget] = useState(false)

  const isPastMonth = month < todayMonth
  const hidePlanning = isPastMonth
  const showSummary = !isPastMonth
  const categoriesLocation = { pathname: '/budget/categories', search: monthSearch }

  const handleCopy = async () => {
    setShowMenu(false)
    if (hidePlanning) return
    const prevMonth = shiftMonth(month, -1)
    const prevLabel = formatMonthLabel(prevMonth)
    const currentLabel = formatMonthLabel(month)
    const regimeLabel = t('budget.regime.cashLabel')

    const ok = await confirm({
      title: t('budget.actions.copyTitle'),
      message: t('budget.actions.copyMessage', { prev: prevLabel, current: currentLabel, regime: regimeLabel }),
      details: t('budget.actions.copyDetails'),
      confirmText: t('budget.actions.copyConfirm'),
      variant: 'info',
    })

    if (!ok) return

    try {
      setIsProcessingBudget(true)
      const result = await copyFromPreviousMonth(month)
      if (!result.success || result.copiedCount === 0) {
        await alert({
          title: t('budget.actions.copyEmptyTitle'),
          message: t('budget.actions.copyEmptyMessage', { regime: regimeLabel }),
          variant: 'info',
        })
      } else if (result.prevMonth !== prevMonth) {
        await alert({
          title: t('budget.actions.copyFallbackTitle'),
          message: t('budget.actions.copyFallbackMessage', {
            source: formatMonthLabel(result.prevMonth),
            target: currentLabel,
            count: result.copiedCount,
          }),
          variant: 'success',
        })
      }
    } catch (err: any) {
      await alert({
        title: t('budget.actions.copyErrorTitle'),
        message: err?.message || t('budget.actions.copyErrorFallback'),
        variant: 'danger',
      })
    } finally {
      setIsProcessingBudget(false)
    }
  }

  const handleCoverSpent = async () => {
    setShowMenu(false)
    if (hidePlanning) return
    const regimeLabel = t('budget.regime.cashLabel')
    const ok = await confirm({
      title: t('budget.actions.coverTitle'),
      message: t('budget.actions.coverMessage', { regime: regimeLabel }),
      confirmText: t('budget.actions.coverConfirm'),
      variant: 'info',
    })
    if (ok) {
      try {
        setIsProcessingBudget(true)
        await coverMonthSpent(month, rows)
      } catch (err: any) {
        await alert({
          title: t('budget.actions.coverErrorTitle'),
          message: err?.message || t('budget.actions.coverErrorFallback'),
          variant: 'danger',
        })
      } finally {
        setIsProcessingBudget(false)
      }
    }
  }

  const handleClear = async () => {
    setShowMenu(false)
    if (hidePlanning) return
    const regimeLabel = t('budget.regime.cashLabel')
    const ok = await confirm({
      title: t('budget.actions.clearTitle'),
      message: t('budget.actions.clearMessage', { regime: regimeLabel }),
      confirmText: t('budget.actions.clearConfirm'),
      variant: 'warning',
    })
    if (ok) {
      try {
        setIsProcessingBudget(true)
        await clearMonthBudgets(month)
      } catch (err: any) {
        await alert({
          title: t('budget.actions.clearErrorTitle'),
          message: err?.message || t('budget.actions.clearErrorFallback'),
          variant: 'danger',
        })
      } finally {
        setIsProcessingBudget(false)
      }
    }
  }

  const isFuture = Boolean(summary?.isFutureMonth)
  const isProjectedView = isFuture
    ? futureViewMode === 'accumulated'
    : viewMode === 'projected'

  const heroValue = isFuture
    ? futureViewMode === 'accumulated'
      ? (summary?.projectedToBeBudgeted ?? 0)
      : (summary?.isolatedToBeBudgeted ?? (summary?.plannedNetResult ?? 0))
    : isProjectedView
    ? (summary?.projectedToBeBudgeted ?? 0)
    : (summary?.toBeBudgeted ?? 0)

  const hasSurplus = heroValue > 0.005
  const hasDeficit = heroValue < -0.005
  const heroColor = hasSurplus ? 'text-emerald-400' : hasDeficit ? 'text-rose-400' : 'text-slate-400'
  const heroAccent = hasSurplus ? '#10b981' : hasDeficit ? '#f43f5e' : '#3f3f46'
  const heroBgBorder = hasSurplus
    ? 'border-emerald-800/50 shadow-emerald-950/20'
    : hasDeficit
    ? 'border-rose-800/50 shadow-rose-950/20'
    : 'border-slate-700/60'

  const heroTitleLabel = isFuture
    ? futureViewMode === 'accumulated'
      ? t('budget.hero.titleAccumulated')
      : t('budget.hero.titleToBudget')
    : isProjectedView
    ? t('budget.hero.titleToBudget')
    : t('budget.hero.titleCashAvailable')

  const selectedInvoice = selectedInvoiceAccountId
    ? summary?.cardInvoices?.find(c => c.accountId === selectedInvoiceAccountId) ?? null
    : null

  return (
    <div className="flex flex-col h-full">

      {/* ── Header Principal ─────────────────────────────────── */}
      <div className="bg-slate-900 border-b border-slate-800/80 flex-shrink-0 relative z-20">
        {/* Linha de topo: navegador de mês à esquerda + ações à direita */}
        <div className={`flex items-stretch justify-between px-3 sm:px-6 pt-3 gap-2 sm:gap-3 ${showSummary ? 'pb-2' : 'pb-3'}`}>
          {/* Esquerda: navegador de mês */}
          <MonthNavigator
            month={month}
            onChangeMonth={handleMonthChange}
            maxMonth={maxMonth}
            nextDisabledTitle={t('common.dates.futureLimitReached')}
            size="lg"
            showStatusBadge
          />

          {/* Direita: categorias + menu (mesma altura do seletor) */}
          <div className="flex items-stretch gap-1.5 sm:gap-2 flex-shrink-0">
            <Link
              to={categoriesLocation}
              className="px-3 sm:px-3.5 rounded-xl transition-all duration-150 border bg-slate-800/60 hover:bg-slate-800 border-slate-700/60 text-slate-300 hover:text-slate-100 inline-flex items-center justify-center gap-1.5 text-xs font-medium"
              title={t('budget.header.categoriesTitle')}
              aria-label={t('budget.header.categoriesAria')}
            >
              <Tags className="w-4 h-4 text-indigo-400 flex-shrink-0" />
              <span className="hidden sm:inline">{t('budget.header.categoriesButton')}</span>
            </Link>
            <div className="relative flex">
              <button
                type="button"
                onClick={() => setShowMenu(s => !s)}
                disabled={isProcessingBudget || isBudgetLoading}
                className={`h-full px-3 rounded-xl transition-all duration-150 border inline-flex items-center justify-center ${
                  showMenu
                    ? 'bg-indigo-950/60 border-indigo-500/50 text-indigo-300'
                    : 'bg-slate-800/60 hover:bg-slate-800 border-slate-700/60 text-slate-400 hover:text-slate-200'
                } ${isProcessingBudget || isBudgetLoading ? 'opacity-50 cursor-not-allowed' : ''}`}
                title={t('budget.header.menuTitle')}
                aria-label={t('budget.header.menuAria')}
              >
                {isProcessingBudget ? (
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                ) : (
                  <MoreHorizontal className="w-4 h-4" />
                )}
              </button>

              {showMenu && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setShowMenu(false)} />
                  <div className="absolute right-0 top-full mt-1.5 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl z-40 p-1.5 min-w-[210px] animate-in fade-in zoom-in-95 duration-150">
                    {!isPastMonth && (
                      <>
                        <button
                          onClick={handleCoverSpent}
                          disabled={isProcessingBudget}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-slate-200 hover:bg-slate-800/80 rounded-lg transition-colors disabled:opacity-50"
                        >
                          <CheckCheck className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                          <span>{t('budget.header.coverSpent')}</span>
                        </button>
                        <button
                          onClick={handleCopy}
                          disabled={isProcessingBudget}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-slate-200 hover:bg-slate-800/80 rounded-lg transition-colors border-t border-slate-800/80 mt-1 pt-2 disabled:opacity-50"
                        >
                          <Copy className="w-4 h-4 text-indigo-400 flex-shrink-0" />
                          <span>{t('budget.header.copyPrevious')}</span>
                        </button>
                        <button
                          onClick={handleClear}
                          disabled={isProcessingBudget}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-rose-400 hover:bg-rose-950/40 rounded-lg transition-colors border-t border-slate-800/80 mt-1 pt-2 disabled:opacity-50"
                        >
                          <Trash2 className="w-4 h-4 text-rose-400 flex-shrink-0" />
                          <span>{t('budget.header.clearBudget')}</span>
                        </button>
                      </>
                    )}
                    <Link
                      to={categoriesLocation}
                      onClick={() => setShowMenu(false)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-slate-200 hover:bg-slate-800/80 rounded-lg transition-colors ${
                        !isPastMonth ? 'border-t border-slate-800/80 mt-1 pt-2' : ''
                      }`}
                    >
                      <Tags className="w-4 h-4 text-indigo-400 flex-shrink-0" />
                      <span>{t('budget.header.manageCategories')}</span>
                    </Link>
                    <button
                      onClick={() => {
                        setShowMenu(false)
                        setShowHelpModal(true)
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-indigo-300 hover:bg-slate-800/80 rounded-lg transition-colors border-t border-slate-800/80 mt-1 pt-2"
                    >
                      <HelpCircle className="w-4 h-4 text-indigo-400 flex-shrink-0" />
                      <span>{t('budget.header.howItWorks')}</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Linha de resumo */}
        {showSummary && isBudgetLoading && (
          <div className="px-3 sm:px-6 pb-3 flex items-center gap-2" aria-busy="true" aria-label={t('budget.hero.loadingAria')}>
            <div className="flex-1 flex flex-col px-3.5 py-2.5 rounded-xl border bg-slate-800/40 border-slate-800/80 shadow-sm">
              <div className="w-full h-7 rounded-lg bg-slate-800/70 border border-slate-800 animate-pulse mb-2.5" />
              <div className="flex items-center justify-between w-full">
                <div className="flex flex-col gap-1.5">
                  <div className="h-2.5 w-24 rounded bg-slate-800 animate-pulse" />
                  <div className="h-7 w-36 rounded-md bg-slate-700/70 animate-pulse" />
                </div>
                <div className="flex flex-col items-end gap-1.5 ml-3 flex-shrink-0">
                  <div className="h-3 w-20 rounded bg-slate-800 animate-pulse" />
                  <div className="h-3 w-20 rounded bg-slate-800 animate-pulse" />
                </div>
              </div>
            </div>
          </div>
        )}

        {showSummary && !isBudgetLoading && summary && (
          <div className="px-3 sm:px-6 pb-3 flex items-center gap-2">
            {/* Hero card — valor principal */}
            <div
              className={`flex-1 flex flex-col px-3.5 py-2.5 rounded-xl border shadow-sm transition-all duration-300 budget-hero-card ${heroBgBorder}`}
              style={{ '--hero-accent': heroAccent } as CSSProperties}
            >
              {/* Seletor de visualização full width */}
              <div className="w-full grid grid-cols-2 p-0.5 rounded-lg bg-slate-900/90 border border-slate-700/80 shadow-inner mb-2.5">
                {isFuture ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleFutureViewModeChange('accumulated')}
                      className={`w-full py-1 text-center text-[10px] sm:text-xs font-bold rounded-md transition-all whitespace-nowrap truncate px-1 ${
                        futureViewMode === 'accumulated'
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                      title={t('budget.hero.modeAccumulatedTitle')}
                    >
                      {t('budget.hero.modeAccumulated')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFutureViewModeChange('isolated')}
                      className={`w-full py-1 text-center text-[10px] sm:text-xs font-bold rounded-md transition-all whitespace-nowrap truncate px-1 ${
                        futureViewMode === 'isolated'
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                      title={t('budget.hero.modeIsolatedTitle')}
                    >
                      {t('budget.hero.modeIsolated')}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => handleViewModeChange('projected')}
                      className={`w-full py-1 text-center text-[10px] sm:text-xs font-bold rounded-md transition-all whitespace-nowrap truncate px-1 ${
                        isProjectedView
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                      title={t('budget.hero.modeWithExpectedTitle')}
                    >
                      {t('budget.hero.modeWithExpected')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleViewModeChange('cash')}
                      className={`w-full py-1 text-center text-[10px] sm:text-xs font-bold rounded-md transition-all whitespace-nowrap truncate px-1 ${
                        !isProjectedView
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                      title={t('budget.hero.modeCashOnlyTitle')}
                    >
                      {t('budget.hero.modeCashOnly')}
                    </button>
                  </>
                )}
              </div>

              {/* Linha principal: valores à esquerda | métricas à direita */}
              <div className="flex items-center justify-between w-full">
                <div className="flex flex-col min-w-0 flex-1">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 flex items-center gap-1 mb-0.5">
                    {heroTitleLabel}
                    <button
                      type="button"
                      onClick={() => setShowHelpModal(true)}
                      className="text-slate-500 hover:text-indigo-400 transition-colors cursor-pointer"
                      title={t('budget.header.howItWorks')}
                    >
                      <HelpCircle className="w-3 h-3" />
                    </button>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowHeroBreakdown(v => !v)}
                    aria-expanded={showHeroBreakdown}
                    className="group/hero flex flex-col items-start text-left cursor-pointer"
                    title={
                      showHeroBreakdown
                        ? t('budget.hero.hideBreakdownTitle')
                        : t('budget.hero.showBreakdownTitle')
                    }
                  >
                    <span className={`text-xl sm:text-2xl font-extrabold tabular-nums tracking-tight leading-none ${heroColor}`}>
                      {formatCurrency(heroValue)}
                    </span>
                    <span className="mt-1 inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-medium text-slate-400 group-hover/hero:text-indigo-300 transition-colors">
                      <span>{showHeroBreakdown ? t('budget.hero.hideBreakdown') : t('budget.hero.showBreakdown')}</span>
                      {showHeroBreakdown ? (
                        <ChevronUp className="w-3 h-3 text-indigo-400 flex-shrink-0" />
                      ) : (
                        <ChevronDown className="w-3 h-3 text-indigo-400 flex-shrink-0" />
                      )}
                    </span>
                  </button>
                </div>

                {/* Métricas secundárias — lado direito */}
                <div className="flex flex-col items-end gap-1 ml-3 flex-shrink-0">
                  {isFuture && futureViewMode === 'accumulated' && (summary.rolloverFromPreviousMonth ?? 0) !== 0 && (
                    <span
                      className="text-[9px] font-semibold px-1.5 py-0.5 rounded-md bg-slate-700/80 text-slate-300 border border-slate-600/60 whitespace-nowrap"
                      title={t('budget.hero.priorBalanceTitle', { value: formatCurrency(summary.rolloverFromPreviousMonth ?? 0) })}
                    >
                      {t('budget.hero.priorBalanceBadge', { value: formatCurrency(summary.rolloverFromPreviousMonth ?? 0) })}
                    </span>
                  )}
                  {isFuture || isProjectedView ? (
                    <>
                      <div className="flex items-center gap-1 text-[10px] tabular-nums" title={t('budget.hero.metricExpectedTitle')}>
                        <span className="text-slate-500">{t('budget.hero.metricExpectedShort')}</span>
                        <span className="font-semibold text-emerald-400">
                          {formatCurrency(summary.totalExpectedIncome ?? 0)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-[10px] tabular-nums" title={t('budget.hero.metricBudgetedTitle')}>
                        <span className="text-slate-500">{t('budget.hero.metricBudgetedShort')}</span>
                        <span className="font-semibold text-rose-400">
                          {formatCurrency(summary.totalBudgeted)}
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center gap-1 text-[10px] tabular-nums" title={t('budget.hero.metricReceivedTitle')}>
                        <span className="text-slate-500">{t('budget.hero.metricIncomeShort')}</span>
                        <span className="font-semibold text-emerald-400">
                          {formatCurrency(summary.totalIncome)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-[10px] tabular-nums" title={t('budget.hero.metricSpentTitle')}>
                        <span className="text-slate-500">{t('budget.hero.metricSpentShort')}</span>
                        <span className="font-semibold text-rose-400">
                          {formatCurrency(summary.totalSpent ?? 0)}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Demonstrativo expansível ("Raio-X" do valor A Orçar) */}
              {showHeroBreakdown && (
                <BudgetHeroBreakdown
                  summary={summary}
                  isFuture={isFuture}
                  isProjectedView={isProjectedView}
                  futureViewMode={futureViewMode}
                  heroValue={heroValue}
                  heroLabel={heroTitleLabel}
                  onSelectCardInvoice={inv => setSelectedInvoiceAccountId(inv.accountId)}
                />
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Tabela ─────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden bg-slate-950">
        {/* Banner de inconsistências / pendências (oculto em meses finalizados e durante carregamento) */}
        {!hidePlanning && !isBudgetLoading && <PendingIssuesCard month={month} />}

        {isBudgetLoading ? (
          <div className="flex flex-col" aria-busy="true" aria-label={t('budget.hero.loadingBudgetAria')}>
            <div className="flex items-center justify-center gap-2 py-3 text-slate-400 text-xs font-medium border-b border-slate-800/60 bg-slate-950">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
              <span>{isMonthChanging ? t('budget.hero.loadingMonth', { month: formatMonthLabel(month) }) : t('budget.hero.loadingBudget')}</span>
            </div>
            <div className="divide-y divide-slate-800/40 animate-pulse">
              {[0, 1].map(groupIdx => (
                <div key={groupIdx}>
                  <div className="flex items-center justify-between px-3 sm:px-6 py-3 bg-indigo-950/30 border-t border-indigo-900/40">
                    <div className="h-3.5 w-32 rounded bg-slate-800" />
                    <div className="flex items-center gap-6">
                      <div className="h-3.5 w-16 rounded bg-slate-800" />
                      {!hidePlanning && <div className="h-3.5 w-16 rounded bg-slate-800" />}
                    </div>
                  </div>
                  {[0, 1, 2].map(rowIdx => (
                    <div key={rowIdx} className="flex items-center justify-between px-3 sm:px-6 py-3 border-b border-slate-800/40">
                      <div className="h-3.5 w-36 sm:w-44 rounded bg-slate-800/70" />
                      <div className="flex items-center gap-4 sm:gap-6">
                        <div className="h-3.5 w-16 rounded bg-slate-800/70" />
                        {!hidePlanning && <div className="h-7 w-20 rounded-lg bg-slate-800/80 border border-slate-800" />}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        ) : (rows.length === 0 && incomeRows.length === 0) ? (
          <div className="flex flex-col items-center justify-center py-12 px-4 text-center max-w-md mx-auto space-y-4">
            <div className="w-16 h-16 rounded-3xl bg-gradient-to-tr from-indigo-600/30 to-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shadow-xl shadow-indigo-950/40">
              <Layers className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-slate-100">{t('budget.table.emptyTitle')}</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                <Trans
                  i18nKey="budget.table.emptyDesc"
                  components={{ 1: <strong /> }}
                />
              </p>
            </div>

            <div className="flex justify-center pt-2">
              <Link
                to={categoriesLocation}
                className="btn-primary py-2.5 px-5 text-xs font-semibold flex items-center justify-center"
              >
                {t('budget.table.emptyCta')}
              </Link>
            </div>
          </div>
        ) : (
          <div className="pb-4">
            {/* ── Seção de Despesas ── */}
            {rows && rows.length > 0 && (
              <div>
                <div className="bg-slate-900 border-b-2 border-indigo-500/40 sticky top-0 z-10 select-none shadow-md shadow-black/30 px-2.5 sm:px-6">
                  <table className="w-full table-fixed">
                    <BudgetTableColGroup hidePlanning={hidePlanning} />
                    <thead>
                      <tr className="text-[10px] sm:text-xs font-bold text-slate-300 uppercase tracking-wider">
                        <th className="py-2.5 sm:py-3 pl-3 sm:pl-4 pr-2 text-left" title={t('budget.table.expensesHeaderTitle')}>
                          <div className="flex items-center gap-1.5 sm:gap-2">
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 font-bold text-[10px] sm:text-xs tracking-wider uppercase shadow-sm">
                              <Layers className="w-3.5 h-3.5 text-indigo-400 flex-shrink-0" />
                              {t('budget.table.expensesHeader')}
                            </span>
                          </div>
                        </th>
                        <th
                          className={`py-2.5 sm:py-3 text-right text-slate-300 font-bold ${hidePlanning ? 'pl-2 pr-3 sm:pr-4' : 'px-2'}`}
                          title={t('budget.table.spentHeaderTitle')}
                        >
                          {t('budget.table.spentHeader')}
                        </th>
                        {!hidePlanning && (
                          <th className="py-2.5 sm:py-3 pl-2 pr-3 sm:pr-4 text-right text-slate-300 font-bold" title={t('budget.table.availableHeaderTitle')}>
                            {t('budget.table.availableHeader')}
                          </th>
                        )}
                      </tr>
                    </thead>
                  </table>
                </div>

                <div className="px-2.5 sm:px-6 py-3 space-y-2.5">
                  {rows.map(row => (
                    <GroupRow
                      key={row.group.id}
                      row={row}
                      month={month}
                      hidePlanning={hidePlanning}
                      onSelectCategory={setSelectedCategoryModal}
                      savingCategoryId={savingCategoryId}
                      onAdjustEnvelope={cat =>
                        setAdjustEnvelopeData({
                          category: cat.category,
                          budgeted: cat.budgeted,
                          activity: cat.activity,
                          available: cat.available,
                          isIncome: false,
                        })
                      }
                    />
                  ))}
                </div>
              </div>
            )}

            {/* ── Seção de Renda / Receitas ── */}
            {incomeRows && incomeRows.length > 0 && (
              <div className={rows && rows.length > 0 ? 'mt-2' : ''}>
                <div className="bg-slate-900 border-t-2 border-emerald-500/50 border-b border-emerald-900/40 sticky top-0 z-10 select-none shadow-md shadow-black/30 px-2.5 sm:px-6">
                  <table className="w-full table-fixed">
                    <BudgetTableColGroup hidePlanning={hidePlanning} />
                    <thead>
                      <tr className="text-[10px] sm:text-xs font-bold text-emerald-300 uppercase tracking-wider">
                        <th className="py-2.5 sm:py-3 pl-3 sm:pl-4 pr-2 text-left" title={t('budget.table.incomeHeaderTitle')}>
                          <div className="flex items-center gap-1.5 sm:gap-2">
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold text-[10px] sm:text-xs tracking-wider uppercase shadow-sm">
                              <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                              {t('budget.table.incomeHeader')}
                            </span>
                          </div>
                        </th>
                        <th
                          className={`py-2.5 sm:py-3 text-right text-emerald-300 font-bold ${hidePlanning ? 'pl-2 pr-3 sm:pr-4' : 'px-2'}`}
                          title={t('budget.table.receivedHeaderTitle')}
                        >
                          {t('budget.table.receivedHeader')}
                        </th>
                        {!hidePlanning && (
                          <th className="py-2.5 sm:py-3 pl-2 pr-3 sm:pr-4 text-right text-emerald-300 font-bold" title={t('budget.table.toReceiveHeaderTitle')}>
                            {t('budget.table.toReceiveHeader')}
                          </th>
                        )}
                      </tr>
                    </thead>
                  </table>
                </div>

                <div className="px-2.5 sm:px-6 py-3 space-y-2.5">
                  {incomeRows.map(row => (
                    <IncomeGroupRow
                      key={row.group.id}
                      row={row}
                      month={month}
                      hidePlanning={hidePlanning}
                      onSelectCategory={setSelectedCategoryModal}
                      savingCategoryId={savingCategoryId}
                      onAdjustIncome={cat =>
                        setAdjustEnvelopeData({
                          category: cat.category,
                          budgeted: cat.expected,
                          activity: cat.received,
                          available: Math.max(0, Math.round((cat.expected - cat.received) * 100) / 100),
                          isIncome: true,
                        })
                      }
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal de Transações da Categoria */}
      {selectedCategoryModal && (
        <CategoryTransactionsModal
          category={selectedCategoryModal.category}
          month={month}
          budgeted={selectedCategoryModal.budgeted}
          activity={selectedCategoryModal.activity}
          available={selectedCategoryModal.available}
          isIncome={selectedCategoryModal.isIncome}
          onClose={() => setSelectedCategoryModal(null)}
        />
      )}

      {/* Modal de Detalhes e Pagamento de Fatura (aberto a partir do Raio-X do Hero) */}
      {selectedInvoice && (
        <BudgetCardInvoiceModal
          month={month}
          isFuture={isFuture}
          invoice={selectedInvoice}
          onClose={() => setSelectedInvoiceAccountId(null)}
        />
      )}

      {/* Modal para Adicionar Valor ou Ajustar Envelope */}
      {!hidePlanning && adjustEnvelopeData && (
        <AdjustEnvelopeModal
          isOpen={Boolean(adjustEnvelopeData)}
          onClose={() => setAdjustEnvelopeData(null)}
          category={adjustEnvelopeData.category}
          month={month}
          currentBudgeted={adjustEnvelopeData.budgeted}
          currentActivity={adjustEnvelopeData.activity}
          currentAvailable={adjustEnvelopeData.available}
          availableToBudget={summary ? heroValue : undefined}
          isIncome={adjustEnvelopeData.isIncome}
          onSave={async (newBudgeted) => {
            const catId = adjustEnvelopeData.category.id
            if (!catId) return
            try {
              setSavingCategoryId(catId)
              await setBudget(month, catId, newBudgeted)
            } finally {
              setSavingCategoryId(null)
            }
          }}
        />
      )}

      {/* Modal Didático de Ajuda do Orçamento Base Zero */}
      {showHelpModal && (
        <Modal
          isOpen={true}
          onClose={() => setShowHelpModal(false)}
          size="md"
          title={
            <div className="flex items-center gap-2 text-indigo-400">
              <HelpCircle className="w-5 h-5" />
              <span className="text-slate-100 font-semibold text-base">
                {t('budget.helpModal.title')}
              </span>
            </div>
          }
          footer={
            <button
              type="button"
              onClick={() => setShowHelpModal(false)}
              className="btn-primary w-full py-2.5 text-xs font-semibold"
            >
              {t('common.actions.understoodClose')}
            </button>
          }
        >
          <div className="p-5 space-y-4 text-xs leading-relaxed text-slate-300">
            <div className="p-3.5 bg-[#101322] border border-indigo-500/30 rounded-2xl space-y-2">
              <h4 className="font-bold text-slate-100 flex items-center gap-1.5 text-sm">
                {t('budget.helpModal.heroQuestion')}
              </h4>
              <p className="text-slate-300 text-[11px] leading-relaxed">
                <Trans
                  i18nKey="budget.helpModal.heroIntro"
                  components={{ 1: <strong />, 3: <strong /> }}
                />
              </p>
              <div className="space-y-1.5 pt-1 text-[11px]">
                <div className="flex items-start gap-1.5">
                  <span className="text-indigo-400 font-bold whitespace-nowrap">{t('budget.helpModal.withExpectedLabel')}</span>
                  <span className="text-slate-300">
                    <Trans
                      i18nKey="budget.helpModal.withExpectedDesc"
                      components={{ 1: <strong />, 3: <strong />, 5: <strong /> }}
                    />
                  </span>
                </div>
                <div className="flex items-start gap-1.5">
                  <span className="text-indigo-400 font-bold whitespace-nowrap">{t('budget.helpModal.cashOnlyLabel')}</span>
                  <span className="text-slate-300">
                    <Trans
                      i18nKey="budget.helpModal.cashOnlyDesc"
                      components={{ 1: <strong /> }}
                    />
                  </span>
                </div>
                <div className="flex items-start gap-1.5 pt-1.5 border-t border-indigo-900/40">
                  <span className="text-indigo-400 font-bold whitespace-nowrap">{t('budget.helpModal.futureMonthsLabel')}</span>
                  <span className="text-slate-300">
                    <Trans
                      i18nKey="budget.helpModal.futureMonthsDesc"
                      components={{ 1: <strong />, 3: <strong /> }}
                    />
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="font-bold text-slate-200 text-xs uppercase tracking-wider">
                {t('budget.helpModal.howToReadTitle')}
              </h4>

              <div className="space-y-2.5 bg-slate-950 p-3.5 rounded-2xl border border-slate-800">
                <div>
                  <span className="font-bold text-indigo-300">{t('budget.helpModal.expensesTitle')}</span>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    <Trans
                      i18nKey="budget.helpModal.expensesDesc"
                      components={{ 1: <strong />, 3: <strong />, 5: <strong /> }}
                    />
                  </p>
                </div>
                <div className="border-t border-slate-800 pt-2.5">
                  <span className="font-bold text-amber-300">{t('budget.helpModal.cardsTitle')}</span>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    <Trans
                      i18nKey="budget.helpModal.cardsDesc"
                      components={{ 1: <strong />, 3: <strong /> }}
                    />
                  </p>
                </div>
                <div className="border-t border-slate-800 pt-2.5">
                  <span className="font-bold text-emerald-300">{t('budget.helpModal.incomeTitle')}</span>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    <Trans
                      i18nKey="budget.helpModal.incomeDesc"
                      components={{ 1: <strong />, 3: <strong />, 5: <strong /> }}
                    />
                  </p>
                </div>
                <div className="border-t border-slate-800 pt-2.5">
                  <span className="font-bold text-slate-200">{t('budget.helpModal.pastMonthsTitle')}</span>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    <Trans
                      i18nKey="budget.helpModal.pastMonthsDesc"
                      components={{ 1: <strong />, 3: <strong /> }}
                    />
                  </p>
                </div>
              </div>
            </div>

            <div className="p-3 bg-[#091a14] border border-emerald-800/40 rounded-xl text-[11px] text-emerald-300">
              <Trans
                i18nKey="budget.helpModal.goldenRule"
                values={{ zero: formatCurrency(0) }}
                components={{ 1: <strong />, 3: <strong />, 5: <strong /> }}
              />
            </div>
          </div>
        </Modal>
      )}

    </div>
  )
}
