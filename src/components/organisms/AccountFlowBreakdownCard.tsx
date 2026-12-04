// src/components/organisms/AccountFlowBreakdownCard.tsx — Fluxo Detalhado por Conta (No Orçamento, Fora do Orçamento e Cobranças)
import { useState, useMemo } from 'react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { ArrowLeftRight, ChevronRight, Layers } from 'lucide-react'
import { parseISO, startOfMonth, endOfMonth } from 'date-fns'
import type { Account, DebtAccount, DebtItem, InstallmentGroup, Transaction } from '@/types'
import { formatCurrency, formatMonthLabel } from '@/utils/format'
import { useAccountingStartDate } from '@/utils/accountingPeriod'
import {
  buildInstallmentStartMap,
  getDebtItemSignedBalanceAtDate,
  getEffectiveTransactionDate,
} from '@/hooks/useNetWorthHistory'
import MonthNavigator from '@/components/atoms/MonthNavigator'

type ScopeFilter = 'all' | 'on_budget' | 'off_budget'

export interface AccountFlowRow {
  id: string
  name: string
  color: string
  kind: 'account' | 'debt'
  accountType: Account['type'] | 'debt'
  account?: Account
  debtAccount?: DebtAccount
  incomes: number
  expenses: number
  transfersIn: number
  transfersOut: number
  totalIn: number
  totalOut: number
  netChange: number
  transactions: Transaction[]
}

interface AccountFlowBreakdownCardProps {
  month: string // 'YYYY-MM'
  onChangeMonth?: (month: string) => void
  minMonth?: string | null
  maxMonth?: string | null
  accounts: Account[]
  transactions: Transaction[]
  installmentGroups?: InstallmentGroup[]
  debtAccounts?: DebtAccount[]
  debtItems?: DebtItem[]
  onSelectAccount?: (row: AccountFlowRow, periodLabel: string) => void
  onSelectDebtAccount?: (debtAccount: DebtAccount) => void
}

function round2(v: number): number {
  const r = Math.round(v * 100) / 100
  return Math.abs(r) < 0.005 ? 0 : r
}

function getAccountTypeBadge(
  type: Account['type'] | 'debt',
  t: TFunction
): { label: string; className: string } {
  if (type === 'debt') {
    return {
      label: t('reports.accountFlow.badgeDebt'),
      className: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    }
  }
  if (type === 'off_budget') {
    return {
      label: t('reports.accountFlow.badgeOffBudget'),
      className: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    }
  }
  if (type === 'credit_card') {
    return {
      label: t('reports.accountFlow.badgeCard'),
      className: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    }
  }
  return {
    label: t('reports.accountFlow.badgeChecking'),
    className: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  }
}

