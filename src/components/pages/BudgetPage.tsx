import { useState, useEffect, useMemo, type CSSProperties } from 'react'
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
  GitCompareArrows,
} from 'lucide-react'
import { useBudgetRows, useIncomeBudgetRows, useBudgetSummary } from '@/hooks/useBudget'
import { useBudgetMonthParam } from '@/hooks/useBudgetMonthParam'
import { useFinancialData } from '@/context/FinancialDataContext'
import { setBudget, copyFromPreviousMonth, clearMonthBudgets, coverMonthSpent } from '@/services/api/budget'
import { formatCurrency, formatMonthLabel, formatMonthShort, shiftMonth } from '@/utils/format'
import { useConfirm, useAlert } from '@/context/ConfirmContext'
import MonthNavigator from '@/components/atoms/MonthNavigator'
import TabPageHeader, { TAB_HEADER_ICON_BUTTON_CLASS } from '@/components/molecules/TabPageHeader'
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
  month?: string
  budgeted?: number
  activity?: number
  available?: number
  isIncome?: boolean
}

// ── Linhas de Receitas / Renda ────────────────────────────────

function IncomeCategoryRow({
  row,
  prevRow,
  prevMonth,
  prevMonthLabel,
  comparePreviousMonth = false,
  hidePlanning = false,
  onSelectCategory,
  onAdjustIncome,
  isRowSaving = false,
}: {
  row: IncomeCategoryBudgetRow
  prevRow?: IncomeCategoryBudgetRow
  prevMonth?: string
  prevMonthLabel?: string
  comparePreviousMonth?: boolean
  hidePlanning?: boolean
  onSelectCategory: (data: CategoryModalData) => void
  onAdjustIncome?: (row: IncomeCategoryBudgetRow) => void
  isRowSaving?: boolean
}) {
  const { t } = useTranslation()
  const prevReceived = prevRow?.received ?? 0
  const toReceive = Math.max(0, Math.round((row.expected - row.received) * 100) / 100)
  const hasToReceive = toReceive > 0.005

  const toReceiveColor = hasToReceive
    ? 'text-emerald-400 bg-emerald-950/40 border-emerald-800/40'
    : 'text-slate-400 bg-slate-800/50 border-slate-700/50'

  return (
    <tr className="group hover:bg-slate-800/30 transition-colors border-b border-slate-800/50 last:border-b-0">
      {/* Coluna 1: Categoria */}
      <td
        onClick={() =>
          onSelectCategory({
            category: row.category,
            budgeted: row.expected,
            activity: row.received,
            isIncome: true,
          })
        }
        className={`${comparePreviousMonth ? 'py-2 pl-2 sm:pl-3 pr-1' : 'py-2.5 pl-3 sm:pl-4 pr-2'} cursor-pointer`}
        title={t('budget.table.incomeTxTooltip')}
      >
        <div className="flex flex-col min-w-0 pr-0.5">
          <span
            className={`${comparePreviousMonth ? 'text-[11px] sm:text-xs' : 'text-xs sm:text-sm'} font-medium text-slate-200 group-hover:text-emerald-300 transition-colors break-words leading-tight`}
            title={row.category.name}
          >
            {row.category.name}
          </span>
        </div>
      </td>

      {/* Coluna opcional: Recebido no mês anterior */}
      {comparePreviousMonth && (
        <td
          onClick={() =>
            onSelectCategory({
              category: row.category,
              month: prevMonth,
              budgeted: prevRow?.expected ?? 0,
              activity: prevReceived,
              isIncome: true,
            })
          }
          className="py-2 px-1 text-center cursor-pointer select-none"
          title={t('budget.table.incomePrevReceivedTooltip', { month: prevMonthLabel ?? '' })}
        >
          <span className="text-[10px] sm:text-xs font-medium tabular-nums whitespace-nowrap text-slate-400">
            {prevReceived > 0.005 ? formatCurrency(prevReceived) : <span className="text-slate-500 font-normal">{formatCurrency(0)}</span>}
          </span>
        </td>
      )}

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
        className={`${comparePreviousMonth ? 'py-2 px-1' : 'py-2.5 px-2'} text-center cursor-pointer select-none`}
        title={t('budget.table.incomeReceivedTooltip')}
      >
        <span className={`${comparePreviousMonth ? 'text-[10px] sm:text-xs whitespace-nowrap' : 'text-xs sm:text-sm'} font-semibold tabular-nums text-slate-200`}>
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
          className="p-1 h-px text-center cursor-pointer select-none"
          title={t('budget.table.adjustIncomeTooltip')}
        >
          <div className="flex h-full items-center justify-center">
            {isRowSaving ? (
              <div className={`flex w-full h-full items-center justify-center gap-1 bg-emerald-950/40 border border-emerald-500/30 text-emerald-400 animate-pulse ${comparePreviousMonth ? 'min-h-9 px-1 py-0.5 rounded-md text-[10px]' : 'min-h-10 px-1.5 py-1 rounded-lg text-xs'}`}>
                <Loader2 className="w-3.5 h-3.5 animate-spin flex-shrink-0" />
                <span className="tabular-nums font-medium text-[10px]">{t('common.actions.saving')}</span>
              </div>
            ) : (
              <div
                className={`flex w-full h-full items-center justify-center border tabular-nums font-semibold transition-colors hover:brightness-110 active:scale-95 ${
                  comparePreviousMonth
                    ? 'min-h-9 px-1 py-0.5 rounded-md text-[10px] sm:text-xs whitespace-nowrap'
                    : 'min-h-10 px-1.5 py-1 rounded-lg text-xs sm:text-sm'
                } ${toReceiveColor}`}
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

function BudgetTableColGroup({
  hidePlanning,
  comparePreviousMonth,
}: {
  hidePlanning: boolean
  comparePreviousMonth: boolean
}) {
  return (
    <colgroup>
      <col />
      {comparePreviousMonth && (
        <col className={hidePlanning ? 'w-[76px] sm:w-24' : 'w-[68px] sm:w-24'} />
      )}
      <col
        className={
          comparePreviousMonth
            ? hidePlanning
              ? 'w-[84px] sm:w-28'
              : 'w-[74px] sm:w-24'
            : hidePlanning
            ? 'w-24 sm:w-28'
            : 'w-[84px] sm:w-28'
        }
      />
      {!hidePlanning && (
        <col className={comparePreviousMonth ? 'w-[82px] sm:w-28' : 'w-24 sm:w-32'} />
      )}
    </colgroup>
  )
}

function IncomeGroupRow({
  row,
  prevGroupReceived = 0,
  prevCategoryRowById,
  prevMonth,
  prevMonthLabel,
  comparePreviousMonth = false,
  hidePlanning = false,
  onSelectCategory,
  onAdjustIncome,
  savingCategoryId,
}: {
  row: IncomeGroupBudgetRow
  prevGroupReceived?: number
  prevCategoryRowById?: Map<string, IncomeCategoryBudgetRow>
  prevMonth?: string
  prevMonthLabel?: string
  comparePreviousMonth?: boolean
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
        <BudgetTableColGroup hidePlanning={hidePlanning} comparePreviousMonth={comparePreviousMonth} />
        <tbody>
          <tr
            className={`group/grow cursor-pointer select-none border-emerald-800 bg-emerald-950 transition-colors hover:bg-emerald-900 active:bg-emerald-800 ${open ? 'border-b' : ''}`}
            onClick={() => setOpen(o => !o)}
          >
            <td className={comparePreviousMonth ? 'py-2.5 pl-2 pr-1 sm:pl-3' : 'py-3.5 pl-3 pr-2 sm:pl-4'}>
              <div className={`flex items-center ${comparePreviousMonth ? 'gap-1 sm:gap-1.5' : 'gap-1.5 sm:gap-2'} min-w-0`}>
                <div className={`${comparePreviousMonth ? 'h-4' : 'h-5'} w-1 shrink-0 rounded-full bg-emerald-400`} />
                <span className="text-emerald-400 group-hover/grow:text-emerald-200 transition-transform flex-shrink-0">
                  <ChevronDown className={`${comparePreviousMonth ? 'w-3 h-3' : 'w-3.5 h-3.5'} transition-transform duration-200 ${open ? '' : '-rotate-90'}`} />
                </span>
                <span
                  className={`min-w-0 break-words font-extrabold uppercase leading-tight tracking-wide text-emerald-100 ${comparePreviousMonth ? 'text-[10px] sm:text-xs' : 'text-xs sm:text-sm'}`}
                  title={row.group.name}
                >
                  {row.group.name}
                </span>
              </div>
            </td>

            {/* Subtotal Recebido no mês anterior */}
            {comparePreviousMonth && (
              <td
                className="py-2 px-1 text-center select-none"
                title={t('budget.table.groupPrevReceivedTooltip', { month: prevMonthLabel ?? '' })}
              >
                <span className="text-[10px] sm:text-xs font-semibold tabular-nums whitespace-nowrap text-emerald-200/75">
                  {prevGroupReceived > 0.005 ? formatCurrency(prevGroupReceived) : <span className="text-slate-500 font-normal">{formatCurrency(0)}</span>}
                </span>
              </td>
            )}

            {/* Subtotal Recebido */}
            <td
              className={`${comparePreviousMonth ? 'py-2 px-1' : 'py-2.5 px-2'} text-center select-none`}
              title={t('budget.table.groupReceivedTooltip')}
            >
              <span className={`${comparePreviousMonth ? 'text-[10px] sm:text-xs whitespace-nowrap' : 'text-xs sm:text-sm'} font-bold tabular-nums text-emerald-100`}>
                {totalReceived > 0.005 ? formatCurrency(totalReceived) : <span className="text-slate-500 font-normal">{formatCurrency(0)}</span>}
              </span>
            </td>

            {/* Subtotal A Receber (oculto em meses finalizados) */}
            {!hidePlanning && (
              <td
                className={`${comparePreviousMonth ? 'py-2 px-1' : 'py-2.5 px-2'} text-center select-none`}
                title={t('budget.table.groupToReceiveTooltip')}
              >
                <span className={`inline-block font-bold tabular-nums ${comparePreviousMonth ? 'text-[10px] sm:text-xs whitespace-nowrap' : 'text-xs sm:text-sm'} ${totalToReceiveColor}`}>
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
                prevRow={c.category.id ? prevCategoryRowById?.get(c.category.id) : undefined}
                prevMonth={prevMonth}
                prevMonthLabel={prevMonthLabel}
                comparePreviousMonth={comparePreviousMonth}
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

// ── Linha de categoria de Despesas ────────────────────────────

function CategoryRow({
  row,
  prevRow,
  prevMonth,
  prevMonthLabel,
  comparePreviousMonth = false,
  hidePlanning = false,
  onSelectCategory,
  onAdjustEnvelope,
  isRowSaving = false,
}: {
  row: CategoryBudgetRow
  prevRow?: CategoryBudgetRow
  prevMonth?: string
  prevMonthLabel?: string
  comparePreviousMonth?: boolean
  hidePlanning?: boolean
  onSelectCategory: (data: CategoryModalData) => void
  onAdjustEnvelope: (row: CategoryBudgetRow) => void
  isRowSaving?: boolean
}) {
  const { t } = useTranslation()
  const spent = Math.abs(row.activity || 0)
  const prevSpent = Math.abs(prevRow?.activity || 0)
  const available = row.available || 0
  const isOverspent = !hidePlanning && available < -0.005

  const limitColor = isOverspent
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
        className={`${comparePreviousMonth ? 'py-2 pl-2 sm:pl-3 pr-1' : 'py-2.5 pl-3 sm:pl-4 pr-2'} cursor-pointer ${
          isOverspent ? 'border-l-2 border-l-rose-500' : ''
        }`}
        title={t('budget.table.categoryTxTooltip')}
      >
        <span
          className={`block min-w-0 pr-0.5 font-medium text-slate-200 group-hover:text-indigo-300 transition-colors break-words leading-tight ${comparePreviousMonth ? 'text-[11px] sm:text-xs' : 'text-xs sm:text-sm'}`}
          title={row.category.name}
        >
          {row.category.name}
        </span>
      </td>

      {/* Coluna opcional: Gasto no mês anterior */}
      {comparePreviousMonth && (
        <td
          onClick={() =>
            onSelectCategory({
              category: row.category,
              month: prevMonth,
              budgeted: prevRow?.budgeted ?? 0,
              activity: prevRow?.activity ?? 0,
              available: prevRow?.available ?? 0,
              isIncome: false,
            })
          }
          className="py-2 px-1 text-center cursor-pointer select-none"
          title={t('budget.table.categoryPrevSpentTooltip', { month: prevMonthLabel ?? '' })}
        >
          <span className="text-[10px] sm:text-xs font-medium tabular-nums whitespace-nowrap text-slate-400">
            {prevSpent > 0.005 ? formatCurrency(prevSpent) : <span className="text-slate-500 font-normal">{formatCurrency(0)}</span>}
          </span>
        </td>
      )}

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
        className={`${comparePreviousMonth ? 'py-2 px-1' : 'py-2.5 px-2'} text-center cursor-pointer select-none`}
        title={t('budget.table.categorySpentTooltip')}
      >
        <span className={`${comparePreviousMonth ? 'text-[10px] sm:text-xs whitespace-nowrap' : 'text-xs sm:text-sm'} font-semibold tabular-nums text-slate-200`}>
          {spent > 0.005 ? formatCurrency(spent) : <span className="text-slate-500 font-normal">{formatCurrency(0)}</span>}
        </span>
      </td>

      {/* Coluna 3: Limite (oculto em meses finalizados) */}
      {!hidePlanning && (
        <td className="p-1 h-px text-center">
          <div className="flex h-full items-center justify-center">
            {isRowSaving ? (
              <div className={`flex w-full h-full items-center justify-center gap-1 bg-indigo-950/40 border border-indigo-500/30 text-indigo-400 animate-pulse ${comparePreviousMonth ? 'min-h-9 px-1 py-0.5 rounded-md text-[10px]' : 'min-h-10 px-1.5 py-1 rounded-lg text-xs'}`}>
                <Loader2 className="w-3.5 h-3.5 animate-spin flex-shrink-0" />
                <span className="tabular-nums font-medium text-[10px]">{t('common.actions.saving')}</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onAdjustEnvelope(row)}
                aria-label={t('budget.table.editCategoryLimit', { category: row.category.name })}
                className={`flex w-full h-full items-center justify-center border tabular-nums font-semibold ${
                  comparePreviousMonth
                    ? 'min-h-9 px-1 py-0.5 rounded-md text-[10px] sm:text-xs whitespace-nowrap'
                    : 'min-h-10 px-1.5 py-1 rounded-lg text-xs'
                } ${limitColor}`}
              >
                {formatCurrency(row.budgeted)}
              </button>
            )}
          </div>
        </td>
      )}
    </tr>
  )
}

// ── Linha de grupo de Despesas ────────────────────────────────

function GroupRow({
  row,
  prevGroupSpent = 0,
  prevCategoryRowById,
  prevMonth,
  prevMonthLabel,
  comparePreviousMonth = false,
  hidePlanning = false,
  onSelectCategory,
  onAdjustEnvelope,
  savingCategoryId,
}: {
  row: GroupBudgetRow
  prevGroupSpent?: number
  prevCategoryRowById?: Map<string, CategoryBudgetRow>
  prevMonth?: string
  prevMonthLabel?: string
  comparePreviousMonth?: boolean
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
  const totalLimitColor = isOverspent
    ? 'text-rose-400'
    : totalAvailable > 0.005
    ? 'text-emerald-400'
    : 'text-slate-500 font-normal'

  return (
    <div className="rounded-xl border border-slate-800 budget-group-card overflow-hidden">
      <table className="w-full table-fixed">
        <BudgetTableColGroup hidePlanning={hidePlanning} comparePreviousMonth={comparePreviousMonth} />
        <tbody>
          <tr
            className={`group/grow cursor-pointer select-none border-indigo-800 bg-indigo-950 transition-colors hover:bg-indigo-900 active:bg-indigo-800 ${open ? 'border-b' : ''}`}
            onClick={() => setOpen(o => !o)}
          >
            <td className={comparePreviousMonth ? 'py-2.5 pl-2 pr-1 sm:pl-3' : 'py-3.5 pl-3 pr-2 sm:pl-4'}>
              <div className={`flex items-center ${comparePreviousMonth ? 'gap-1 sm:gap-1.5' : 'gap-1.5 sm:gap-2'} min-w-0`}>
                <div className={`${comparePreviousMonth ? 'h-4' : 'h-5'} w-1 shrink-0 rounded-full bg-indigo-400`} />
                <span className="text-indigo-400 group-hover/grow:text-indigo-200 transition-transform flex-shrink-0">
                  <ChevronDown className={`${comparePreviousMonth ? 'w-3 h-3' : 'w-3.5 h-3.5'} transition-transform duration-200 ${open ? '' : '-rotate-90'}`} />
                </span>
                <span
                  className={`min-w-0 break-words font-extrabold uppercase leading-tight tracking-wide text-indigo-100 ${comparePreviousMonth ? 'text-[10px] sm:text-xs' : 'text-xs sm:text-sm'}`}
                  title={row.group.name}
                >
                  {row.group.name}
                </span>
              </div>
            </td>

            {/* Subtotal Gasto no mês anterior */}
            {comparePreviousMonth && (
              <td
                className="py-2 px-1 text-center select-none"
                title={t('budget.table.groupPrevSpentTooltip', { month: prevMonthLabel ?? '' })}
              >
                <span className="text-[10px] sm:text-xs font-semibold tabular-nums whitespace-nowrap text-indigo-200/75">
                  {prevGroupSpent > 0.005 ? formatCurrency(prevGroupSpent) : <span className="text-slate-500 font-normal">{formatCurrency(0)}</span>}
                </span>
              </td>
            )}

            {/* Subtotal Gasto */}
            <td
              className={`${comparePreviousMonth ? 'py-2 px-1' : 'py-2.5 px-2'} text-center select-none`}
              title={t('budget.table.groupSpentTooltip')}
            >
              <span className={`${comparePreviousMonth ? 'text-[10px] sm:text-xs whitespace-nowrap' : 'text-xs sm:text-sm'} font-bold tabular-nums text-indigo-100`}>
                {totalSpent > 0.005 ? formatCurrency(totalSpent) : <span className="text-slate-500 font-normal">{formatCurrency(0)}</span>}
              </span>
            </td>

            {/* Subtotal do limite (oculto em meses finalizados) */}
            {!hidePlanning && (
              <td
                className={`${comparePreviousMonth ? 'py-2 px-1' : 'py-2.5 px-2'} text-center select-none`}
                title={t('budget.table.groupLimitTooltip')}
              >
                <span className={`inline-block font-bold tabular-nums ${comparePreviousMonth ? 'text-[10px] sm:text-xs whitespace-nowrap' : 'text-xs sm:text-sm'} ${totalLimitColor}`}>
                  {formatCurrency(row.totalBudgeted)}
                </span>
              </td>
            )}
          </tr>
          {open &&
            row.categories.map(cat => (
              <CategoryRow
                key={cat.category.id}
                row={cat}
                prevRow={cat.category.id ? prevCategoryRowById?.get(cat.category.id) : undefined}
                prevMonth={prevMonth}
                prevMonthLabel={prevMonthLabel}
                comparePreviousMonth={comparePreviousMonth}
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
  const [comparePreviousMonth, setComparePreviousMonth] = useState<boolean>(() => {
    try {
      return localStorage.getItem('fin_budget_compare_prev') === '1'
    } catch {
      return false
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

  const handleToggleComparePreviousMonth = () => {
    setComparePreviousMonth(prev => {
      const next = !prev
      try {
        localStorage.setItem('fin_budget_compare_prev', next ? '1' : '0')
      } catch {
        // ignore
      }
      return next
    })
  }

  const { isInitialSyncing } = useFinancialData()
  const prevMonth = shiftMonth(loadedMonth, -1)
  const prevMonthShort = formatMonthShort(prevMonth)
  const prevMonthLabel = formatMonthLabel(prevMonth)
  const rows = useBudgetRows(loadedMonth)
  const incomeRows = useIncomeBudgetRows(loadedMonth)
  const prevRows = useBudgetRows(prevMonth, 'cash', comparePreviousMonth)
  const prevIncomeRows = useIncomeBudgetRows(prevMonth, 'cash', comparePreviousMonth)
  const summary = useBudgetSummary(loadedMonth)

  const { prevGroupSpentById, prevCategoryRowById } = useMemo(() => {
    const groupMap = new Map<string, number>()
    const catMap = new Map<string, CategoryBudgetRow>()
    if (prevRows) {
      for (const group of prevRows) {
        if (group.group.id) groupMap.set(group.group.id, Math.abs(group.totalActivity || 0))
        for (const cat of group.categories) {
          if (cat.category.id) catMap.set(cat.category.id, cat)
        }
      }
    }
    return { prevGroupSpentById: groupMap, prevCategoryRowById: catMap }
  }, [prevRows])

  const { prevIncomeGroupReceivedById, prevIncomeCategoryRowById } = useMemo(() => {
    const groupMap = new Map<string, number>()
    const catMap = new Map<string, IncomeCategoryBudgetRow>()
    if (prevIncomeRows) {
      for (const group of prevIncomeRows) {
        if (group.group.id) groupMap.set(group.group.id, group.totalReceived || 0)
        for (const cat of group.categories) {
          if (cat.category.id) catMap.set(cat.category.id, cat)
        }
      }
    }
    return { prevIncomeGroupReceivedById: groupMap, prevIncomeCategoryRowById: catMap }
  }, [prevIncomeRows])

  const selectedModalMonth = selectedCategoryModal?.month ?? month
  const isSelectedCurrentMonth = selectedModalMonth === month
  const selectedExpense = selectedCategoryModal && !selectedCategoryModal.isIncome && isSelectedCurrentMonth
    ? rows?.flatMap(group => group.categories).find(row => row.category.id === selectedCategoryModal.category.id)
    : undefined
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

    const ok = await confirm({
      title: t('budget.actions.copyTitle'),
      message: t('budget.actions.copyMessage', { prev: prevLabel, current: currentLabel }),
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
          message: t('budget.actions.copyEmptyMessage'),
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
    const ok = await confirm({
      title: t('budget.actions.coverTitle'),
      message: t('budget.actions.coverMessage'),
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
    const ok = await confirm({
      title: t('budget.actions.clearTitle'),
      message: t('budget.actions.clearMessage'),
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
  const showRealized = !isFuture && viewMode === 'cash'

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

  const selectedInvoice = selectedInvoiceAccountId
    ? summary?.cardInvoices?.find(c => c.accountId === selectedInvoiceAccountId) ?? null
    : null

  return (
    <div className="flex flex-col h-full">

      {/* ── Header Principal ─────────────────────────────────── */}
      <TabPageHeader
        leading={
          <MonthNavigator
            month={month}
            onChangeMonth={handleMonthChange}
            maxMonth={maxMonth}
            nextDisabledTitle={t('common.dates.futureLimitReached')}
            size="lg"
            showStatusBadge
          />
        }
        actions={
          <>
            <button
              type="button"
              onClick={handleToggleComparePreviousMonth}
              aria-pressed={comparePreviousMonth}
              className={`${TAB_HEADER_ICON_BUTTON_CLASS} ${
                comparePreviousMonth
                  ? '!bg-indigo-950 !border-indigo-500/50 !text-indigo-300'
                  : ''
              }`}
              title={
                comparePreviousMonth
                  ? t('budget.header.compareActiveTitle')
                  : t('budget.header.compareTitle')
              }
              aria-label={t('budget.header.compareAria')}
            >
              <GitCompareArrows className="w-4 h-4 flex-shrink-0" />
            </button>
            <Link
              to={categoriesLocation}
              className={TAB_HEADER_ICON_BUTTON_CLASS}
              title={t('budget.header.categoriesTitle')}
              aria-label={t('budget.header.categoriesAria')}
            >
              <Tags className="w-4 h-4 flex-shrink-0" />
            </Link>
            <div className="relative flex">
              <button
                type="button"
                onClick={() => setShowMenu(s => !s)}
                disabled={isProcessingBudget || isBudgetLoading}
                className={`${TAB_HEADER_ICON_BUTTON_CLASS} ${
                  showMenu
                    ? '!bg-indigo-950 !border-indigo-500/50 !text-indigo-300'
                    : ''
                } ${isProcessingBudget || isBudgetLoading ? 'opacity-50 !cursor-not-allowed' : ''}`}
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
          </>
        }
      />

      {/* Linha de resumo */}
      {showSummary && (isBudgetLoading || summary) && (
        <div className="bg-slate-900 border-b border-slate-800 flex-shrink-0 px-4 py-2.5">
          {isBudgetLoading ? (
            <div className="flex items-center gap-2" aria-busy="true" aria-label={t('budget.hero.loadingAria')}>
              <div className="flex-1 flex flex-col px-3.5 py-2.5 rounded-xl border bg-slate-800/40 border-slate-800/80 shadow-sm">
                <div className="w-full h-7 rounded-lg bg-slate-800/70 border border-slate-800 animate-pulse mb-2.5" />
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1.5">
                    <div className="h-2.5 w-24 rounded bg-slate-800 animate-pulse" />
                    <div className="h-7 w-36 max-w-full rounded-md bg-slate-700/70 animate-pulse" />
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <div className="h-2.5 w-12 rounded bg-slate-800 animate-pulse" />
                    <div className="h-3 w-20 rounded bg-slate-800 animate-pulse" />
                    <div className="h-3 w-20 rounded bg-slate-800 animate-pulse" />
                  </div>
                </div>
              </div>
            </div>
          ) : summary ? (
            <div className="flex items-center gap-2">
            {/* Hero card — valor principal */}
            <div
              className={`flex-1 flex flex-col min-w-0 px-3.5 py-2.5 rounded-xl border shadow-sm transition-all duration-300 budget-hero-card ${heroBgBorder}`}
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

              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col min-w-0">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 flex items-center gap-1 mb-0.5">
                    {t('budget.hero.titleToBudget')}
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
                    <span className={`max-w-full break-words text-xl sm:text-2xl font-extrabold tabular-nums tracking-tight leading-none ${heroColor}`}>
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

                <div className="min-w-0 text-right">
                  <p className="mb-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {showRealized ? t('budget.hero.realized') : t('budget.hero.planned')}
                  </p>
                  <dl className="space-y-0.5 text-[11px] leading-tight">
                    <div className="flex flex-wrap items-baseline justify-end gap-x-1.5">
                      <dt className="text-slate-400">{t('budget.table.expensesHeader')}</dt>
                      <dd className="max-w-full break-words font-semibold tabular-nums text-rose-300">
                        {formatCurrency(showRealized ? summary.realized?.expenses ?? 0 : summary.totalBudgeted)}
                      </dd>
                    </div>
                    <div className="flex flex-wrap items-baseline justify-end gap-x-1.5">
                      <dt className="text-slate-400">{t('budget.table.incomeHeader')}</dt>
                      <dd className="max-w-full break-words font-semibold tabular-nums text-emerald-400">
                        {formatCurrency((showRealized ? summary.realized?.income : summary.totalExpectedIncome) ?? 0)}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              {isFuture && futureViewMode === 'accumulated' && (summary.rolloverFromPreviousMonth ?? 0) !== 0 && (
                <span
                  className="mt-1.5 self-end text-right text-[9px] font-semibold px-1.5 py-0.5 rounded-md bg-slate-700/80 text-slate-300 border border-slate-600/60"
                  title={t('budget.hero.priorBalanceTitle', { value: formatCurrency(summary.rolloverFromPreviousMonth ?? 0) })}
                >
                  {t('budget.hero.priorBalanceBadge', { value: formatCurrency(summary.rolloverFromPreviousMonth ?? 0) })}
                </span>
              )}

              {/* Demonstrativo expansível ("Raio-X" do valor A Orçar) */}
              {showHeroBreakdown && (
                <BudgetHeroBreakdown
                  summary={summary}
                  isFuture={isFuture}
                  isProjectedView={isProjectedView}
                  futureViewMode={futureViewMode}
                  onSelectCardInvoice={inv => setSelectedInvoiceAccountId(inv.accountId)}
                />
              )}
            </div>
            </div>
          ) : null}
        </div>
      )}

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
                    <BudgetTableColGroup hidePlanning={hidePlanning} comparePreviousMonth={comparePreviousMonth} />
                    <thead>
                      <tr className={`${comparePreviousMonth ? 'text-[9px] sm:text-[11px]' : 'text-[10px] sm:text-xs'} font-bold text-slate-300 uppercase tracking-wider`}>
                        <th
                          className={`${comparePreviousMonth ? 'py-2 sm:py-2.5 pl-2 sm:pl-3 pr-1' : 'py-2.5 sm:py-3 pl-3 sm:pl-4 pr-2'} text-left`}
                          title={t('budget.table.expensesHeaderTitle')}
                        >
                          <div className="flex items-center gap-1.5 sm:gap-2">
                            <span className={`inline-flex items-center rounded-md bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 font-bold tracking-wider uppercase shadow-sm ${comparePreviousMonth ? 'gap-1 px-1.5 py-0.5 text-[9px] sm:text-[11px]' : 'gap-1.5 px-2 py-0.5 text-[10px] sm:text-xs'}`}>
                              <Layers className={`${comparePreviousMonth ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-indigo-400 flex-shrink-0`} />
                              {t('budget.table.expensesHeader')}
                            </span>
                          </div>
                        </th>
                        {comparePreviousMonth && (
                          <th
                            className="py-2 sm:py-2.5 px-1 text-center text-slate-400 font-bold whitespace-nowrap"
                            title={t('budget.table.prevSpentHeaderTitle', { month: prevMonthLabel })}
                          >
                            {prevMonthShort}
                          </th>
                        )}
                        <th
                          className={`${
                            comparePreviousMonth ? 'py-2 sm:py-2.5 px-1' : 'py-2.5 sm:py-3 px-2'
                          } text-center text-slate-300 font-bold`}
                          title={t('budget.table.spentHeaderTitle')}
                        >
                          {t('budget.table.spentHeader')}
                        </th>
                        {!hidePlanning && (
                          <th
                            className={`${comparePreviousMonth ? 'py-2 sm:py-2.5 px-1' : 'py-2.5 sm:py-3 px-2'} text-center text-slate-300 font-bold`}
                            title={t('budget.table.limitHeaderTitle')}
                          >
                            {t('budget.table.limitHeader')}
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
                      prevGroupSpent={row.group.id ? (prevGroupSpentById.get(row.group.id) ?? 0) : 0}
                      prevCategoryRowById={prevCategoryRowById}
                      prevMonth={prevMonth}
                      prevMonthLabel={prevMonthLabel}
                      comparePreviousMonth={comparePreviousMonth}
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
                    <BudgetTableColGroup hidePlanning={hidePlanning} comparePreviousMonth={comparePreviousMonth} />
                    <thead>
                      <tr className={`${comparePreviousMonth ? 'text-[9px] sm:text-[11px]' : 'text-[10px] sm:text-xs'} font-bold text-emerald-300 uppercase tracking-wider`}>
                        <th
                          className={`${comparePreviousMonth ? 'py-2 sm:py-2.5 pl-2 sm:pl-3 pr-1' : 'py-2.5 sm:py-3 pl-3 sm:pl-4 pr-2'} text-left`}
                          title={t('budget.table.incomeHeaderTitle')}
                        >
                          <div className="flex items-center gap-1.5 sm:gap-2">
                            <span className={`inline-flex items-center rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold tracking-wider uppercase shadow-sm ${comparePreviousMonth ? 'gap-1 px-1.5 py-0.5 text-[9px] sm:text-[11px]' : 'gap-1.5 px-2 py-0.5 text-[10px] sm:text-xs'}`}>
                              <ArrowUpRight className={`${comparePreviousMonth ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-emerald-400 flex-shrink-0`} />
                              {t('budget.table.incomeHeader')}
                            </span>
                          </div>
                        </th>
                        {comparePreviousMonth && (
                          <th
                            className="py-2 sm:py-2.5 px-1 text-center text-emerald-400/75 font-bold whitespace-nowrap"
                            title={t('budget.table.prevReceivedHeaderTitle', { month: prevMonthLabel })}
                          >
                            {prevMonthShort}
                          </th>
                        )}
                        <th
                          className={`${
                            comparePreviousMonth ? 'py-2 sm:py-2.5 px-1' : 'py-2.5 sm:py-3 px-2'
                          } text-center text-emerald-300 font-bold`}
                          title={t('budget.table.receivedHeaderTitle')}
                        >
                          {t('budget.table.receivedHeader')}
                        </th>
                        {!hidePlanning && (
                          <th
                            className={`${comparePreviousMonth ? 'py-2 sm:py-2.5 px-1' : 'py-2.5 sm:py-3 px-2'} text-center text-emerald-300 font-bold`}
                            title={t('budget.table.toReceiveHeaderTitle')}
                          >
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
                      prevGroupReceived={row.group.id ? (prevIncomeGroupReceivedById.get(row.group.id) ?? 0) : 0}
                      prevCategoryRowById={prevIncomeCategoryRowById}
                      prevMonth={prevMonth}
                      prevMonthLabel={prevMonthLabel}
                      comparePreviousMonth={comparePreviousMonth}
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
          month={selectedModalMonth}
          budgeted={selectedExpense?.budgeted ?? selectedCategoryModal.budgeted}
          activity={selectedExpense?.activity ?? selectedCategoryModal.activity}
          available={selectedExpense?.available ?? selectedCategoryModal.available}
          isIncome={selectedCategoryModal.isIncome}
          onEditLimit={!hidePlanning && isSelectedCurrentMonth && selectedExpense ? () => {
            setAdjustEnvelopeData(selectedExpense)
            setSelectedCategoryModal(null)
          } : undefined}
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
