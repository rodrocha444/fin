import { useState, useEffect, useCallback, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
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
import { useFinancialData } from '@/context/FinancialDataContext'
import { setBudget, copyFromPreviousMonth, clearMonthBudgets, coverMonthSpent } from '@/services/api/budget'
import { formatCurrency, currentMonth, formatMonthLabel, shiftMonth } from '@/utils/format'
import { getSavedBudgetRegime, saveBudgetRegime, type AccountingRegime } from '@/utils/accountingRegime'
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
  isPastMonth = false,
  onSelectCategory,
  onAdjustIncome,
  isRowSaving = false,
}: {
  row: IncomeCategoryBudgetRow
  month: string
  budgetRegime?: AccountingRegime
  isPastMonth?: boolean
  onSelectCategory: (data: CategoryModalData) => void
  onAdjustIncome?: (row: IncomeCategoryBudgetRow) => void
  isRowSaving?: boolean
}) {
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
        title="Toque para ver as transações desta receita"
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
        className={`py-2.5 text-right cursor-pointer select-none ${isPastMonth ? 'pl-2 pr-3 sm:pr-4' : 'px-2'}`}
        title="Total já recebido nesta receita"
      >
        <span className="text-xs sm:text-sm font-semibold tabular-nums text-slate-200">
          {row.received > 0.005 ? formatCurrency(row.received) : <span className="text-slate-500 font-normal">R$ 0,00</span>}
        </span>
      </td>

      {/* Coluna 3: A Receber / Status (oculto em meses finalizados) */}
      {!isPastMonth && (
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
          title="Toque para ajustar o valor a receber desta receita"
        >
          <div className="flex items-center justify-end">
            {isRowSaving ? (
              <div className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-950/40 border border-emerald-500/30 text-emerald-400 text-xs animate-pulse">
                <Loader2 className="w-3.5 h-3.5 animate-spin flex-shrink-0" />
                <span className="tabular-nums font-medium text-[11px]">Salvando…</span>
              </div>
            ) : (
              <div
                className={`inline-flex items-center justify-center px-2.5 py-1 rounded-lg border text-xs sm:text-sm tabular-nums font-semibold transition-colors hover:brightness-110 active:scale-95 ${toReceiveColor}`}
              >
                {hasToReceive
                  ? formatCurrency(toReceive)
                  : <span className="text-slate-500 font-normal">R$ 0,00</span>}
              </div>
            )}
          </div>
        </td>
      )}
    </tr>
  )
}