export default function AccountFlowBreakdownCard({
  month,
  onChangeMonth,
  minMonth,
  maxMonth,
  accounts,
  transactions,
  installmentGroups = [],
  debtAccounts = [],
  debtItems = [],
  onSelectAccount,
  onSelectDebtAccount,
}: AccountFlowBreakdownCardProps) {
  const { t, i18n } = useTranslation()
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('all')
  const accountingStartStr = useAccountingStartDate()

  const { periodStart, periodEnd, periodLabel } = useMemo(() => {
    const refDate = parseISO(`${month}-01`)
    const end = endOfMonth(refDate)
    let start = startOfMonth(refDate)

    if (accountingStartStr) {
      const [y, m, d] = accountingStartStr.split('-').map(Number)
      const accStart = new Date(y, m - 1, d)
      if (accStart > start) {
        start = accStart
      }
    }
    start.setHours(0, 0, 0, 0)
    end.setHours(23, 59, 59, 999)

    return {
      periodStart: start,
      periodEnd: end,
      periodLabel: formatMonthLabel(month),
    }
  }, [month, accountingStartStr, i18n.language])

  const { rows, summary, maxAbsNet } = useMemo(() => {
    const activeAccounts = accounts.filter(a => a.isActive !== false && a.id)
    const activeDebtAccounts = debtAccounts.filter(d => d.isActive !== false && d.id)

    const rowMap = new Map<string, AccountFlowRow>()
    for (const acc of activeAccounts) {
      rowMap.set(acc.id!, {
        id: acc.id!,
        name: acc.name,
        color: acc.color || '#6366f1',
        kind: 'account',
        accountType: acc.type,
        account: acc,
        incomes: 0,
        expenses: 0,
        transfersIn: 0,
        transfersOut: 0,
        totalIn: 0,
        totalOut: 0,
        netChange: 0,
        transactions: [],
      })
    }

    const debtRowMap = new Map<string, AccountFlowRow>()
    for (const dAcc of activeDebtAccounts) {
      debtRowMap.set(dAcc.id!, {
        id: `debt_${dAcc.id!}`,
        name: dAcc.name,
        color: dAcc.color || '#f59e0b',
        kind: 'debt',
        accountType: 'debt',
        debtAccount: dAcc,
        incomes: 0,
        expenses: 0,
        transfersIn: 0,
        transfersOut: 0,
        totalIn: 0,
        totalOut: 0,
        netChange: 0,
        transactions: [],
      })
    }

    const matchesScope = (row: Pick<AccountFlowRow, 'kind' | 'accountType'>): boolean => {
      if (scopeFilter === 'on_budget') {
        return row.kind === 'account' && (row.accountType === 'checking' || row.accountType === 'credit_card')
      }
      if (scopeFilter === 'off_budget') {
        return row.accountType === 'off_budget' || row.kind === 'debt'
      }
      return true
    }

    const installmentStartMap = buildInstallmentStartMap(transactions, installmentGroups)

    let scopeInflow = 0
    let scopeOutflow = 0

    // 1. Transações bancárias e cartões (cartões parcelados alocados na data da compra)
    for (const tx of transactions) {
      const amount = Number(tx.amount || 0)
      if (amount <= 0) continue

      const srcRow = rowMap.get(tx.accountId)
      const dstRow = tx.transferAccountId ? rowMap.get(tx.transferAccountId) : undefined

      const srcDate = getEffectiveTransactionDate(tx, srcRow?.account?.type, installmentStartMap)
      const srcInPeriod = srcDate >= periodStart && srcDate <= periodEnd

      if (tx.type === 'income' && srcRow && srcInPeriod) {
        srcRow.incomes += amount
        srcRow.totalIn += amount
        srcRow.netChange += amount
        srcRow.transactions.push(tx)
        if (matchesScope(srcRow)) scopeInflow += amount
      } else if (tx.type === 'expense' && srcRow && srcInPeriod) {
        srcRow.expenses += amount
        srcRow.totalOut += amount
        srcRow.netChange -= amount
        srcRow.transactions.push(tx)
        if (matchesScope(srcRow)) scopeOutflow += amount
      } else if (tx.type === 'transfer') {
        const dstDate = new Date(tx.date)
        const dstInPeriod = dstDate >= periodStart && dstDate <= periodEnd

        if (srcRow && srcInPeriod) {
          srcRow.transfersOut += amount
          srcRow.totalOut += amount
          srcRow.netChange -= amount
          srcRow.transactions.push(tx)
        }
        if (dstRow && dstInPeriod) {
          dstRow.transfersIn += amount
          dstRow.totalIn += amount
          dstRow.netChange += amount
          dstRow.transactions.push(tx)
        }

        const srcCounts = Boolean(srcRow && srcInPeriod && matchesScope(srcRow))
        const dstCounts = Boolean(dstRow && dstInPeriod && matchesScope(dstRow))
        if (srcCounts && !dstCounts) scopeOutflow += amount
        else if (!srcCounts && dstCounts) scopeInflow += amount
      }
    }

    // 2. Contas de cobrança e dívidas (debtAccounts / debtItems)
    const prevPeriodEnd = new Date(periodStart.getTime() - 1)
    for (const item of debtItems) {
      const dRow = debtRowMap.get(item.debtAccountId)
      if (!dRow) continue

      const balBefore = getDebtItemSignedBalanceAtDate(item, prevPeriodEnd)
      const balAfter = getDebtItemSignedBalanceAtDate(item, periodEnd)
      const delta = round2(balAfter - balBefore)

      if (delta > 0) {
        dRow.incomes += delta
        dRow.totalIn += delta
        dRow.netChange += delta
        if (matchesScope(dRow)) scopeInflow += delta
      } else if (delta < 0) {
        const absDelta = Math.abs(delta)
        dRow.expenses += absDelta
        dRow.totalOut += absDelta
        dRow.netChange -= absDelta
        if (matchesScope(dRow)) scopeOutflow += absDelta
      }
    }

    const allRows = [...rowMap.values(), ...debtRowMap.values()].map(r => ({
      ...r,
      incomes: round2(r.incomes),
      expenses: round2(r.expenses),
      transfersIn: round2(r.transfersIn),
      transfersOut: round2(r.transfersOut),
      totalIn: round2(r.totalIn),
      totalOut: round2(r.totalOut),
      netChange: round2(r.netChange),
    }))

    const filteredRows = allRows
      .filter(r => matchesScope(r) && (r.totalIn > 0 || r.totalOut > 0))
      .sort((a, b) => Math.abs(b.netChange) - Math.abs(a.netChange) || (b.totalIn + b.totalOut) - (a.totalIn + a.totalOut))

    const totalNet = round2(filteredRows.reduce((s, r) => s + r.netChange, 0))
    const maxAbs = filteredRows.reduce((m, r) => Math.max(m, Math.abs(r.netChange)), 0)

    return {
      rows: filteredRows,
      summary: {
        inflow: round2(scopeInflow),
        outflow: round2(scopeOutflow),
        net: totalNet,
      },
      maxAbsNet: maxAbs,
    }
  }, [accounts, transactions, installmentGroups, debtAccounts, debtItems, periodStart, periodEnd, scopeFilter])

  return (
    <div className="card report-card !p-3 sm:!p-6 border border-slate-800 space-y-3">
      {/* ── Cabeçalho do Card ────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className="p-2 rounded-xl border flex-shrink-0 bg-cyan-500/10 text-cyan-400 border-cyan-500/20">
            <ArrowLeftRight className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-100 leading-tight">{t('reports.accountFlow.title')}</h3>
            {periodLabel && !onChangeMonth && <p className="text-[11px] text-slate-500 truncate">{periodLabel}</p>}
          </div>
        </div>

        {onChangeMonth && (
          <MonthNavigator
            month={month}
            onChangeMonth={onChangeMonth}
            minMonth={minMonth}
            maxMonth={maxMonth}
            nextDisabledTitle={t('reports.page.futureDisabledTitle')}
          />
        )}
      </div>

      {/* ── Controles de Escopo e Resumo de Entradas, Saídas e Variação Líquida ─ */}
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-3 gap-1 w-full bg-slate-950 p-1 rounded-xl border border-slate-800">
          {([
            { id: 'all', label: t('reports.accountFlow.scopeAll') },
            { id: 'on_budget', label: t('reports.accountFlow.scopeOnBudget') },
            { id: 'off_budget', label: t('reports.accountFlow.scopeOffBudget') },
          ] as const).map(opt => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setScopeFilter(opt.id)}
              className={`w-full px-1.5 sm:px-2.5 py-2 rounded-lg text-[11px] sm:text-xs font-semibold text-center transition-all whitespace-nowrap truncate ${
                scopeFilter === opt.id
                  ? opt.id === 'off_budget'
                    ? 'bg-cyan-600 text-white shadow-sm'
                    : 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2 bg-slate-950 p-2.5 rounded-xl border border-slate-800">
          <div className="px-1">
            <p className="text-[10px] uppercase font-semibold text-slate-500">{t('reports.accountFlow.inflowLabel')}</p>
            <p className="text-xs sm:text-sm font-bold text-emerald-400 tabular-nums truncate">
              +{formatCurrency(summary.inflow)}
            </p>
          </div>
          <div className="px-1">
            <p className="text-[10px] uppercase font-semibold text-slate-500">{t('reports.accountFlow.outflowLabel')}</p>
            <p className="text-xs sm:text-sm font-bold text-rose-400 tabular-nums truncate">
              -{formatCurrency(summary.outflow)}
            </p>
          </div>
          <div className="px-1">
            <p className="text-[10px] uppercase font-semibold text-slate-500">{t('reports.accountFlow.netChangeLabel')}</p>
            <p
              className={`text-xs sm:text-sm font-extrabold tabular-nums truncate ${
                summary.net >= 0 ? 'text-emerald-300' : 'text-rose-300'
              }`}
            >
              {summary.net >= 0 ? '+' : ''}
              {formatCurrency(summary.net)}
            </p>
          </div>
        </div>
      </div>

      {/* ── Gráfico de Barras Divergentes por Conta ───────────────────────────── */}
      {rows.length === 0 ? (
        <div className="py-12 flex flex-col items-center justify-center text-slate-500 text-xs">
          <Layers className="w-8 h-8 text-slate-700 mb-2" />
          <p>{t('reports.accountFlow.emptyPeriod', { period: periodLabel })}</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {/* Legenda da barra divergente */}
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500 px-1">
            <span>{t('reports.accountFlow.decreaseLegend')}</span>
            <span>{t('reports.accountFlow.increaseLegend')}</span>
          </div>

          {rows.map(row => {
            const badge = getAccountTypeBadge(row.accountType, t)
            const barPct = maxAbsNet > 0 ? Math.min(100, (Math.abs(row.netChange) / maxAbsNet) * 100) : 0
            const isPositive = row.netChange >= 0
            const handleRowClick = () => {
              if (row.kind === 'account') onSelectAccount?.(row, periodLabel)
              else if (row.kind === 'debt' && row.debtAccount) onSelectDebtAccount?.(row.debtAccount)
            }
            const isClickable =
              (row.kind === 'account' && Boolean(onSelectAccount)) ||
              (row.kind === 'debt' && Boolean(onSelectDebtAccount && row.debtAccount))

            return (
              <div
                key={row.id}
                role={isClickable ? 'button' : undefined}
                tabIndex={isClickable ? 0 : undefined}
                onClick={isClickable ? handleRowClick : undefined}
                onKeyDown={e => {
                  if (isClickable && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault()
                    handleRowClick()
                  }
                }}
                className={`p-2.5 sm:p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2 transition-colors ${
                  isClickable ? 'cursor-pointer hover:border-slate-700 hover:bg-slate-900' : ''
                }`}
              >
                {/* Linha superior: Nome + Badge + Variação Líquida */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                      style={{ backgroundColor: row.color }}
                    />
                    <span className="text-xs sm:text-sm font-bold text-slate-100 truncate">
                      {row.name}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 text-[9px] sm:text-[10px] font-bold rounded-md border whitespace-nowrap flex-shrink-0 ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 flex-shrink-0">
                    <span
                      className={`text-xs sm:text-sm font-extrabold tabular-nums ${
                        row.netChange > 0
                          ? 'text-emerald-400'
                          : row.netChange < 0
                          ? 'text-rose-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {row.netChange > 0 ? '+' : ''}
                      {formatCurrency(row.netChange)}
                    </span>
                    {isClickable && <ChevronRight className="w-3.5 h-3.5 text-slate-600" />}
                  </div>
                </div>

                {/* Barra Divergente Centralizada em Zero */}
                <div className="grid grid-cols-2 items-center gap-0 relative">
                  {/* Metade Esquerda (Redução / Negativo) */}
                  <div className="w-full bg-slate-800/40 rounded-l-full h-2 overflow-hidden flex justify-end border-r border-slate-600/80">
                    {!isPositive && (
                      <div
                        className="bg-rose-500 h-full rounded-l-full transition-all duration-500"
                        style={{ width: `${barPct}%` }}
                      />
                    )}
                  </div>

                  {/* Metade Direita (Aumento / Positivo) */}
                  <div className="w-full bg-slate-800/40 rounded-r-full h-2 overflow-hidden flex justify-start">
                    {isPositive && row.netChange > 0 && (
                      <div
                        className={`h-full rounded-r-full transition-all duration-500 ${
                          row.accountType === 'off_budget' || row.accountType === 'debt' ? 'bg-cyan-400' : 'bg-emerald-500'
                        }`}
                        style={{ width: `${barPct}%` }}
                      />
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