function BudgetTableColGroup({ isPastMonth }: { isPastMonth: boolean }) {
  return (
    <colgroup>
      {isPastMonth ? (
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
  isPastMonth = false,
  onSelectCategory,
  onAdjustIncome,
  savingCategoryId,
}: {
  row: IncomeGroupBudgetRow
  month: string
  budgetRegime?: AccountingRegime
  isPastMonth?: boolean
  onSelectCategory: (data: CategoryModalData) => void
  onAdjustIncome?: (row: IncomeCategoryBudgetRow) => void
  savingCategoryId?: string | null
}) {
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
        <BudgetTableColGroup isPastMonth={isPastMonth} />
        <tbody>
          <tr
            className={`cursor-pointer select-none bg-emerald-950/60 hover:bg-emerald-950/80 active:bg-emerald-900/50 transition-colors group/grow border-emerald-900/50 ${open ? 'border-b' : 'border-b-0'}`}
            onClick={() => setOpen(o => !o)}
          >
            <td className="py-2.5 pl-3 sm:pl-4 pr-2">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <div className="w-1 h-3.5 sm:h-4 rounded-full bg-emerald-500 flex-shrink-0" />
                <span className="text-emerald-400 group-hover/grow:text-emerald-200 transition-transform flex-shrink-0">
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${open ? '' : '-rotate-90'}`} />
                </span>
                <span
                  className="break-words leading-tight text-xs sm:text-sm font-bold text-emerald-300 uppercase tracking-wide truncate"
                  title={row.group.name}
                >
                  {row.group.name}
                </span>
              </div>
            </td>

            {/* Subtotal Recebido */}
            <td
              className={`py-2.5 text-right select-none ${isPastMonth ? 'pl-2 pr-3 sm:pr-4' : 'px-2'}`}
              title="Subtotal recebido neste grupo"
            >
              <span className="text-xs sm:text-sm font-bold tabular-nums text-emerald-100">
                {totalReceived > 0.005 ? formatCurrency(totalReceived) : <span className="text-slate-500 font-normal">R$ 0,00</span>}
              </span>
            </td>

            {/* Subtotal A Receber (oculto em meses finalizados) */}
            {!isPastMonth && (
              <td
                className="py-2.5 pl-2 pr-3 sm:pr-4 text-right select-none"
                title="Subtotal a receber neste grupo"
              >
                <span className={`inline-block pr-2.5 text-xs sm:text-sm font-bold tabular-nums ${totalToReceiveColor}`}>
                  {hasTotalToReceive ? formatCurrency(totalToReceive) : 'R$ 0,00'}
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
                isPastMonth={isPastMonth}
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
  isPastMonth = false,
  onSelectCategory,
  onAdjustEnvelope,
  isRowSaving = false,
}: {
  row: CategoryBudgetRow
  month: string
  budgetRegime?: AccountingRegime
  isPastMonth?: boolean
  onSelectCategory: (data: CategoryModalData) => void
  onAdjustEnvelope: (row: CategoryBudgetRow) => void
  isRowSaving?: boolean
}) {
  const spent = Math.abs(row.activity || 0)
  const available = row.available || 0
  const isOverspent = !isPastMonth && available < -0.005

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
        title="Toque para ver as transações desta categoria"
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
        className={`py-2.5 text-right cursor-pointer select-none ${isPastMonth ? 'pl-2 pr-3 sm:pr-4' : 'px-2'}`}
        title="Total gasto no mês nesta categoria"
      >
        <span className="text-xs sm:text-sm font-semibold tabular-nums text-slate-200">
          {spent > 0.005 ? formatCurrency(spent) : <span className="text-slate-500 font-normal">R$ 0,00</span>}
        </span>
      </td>

      {/* Coluna 3: Saldo Disponível (oculto em meses finalizados) */}
      {!isPastMonth && (
        <td
          onClick={(e) => {
            if (isRowSaving) return
            e.stopPropagation()
            onAdjustEnvelope(row)
          }}
          className="py-2.5 pl-2 pr-3 sm:pr-4 text-right cursor-pointer select-none"
          title={
            isOverspent
              ? `Atenção: faltam ${formatCurrency(Math.abs(available))}. Toque para ajustar envelope.`
              : 'Toque para ajustar o saldo disponível deste envelope'
          }
        >
          <div className="flex items-center justify-end">
            {isRowSaving ? (
              <div className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-950/40 border border-indigo-500/30 text-indigo-400 text-xs animate-pulse">
                <Loader2 className="w-3.5 h-3.5 animate-spin flex-shrink-0" />
                <span className="tabular-nums font-medium text-[11px]">Salvando…</span>
              </div>
            ) : (
              <div
                className={`inline-flex items-center justify-center px-2.5 py-1 rounded-lg border text-xs sm:text-sm tabular-nums font-semibold transition-colors hover:brightness-110 active:scale-95 ${availColor}`}
              >
                {isOverspent || available > 0.005
                  ? formatCurrency(Math.abs(available))
                  : <span className="text-slate-500 font-normal">R$ 0,00</span>}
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
  isPastMonth = false,
  onSelectCategory,
  onAdjustEnvelope,
  savingCategoryId,
}: {
  row: GroupBudgetRow
  month: string
  budgetRegime?: AccountingRegime
  isPastMonth?: boolean
  onSelectCategory: (data: CategoryModalData) => void
  onAdjustEnvelope: (row: CategoryBudgetRow) => void
  savingCategoryId?: string | null
}) {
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
        <BudgetTableColGroup isPastMonth={isPastMonth} />
        <tbody>
          <tr
            className={`cursor-pointer select-none bg-indigo-950/50 hover:bg-indigo-950/70 active:bg-indigo-900/50 transition-colors group/grow border-indigo-900/40 ${open ? 'border-b' : 'border-b-0'}`}
            onClick={() => setOpen(o => !o)}
          >
            <td className="py-2.5 pl-3 sm:pl-4 pr-2">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <div className="w-1 h-3.5 sm:h-4 rounded-full bg-indigo-500 flex-shrink-0" />
                <span className="text-indigo-400 group-hover/grow:text-indigo-200 transition-transform flex-shrink-0">
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${open ? '' : '-rotate-90'}`} />
                </span>
                <span
                  className="break-words leading-tight text-xs sm:text-sm font-bold text-indigo-200 uppercase tracking-wide truncate"
                  title={row.group.name}
                >
                  {row.group.name}
                </span>
              </div>
            </td>

            {/* Subtotal Gasto */}
            <td
              className={`py-2.5 text-right select-none ${isPastMonth ? 'pl-2 pr-3 sm:pr-4' : 'px-2'}`}
              title="Subtotal gasto neste grupo"
            >
              <span className="text-xs sm:text-sm font-bold tabular-nums text-indigo-100">
                {totalSpent > 0.005 ? formatCurrency(totalSpent) : <span className="text-slate-500 font-normal">R$ 0,00</span>}
              </span>
            </td>

            {/* Subtotal Disponível (oculto em meses finalizados) */}
            {!isPastMonth && (
              <td
                className="py-2.5 pl-2 pr-3 sm:pr-4 text-right select-none"
                title="Subtotal disponível neste grupo"
              >
                <span className={`inline-block pr-2.5 text-xs sm:text-sm font-bold tabular-nums ${totalAvailColor}`}>
                  {isOverspent || totalAvailable > 0.005
                    ? formatCurrency(Math.abs(totalAvailable))
                    : 'R$ 0,00'}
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
                isPastMonth={isPastMonth}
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
  const [month, setMonth] = useState(currentMonth)
  const [loadedMonth, setLoadedMonth] = useState(month)
  const [budgetRegime, setBudgetRegime] = useState<AccountingRegime>(getSavedBudgetRegime)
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
  const rows = useBudgetRows(loadedMonth, budgetRegime)
  const incomeRows = useIncomeBudgetRows(loadedMonth, budgetRegime)
  const summary = useBudgetSummary(loadedMonth, budgetRegime)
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

  const handleBudgetRegimeChange = (newRegime: AccountingRegime) => {
    setBudgetRegime(newRegime)
    saveBudgetRegime(newRegime)
  }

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

  const handleCopy = async () => {
    setShowMenu(false)
    if (isPastMonth) return
    const prevMonth = shiftMonth(month, -1)
    const prevLabel = formatMonthLabel(prevMonth)
    const currentLabel = formatMonthLabel(month)
    const regimeLabel = budgetRegime === 'accrual' ? 'Regime de Competência' : 'Regime de Caixa'

    const ok = await confirm({
      title: 'Copiar Orçamento do Mês Anterior?',
      message: `Deseja copiar todos os valores orçados de ${prevLabel} para ${currentLabel} (${regimeLabel})?`,
      details: 'Atenção: Quaisquer valores já orçados nas categorias correspondentes deste mês serão substituídos.',
      confirmText: 'Copiar Orçamento',
      variant: 'info',
    })

    if (!ok) return

    try {
      setIsProcessingBudget(true)
      const result = await copyFromPreviousMonth(month, budgetRegime)
      if (!result.success || result.copiedCount === 0) {
        await alert({
          title: 'Nenhum Orçamento Encontrado',
          message: `Não foram encontrados valores orçados anteriores para copiar no ${regimeLabel}.`,
          variant: 'info',
        })
      } else if (result.prevMonth !== prevMonth) {
        await alert({
          title: 'Orçamento Copiado',
          message: `Como o mês imediatamente anterior estava em branco, copiamos os valores do último orçamento configurado (${formatMonthLabel(result.prevMonth)}) para ${currentLabel} (${result.copiedCount} categorias).`,
          variant: 'success',
        })
      }
    } catch (err: any) {
      await alert({
        title: 'Erro ao Copiar Orçamento',
        message: err?.message || 'Ocorreu um erro inesperado ao copiar o orçamento.',
        variant: 'danger',
      })
    } finally {
      setIsProcessingBudget(false)
    }
  }

  const handleCoverSpent = async () => {
    setShowMenu(false)
    if (isPastMonth) return
    const ok = await confirm({
      title: 'Cobrir Gastos do Mês?',
      message: `Deseja ajustar o valor orçado de cada categoria para cobrir exatamente o que foi gasto neste mês (${budgetRegime === 'accrual' ? 'Regime de Competência' : 'Regime de Caixa'})?`,
      confirmText: 'Cobrir Gastos',
      variant: 'info',
    })
    if (ok) {
      try {
        setIsProcessingBudget(true)
        await coverMonthSpent(month, rows, budgetRegime)
      } catch (err: any) {
        await alert({
          title: 'Erro ao Cobrir Gastos',
          message: err?.message || 'Erro inesperado ao cobrir gastos.',
          variant: 'danger',
        })
      } finally {
        setIsProcessingBudget(false)
      }
    }
  }

  const handleClear = async () => {
    setShowMenu(false)
    if (isPastMonth) return
    const ok = await confirm({
      title: 'Zerar Orçamento?',
      message: `Deseja zerar todos os valores orçados deste mês no modelo ${budgetRegime === 'accrual' ? 'de Competência' : 'de Caixa'}?`,
      confirmText: 'Zerar Orçamento',
      variant: 'warning',
    })
    if (ok) {
      try {
        setIsProcessingBudget(true)
        await clearMonthBudgets(month, budgetRegime)
      } catch (err: any) {
        await alert({
          title: 'Erro ao Zerar Orçamento',
          message: err?.message || 'Erro inesperado ao zerar orçamento.',
          variant: 'danger',
        })
      } finally {
        setIsProcessingBudget(false)
      }
    }
  }

  const isAccrual = budgetRegime === 'accrual'
  const isPastMonth = month < currentMonth()
  const isFuture = Boolean(summary?.isFutureMonth)
  const isProjectedView = isFuture
    ? futureViewMode === 'accumulated'
    : viewMode === 'projected'

  const cashHeroValue = isFuture
    ? futureViewMode === 'accumulated'
      ? (summary?.projectedToBeBudgeted ?? 0)
      : (summary?.isolatedToBeBudgeted ?? (summary?.plannedNetResult ?? 0))
    : isProjectedView
    ? (summary?.projectedToBeBudgeted ?? 0)
    : (summary?.toBeBudgeted ?? 0)

  // Valor principal exibido no card Hero:
  // - Competência mês futuro: Resultado Planejado (Receita Prevista − Despesa Orçada)
  // - Competência mês atual/passado: Resultado Realizado (Receitas Reais que entraram − Despesas Reais)
  // - Caixa mês futuro: Projetado com Saldos Anteriores ou Isolado no Mês
  // - Caixa mês atual/passado: A Orçar no Mês (Com Previsto) ou Disponível em Caixa (Em Caixa)
  const heroValue = !summary
    ? 0
    : isAccrual
    ? (isFuture ? (summary.plannedNetResult ?? 0) : (summary.actualNetResult ?? 0))
    : cashHeroValue

  const heroColor =
    heroValue > 0.005 ? 'text-emerald-400' :
    heroValue < -0.005 ? 'text-rose-400' : 'text-slate-400'

  const heroAccent =
    heroValue > 0.005 ? '#10b981' :
    heroValue < -0.005 ? '#f43f5e' : '#3f3f46'

  const heroBgBorder =
    heroValue > 0.005
      ? 'border-emerald-800/50 shadow-emerald-950/20'
      : heroValue < -0.005
      ? 'border-rose-800/50 shadow-rose-950/20'
      : 'border-slate-700/60'

  const heroTitleLabel = isFuture
    ? futureViewMode === 'accumulated'
      ? 'Projetado Acumulado'
      : 'A Orçar no Mês'
    : isProjectedView
    ? 'A Orçar no Mês'
    : 'Disponível em Caixa'

  const selectedInvoice = selectedInvoiceAccountId
    ? summary?.cardInvoices?.find(c => c.accountId === selectedInvoiceAccountId) ?? null
    : null

  return (
    <div className="flex flex-col h-full">

      {/* ── Header Principal ─────────────────────────────────── */}
      <div className="bg-slate-900 border-b border-slate-800/80 flex-shrink-0 relative z-20">
        {/* Linha de topo: navegador de mês à esquerda + ações à direita */}
        <div className={`flex items-stretch justify-between px-3 sm:px-6 pt-3 gap-2 sm:gap-3 ${isPastMonth ? 'pb-3' : 'pb-2'}`}>
          {/* Esquerda: navegador de mês */}
          <MonthNavigator
            month={month}
            onChangeMonth={handleMonthChange}
            maxMonth={shiftMonth(currentMonth(), 12)}
            nextDisabledTitle="Limite de 12 meses no futuro atingido"
            size="lg"
            showStatusBadge
          />

          {/* Direita: categorias + menu (mesma altura do seletor) */}
          <div className="flex items-stretch gap-1.5 sm:gap-2 flex-shrink-0">
            <Link
              to="/budget/categories"
              className="px-3 sm:px-3.5 rounded-xl transition-all duration-150 border bg-slate-800/60 hover:bg-slate-800 border-slate-700/60 text-slate-300 hover:text-slate-100 inline-flex items-center justify-center gap-1.5 text-xs font-medium"
              title="Gerenciar grupos e categorias"
              aria-label="Gerenciar categorias"
            >
              <Tags className="w-4 h-4 text-indigo-400 flex-shrink-0" />
              <span className="hidden sm:inline">Categorias</span>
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
                title="Funções extras do orçamento"
                aria-label="Opções do orçamento"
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
                          <span>Cobrir gastos do mês</span>
                        </button>
                        <button
                          onClick={handleCopy}
                          disabled={isProcessingBudget}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-slate-200 hover:bg-slate-800/80 rounded-lg transition-colors border-t border-slate-800/80 mt-1 pt-2 disabled:opacity-50"
                        >
                          <Copy className="w-4 h-4 text-indigo-400 flex-shrink-0" />
                          <span>Copiar mês anterior</span>
                        </button>
                        <button
                          onClick={handleClear}
                          disabled={isProcessingBudget}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-rose-400 hover:bg-rose-950/40 rounded-lg transition-colors border-t border-slate-800/80 mt-1 pt-2 disabled:opacity-50"
                        >
                          <Trash2 className="w-4 h-4 text-rose-400 flex-shrink-0" />
                          <span>Zerar orçamento</span>
                        </button>
                      </>
                    )}
                    <Link
                      to="/budget/categories"
                      onClick={() => setShowMenu(false)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-slate-200 hover:bg-slate-800/80 rounded-lg transition-colors ${
                        !isPastMonth ? 'border-t border-slate-800/80 mt-1 pt-2' : ''
                      }`}
                    >
                      <Tags className="w-4 h-4 text-indigo-400 flex-shrink-0" />
                      <span>Gerenciar categorias</span>
                    </Link>
                    <button
                      onClick={() => {
                        setShowMenu(false)
                        setShowHelpModal(true)
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-indigo-300 hover:bg-slate-800/80 rounded-lg transition-colors border-t border-slate-800/80 mt-1 pt-2"
                    >
                      <HelpCircle className="w-4 h-4 text-indigo-400 flex-shrink-0" />
                      <span>Como funciona o Orçamento</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Linha de resumo: hero card (oculto em meses finalizados) */}
        {!isPastMonth && isBudgetLoading && (
          <div className="px-3 sm:px-6 pb-3 flex items-center gap-2" aria-busy="true" aria-label="Carregando resumo do orçamento">
            <div className="flex-1 flex flex-col px-3.5 py-2.5 rounded-xl border bg-slate-800/40 border-slate-800/80 shadow-sm">
              {!isAccrual && (
                <div className="w-full h-7 rounded-lg bg-slate-800/70 border border-slate-800 animate-pulse mb-2.5" />
              )}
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

        {!isPastMonth && !isBudgetLoading && summary && (
          <div className="px-3 sm:px-6 pb-3 flex items-center gap-2">
            {/* Hero card — valor principal */}
            <div
              className={`flex-1 flex flex-col px-3.5 py-2.5 rounded-xl border shadow-sm transition-all duration-300 budget-hero-card ${heroBgBorder}`}
              style={{ '--hero-accent': heroAccent } as CSSProperties}
            >
              {/* Seletor de visualização full width */}
              {!isAccrual && (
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
                        title="Considera os saldos dos meses anteriores com receitas previstas somados a este mês"
                      >
                        Com Saldos Anteriores
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFutureViewModeChange('isolated')}
                        className={`w-full py-1 text-center text-[10px] sm:text-xs font-bold rounded-md transition-all whitespace-nowrap truncate px-1 ${
                          futureViewMode === 'isolated'
                            ? 'bg-indigo-600 text-white shadow-sm'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                        title="Considera apenas as receitas e despesas previstas deste mês isoladamente"
                      >
                        Isolado no Mês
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
                        title="Considera o saldo em conta somado às receitas previstas pendentes para o mês"
                      >
                        Com Previsto
                      </button>
                      <button
                        type="button"
                        onClick={() => handleViewModeChange('cash')}
                        className={`w-full py-1 text-center text-[10px] sm:text-xs font-bold rounded-md transition-all whitespace-nowrap truncate px-1 ${
                          !isProjectedView
                            ? 'bg-indigo-600 text-white shadow-sm'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                        title="Considera estritamente o dinheiro físico disponível no banco hoje"
                      >
                        Em Caixa
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Linha principal: valores à esquerda | métricas à direita */}
              <div className="flex items-center justify-between w-full">
                {isAccrual ? (
                  /* Regime de Competência */
                  <div className="flex flex-col min-w-0">
                    <span className={`text-[10px] uppercase font-bold tracking-wider ${heroValue < -0.005 ? 'text-rose-400' : 'text-slate-400'} mb-0.5`}>
                      {isFuture ? 'Resultado Planejado' : 'Resultado Real'}
                    </span>
                    <span className={`text-xl sm:text-2xl font-extrabold tabular-nums tracking-tight leading-none ${heroColor}`}>
                      {heroValue > 0.005 ? `+${formatCurrency(heroValue)}` : formatCurrency(heroValue)}
                    </span>
                  </div>
                ) : (
                  /* Regime de Caixa */
                  <div className="flex flex-col min-w-0 flex-1">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 flex items-center gap-1 mb-0.5">
                      {heroTitleLabel}
                      <button
                        type="button"
                        onClick={() => setShowHelpModal(true)}
                        className="text-slate-500 hover:text-indigo-400 transition-colors cursor-pointer"
                        title="Como funciona o Orçamento?"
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
                          ? 'Toque para ocultar a composição do cálculo'
                          : 'Toque para ver como chegamos neste valor'
                      }
                    >
                      <span className={`text-xl sm:text-2xl font-extrabold tabular-nums tracking-tight leading-none ${heroColor}`}>
                        {formatCurrency(heroValue)}
                      </span>
                      <span className="mt-1 inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-medium text-slate-400 group-hover/hero:text-indigo-300 transition-colors">
                        <span>{showHeroBreakdown ? 'Ocultar cálculo' : 'Ver composição do cálculo'}</span>
                        {showHeroBreakdown ? (
                          <ChevronUp className="w-3 h-3 text-indigo-400 flex-shrink-0" />
                        ) : (
                          <ChevronDown className="w-3 h-3 text-indigo-400 flex-shrink-0" />
                        )}
                      </span>
                    </button>
                  </div>
                )}

                {/* Métricas secundárias — lado direito */}
                <div className="flex flex-col items-end gap-1 ml-3 flex-shrink-0">
                  {isAccrual ? (
                    <>
                      <div className="flex items-center gap-1 text-[10px] tabular-nums">
                        <span className="text-slate-500">Rec</span>
                        <span className="font-semibold text-emerald-400">
                          {formatCurrency(isFuture ? (summary.totalExpectedIncome ?? 0) : summary.totalIncome)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-[10px] tabular-nums">
                        <span className="text-slate-500">Desp</span>
                        <span className="font-semibold text-rose-400">
                          {formatCurrency(isFuture ? summary.totalBudgeted : (summary.totalSpent ?? 0))}
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
                      {isFuture && futureViewMode === 'accumulated' && (summary.rolloverFromPreviousMonth ?? 0) !== 0 && (
                        <span
                          className="text-[9px] font-semibold px-1.5 py-0.5 rounded-md bg-slate-700/80 text-slate-300 border border-slate-600/60 whitespace-nowrap"
                          title={`Saldo acumulado dos meses anteriores com previsto: ${formatCurrency(summary.rolloverFromPreviousMonth ?? 0)}`}
                        >
                          Saldo Anterior: {formatCurrency(summary.rolloverFromPreviousMonth ?? 0)}
                        </span>
                      )}
                      {isFuture || isProjectedView ? (
                        <>
                          <div className="flex items-center gap-1 text-[10px] tabular-nums" title="Receita total prevista para o mês">
                            <span className="text-slate-500">Prev</span>
                            <span className="font-semibold text-emerald-400">
                              {formatCurrency(summary.totalExpectedIncome ?? 0)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 text-[10px] tabular-nums" title="Despesas totais orçadas nos envelopes">
                            <span className="text-slate-500">Orçado</span>
                            <span className="font-semibold text-rose-400">
                              {formatCurrency(summary.totalBudgeted)}
                            </span>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="flex items-center gap-1 text-[10px] tabular-nums" title="Receita efetivamente recebida no mês">
                            <span className="text-slate-500">Rec</span>
                            <span className="font-semibold text-emerald-400">
                              {formatCurrency(summary.totalIncome)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 text-[10px] tabular-nums" title="Total gasto no mês">
                            <span className="text-slate-500">Gasto</span>
                            <span className="font-semibold text-rose-400">
                              {formatCurrency(summary.totalSpent ?? 0)}
                            </span>
                          </div>
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Demonstrativo expansível ("Raio-X" do valor A Orçar) */}
              {!isAccrual && showHeroBreakdown && (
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
        {!isPastMonth && !isBudgetLoading && <PendingIssuesCard month={month} regime={budgetRegime} />}

        {isBudgetLoading ? (
          <div className="flex flex-col" aria-busy="true" aria-label="Carregando orçamento">
            <div className="flex items-center justify-center gap-2 py-3 text-slate-400 text-xs font-medium border-b border-slate-800/60 bg-slate-950">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
              <span>{isMonthChanging ? `Carregando ${formatMonthLabel(month)}…` : 'Carregando orçamento…'}</span>
            </div>
            <div className="divide-y divide-slate-800/40 animate-pulse">
              {[0, 1].map(groupIdx => (
                <div key={groupIdx}>
                  <div className="flex items-center justify-between px-3 sm:px-6 py-3 bg-indigo-950/30 border-t border-indigo-900/40">
                    <div className="h-3.5 w-32 rounded bg-slate-800" />
                    <div className="flex items-center gap-6">
                      <div className="h-3.5 w-16 rounded bg-slate-800" />
                      {!isPastMonth && <div className="h-3.5 w-16 rounded bg-slate-800" />}
                    </div>
                  </div>
                  {[0, 1, 2].map(rowIdx => (
                    <div key={rowIdx} className="flex items-center justify-between px-3 sm:px-6 py-3 border-b border-slate-800/40">
                      <div className="h-3.5 w-36 sm:w-44 rounded bg-slate-800/70" />
                      <div className="flex items-center gap-4 sm:gap-6">
                        <div className="h-3.5 w-16 rounded bg-slate-800/70" />
                        {!isPastMonth && <div className="h-7 w-20 rounded-lg bg-slate-800/80 border border-slate-800" />}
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
              <h3 className="text-base font-bold text-slate-100">Nenhuma categoria cadastrada</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                O Fin funciona com <strong>Envelopes Virtuais</strong>. Crie seus grupos e categorias para começar a distribuir e acompanhar seu orçamento.
              </p>
            </div>

            <div className="flex justify-center pt-2">
              <Link
                to="/budget/categories"
                className="btn-primary py-2.5 px-5 text-xs font-semibold flex items-center justify-center"
              >
                Gerenciar Categorias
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
                    <BudgetTableColGroup isPastMonth={isPastMonth} />
                    <thead>
                      <tr className="text-[10px] sm:text-xs font-bold text-slate-300 uppercase tracking-wider">
                        <th className="py-2.5 sm:py-3 pl-3 sm:pl-4 pr-2 text-left" title="Envelopes de despesas organizados por grupos">
                          <div className="flex items-center gap-1.5 sm:gap-2">
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 font-bold text-[10px] sm:text-xs tracking-wider uppercase shadow-sm">
                              <Layers className="w-3.5 h-3.5 text-indigo-400 flex-shrink-0" />
                              Despesas
                            </span>
                          </div>
                        </th>
                        <th
                          className={`py-2.5 sm:py-3 text-right text-slate-300 font-bold ${isPastMonth ? 'pl-2 pr-3 sm:pr-4' : 'px-2'}`}
                          title="Total já gasto no mês nesta categoria"
                        >
                          Gasto
                        </th>
                        {!isPastMonth && (
                          <th className="py-2.5 sm:py-3 pl-2 pr-3 sm:pr-4 text-right text-slate-300 font-bold" title="Saldo restante no envelope (verde = sobrou, vermelho = estourou o teto)">
                            Disponível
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
                      budgetRegime={budgetRegime}
                      isPastMonth={isPastMonth}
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
                    <BudgetTableColGroup isPastMonth={isPastMonth} />
                    <thead>
                      <tr className="text-[10px] sm:text-xs font-bold text-emerald-300 uppercase tracking-wider">
                        <th className="py-2.5 sm:py-3 pl-3 sm:pl-4 pr-2 text-left" title="Entradas e receitas previstas e realizadas">
                          <div className="flex items-center gap-1.5 sm:gap-2">
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold text-[10px] sm:text-xs tracking-wider uppercase shadow-sm">
                              <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                              Receitas
                            </span>
                          </div>
                        </th>
                        <th
                          className={`py-2.5 sm:py-3 text-right text-emerald-300 font-bold ${isPastMonth ? 'pl-2 pr-3 sm:pr-4' : 'px-2'}`}
                          title="Total já recebido no mês nesta categoria"
                        >
                          Recebido
                        </th>
                        {!isPastMonth && (
                          <th className="py-2.5 sm:py-3 pl-2 pr-3 sm:pr-4 text-right text-emerald-300 font-bold" title="Valor previsto que ainda será recebido no mês">
                            A Receber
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
                      budgetRegime={budgetRegime}
                      isPastMonth={isPastMonth}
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
          regime={budgetRegime}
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
      {adjustEnvelopeData && (
        <AdjustEnvelopeModal
          isOpen={Boolean(adjustEnvelopeData)}
          onClose={() => setAdjustEnvelopeData(null)}
          category={adjustEnvelopeData.category}
          month={month}
          currentBudgeted={adjustEnvelopeData.budgeted}
          currentActivity={adjustEnvelopeData.activity}
          currentAvailable={adjustEnvelopeData.available}
          availableToBudget={
            summary
              ? isAccrual
                ? summary.plannedNetResult
                : cashHeroValue
              : undefined
          }
          budgetRegime={budgetRegime}
          isIncome={adjustEnvelopeData.isIncome}
          onSave={async (newBudgeted) => {
            const catId = adjustEnvelopeData.category.id
            if (!catId) return
            try {
              setSavingCategoryId(catId)
              await setBudget(month, catId, newBudgeted, true, budgetRegime)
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
              <span className="text-slate-100 font-semibold text-base">Entenda o Orçamento</span>
            </div>
          }
          footer={
            <button
              type="button"
              onClick={() => setShowHelpModal(false)}
              className="btn-primary w-full py-2.5 text-xs font-semibold"
            >
              Entendido, fechar
            </button>
          }
        >
          <div className="p-5 space-y-4 text-xs leading-relaxed text-slate-300">
            <div className="p-3.5 bg-[#101322] border border-indigo-500/30 rounded-2xl space-y-2">
              <h4 className="font-bold text-slate-100 flex items-center gap-1.5 text-sm">
                💡 Como funciona o saldo no topo?
              </h4>
              <p className="text-slate-300 text-[11px] leading-relaxed">
                Indica quanto vai <strong>sobrar na conta corrente no fim do mês</strong>, considerando apenas compromissos daquele mês. Toque no valor ou em <strong>Ver composição do cálculo</strong> para abrir a conta linha por linha.
              </p>
              <div className="space-y-1.5 pt-1 text-[11px]">
                <div className="flex items-start gap-1.5">
                  <span className="text-indigo-400 font-bold whitespace-nowrap">• Com Previsto:</span>
                  <span className="text-slate-300">
                    Exibe <strong>A Orçar no Mês</strong> — soma o saldo das contas correntes com as receitas ainda <strong>A Receber</strong> e desconta o <strong>Disponível</strong> positivo dos envelopes e as faturas que vencem no mês.
                  </span>
                </div>
                <div className="flex items-start gap-1.5">
                  <span className="text-indigo-400 font-bold whitespace-nowrap">• Em Caixa:</span>
                  <span className="text-slate-300">
                    Exibe <strong>Disponível em Caixa</strong> — considera apenas o saldo já disponível hoje nas contas correntes, descontando os envelopes positivos e as faturas que vencem no mês (sem contar receitas futuras).
                  </span>
                </div>
                <div className="flex items-start gap-1.5 pt-1.5 border-t border-indigo-900/40">
                  <span className="text-indigo-400 font-bold whitespace-nowrap">• Meses Futuros:</span>
                  <span className="text-slate-300">
                    Alterne entre <strong>Com Saldos Anteriores</strong> (<strong>Projetado Acumulado</strong>, carregando sobras ou déficits projetados dos meses anteriores) e <strong>Isolado no Mês</strong> (<strong>A Orçar no Mês</strong> considerando apenas receitas previstas, envelopes, faturas previstas e despesas agendadas daquele mês).
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="font-bold text-slate-200 text-xs uppercase tracking-wider">
                Como ler e editar os Envelopes:
              </h4>

              <div className="space-y-2.5 bg-slate-950 p-3.5 rounded-2xl border border-slate-800">
                <div>
                  <span className="font-bold text-indigo-300">Despesas — Gasto e Disponível:</span>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    <strong>Gasto</strong> soma as despesas do mês (no cartão de crédito, conforme o mês de vencimento da fatura — toque na categoria ou no valor para ver os lançamentos). <strong>Disponível</strong> é o saldo restante no envelope: verde indica saldo livre e vermelho indica estouro. Toque em <strong>Disponível</strong> para ajustar pelo <strong>Saldo Disponível</strong> ou pelo <strong>Teto Orçado</strong>.
                  </p>
                </div>
                <div className="border-t border-slate-800 pt-2.5">
                  <span className="font-bold text-amber-300">Faturas de Cartão e Composição do Cálculo:</span>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Compras no cartão entram em <strong>Gasto</strong> nas categorias pelo mês de vencimento da fatura (compras após o dia de fechamento vão para a fatura do mês seguinte). Como o dinheiro permanece na conta corrente até o pagamento, esse valor fica reservado automaticamente. Toque no valor do topo (<strong>Ver composição do cálculo</strong>) para ver o total retido por cartão, abrir os lançamentos da fatura ou registrar o pagamento.
                  </p>
                </div>
                <div className="border-t border-slate-800 pt-2.5">
                  <span className="font-bold text-emerald-300">Receitas — Recebido e A Receber:</span>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    <strong>Recebido</strong> mostra o que já entrou no mês (toque para ver os lançamentos). <strong>A Receber</strong> é o previsto restante que alimenta o modo <strong>Com Previsto</strong>. Toque em <strong>A Receber</strong> para ajustar pelo valor <strong>A Receber</strong> ou pela <strong>Meta Prevista</strong>.
                  </p>
                </div>
                <div className="border-t border-slate-800 pt-2.5">
                  <span className="font-bold text-slate-200">Meses Finalizados:</span>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Meses anteriores ao atual exibem apenas os valores realizados (<strong>Gasto</strong> e <strong>Recebido</strong>), ocultando o resumo do topo e as colunas de planejamento.
                  </p>
                </div>
              </div>
            </div>

            <div className="p-3 bg-[#091a14] border border-emerald-800/40 rounded-xl text-[11px] text-emerald-300">
              🎯 <strong>A Regra de Ouro do Orçamento Base Zero:</strong> Distribua seus envelopes até <strong>A Orçar no Mês</strong> ficar em <strong>R$ 0,00</strong> — assim cada real da sua receita tem uma destinação definida.
            </div>
          </div>
        </Modal>
      )}

    </div>
  )
}
