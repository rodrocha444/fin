// src/components/organisms/AccountFlowBreakdownCard.tsx — Fluxo Detalhado por Conta (No Orçamento e Fora do Orçamento)
import { useState, useMemo } from 'react'
import { ChevronRight, Layers } from 'lucide-react'
import { parseISO, startOfMonth, endOfMonth, subMonths } from 'date-fns'
import type { Account, Transaction } from '@/types'
import { formatCurrency, formatMonthLabel } from '@/utils/format'
import { getAccountingStartDate } from '@/utils/accountingPeriod'

type PeriodMode = 'month' | '3m' | '6m' | '1y'
type ScopeFilter = 'all' | 'on_budget' | 'off_budget'

export interface AccountFlowRow {
  account: Account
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
  accounts: Account[]
  transactions: Transaction[]
  onSelectAccount?: (row: AccountFlowRow, periodLabel: string) => void
}

function getAccountTypeBadge(type: Account['type']): { label: string; className: string } {
  if (type === 'off_budget') {
    return {
      label: 'Fora Orçamento',
      className: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    }
  }
  if (type === 'credit_card') {
    return {
      label: 'Cartão',
      className: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    }
  }
  return {
    label: 'Corrente',
    className: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  }
}

export default function AccountFlowBreakdownCard({
  month,
  accounts,
  transactions,
  onSelectAccount,
}: AccountFlowBreakdownCardProps) {
  const [periodMode, setPeriodMode] = useState<PeriodMode>('month')
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('all')

  const { periodStart, periodEnd, periodLabel } = useMemo(() => {
    const refDate = parseISO(`${month}-01`)
    const end = endOfMonth(refDate)
    let start: Date
    let label: string

    if (periodMode === 'month') {
      start = startOfMonth(refDate)
      label = formatMonthLabel(month)
    } else if (periodMode === '3m') {
      start = startOfMonth(subMonths(refDate, 2))
      label = `Últimos 3 meses até ${formatMonthLabel(month)}`
    } else if (periodMode === '6m') {
      start = startOfMonth(subMonths(refDate, 5))
      label = `Últimos 6 meses até ${formatMonthLabel(month)}`
    } else {
      start = startOfMonth(subMonths(refDate, 11))
      label = `Últimos 12 meses até ${formatMonthLabel(month)}`
    }

    const accountingStartStr = getAccountingStartDate()
    if (accountingStartStr) {
      const [y, m, d] = accountingStartStr.split('-').map(Number)
      const accStart = new Date(y, m - 1, d)
      if (accStart > start) {
        start = accStart
      }
    }
    start.setHours(0, 0, 0, 0)
    end.setHours(23, 59, 59, 999)

    return { periodStart: start, periodEnd: end, periodLabel: label }
  }, [month, periodMode])

  const { rows, summary, maxAbsNet } = useMemo(() => {
    const activeAccounts = accounts.filter(a => a.isActive !== false && a.id)
    const rowMap = new Map<string, AccountFlowRow>()

    for (const acc of activeAccounts) {
      rowMap.set(acc.id!, {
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

    const matchesScope = (acc: Account): boolean => {
      if (scopeFilter === 'on_budget') return acc.type === 'checking' || acc.type === 'credit_card'
      if (scopeFilter === 'off_budget') return acc.type === 'off_budget'
      return true
    }

    let scopeInflow = 0
    let scopeOutflow = 0

    for (const tx of transactions) {
      const txDate = new Date(tx.date)
      if (txDate < periodStart || txDate > periodEnd) continue

      const amount = Number(tx.amount || 0)
      if (amount <= 0) continue

      const srcRow = rowMap.get(tx.accountId)
      const dstRow = tx.transferAccountId ? rowMap.get(tx.transferAccountId) : undefined

      if (tx.type === 'income' && srcRow) {
        srcRow.incomes += amount
        srcRow.totalIn += amount
        srcRow.netChange += amount
        srcRow.transactions.push(tx)
        if (matchesScope(srcRow.account)) scopeInflow += amount
      } else if (tx.type === 'expense' && srcRow) {
        srcRow.expenses += amount
        srcRow.totalOut += amount
        srcRow.netChange -= amount
        srcRow.transactions.push(tx)
        if (matchesScope(srcRow.account)) scopeOutflow += amount
      } else if (tx.type === 'transfer') {
        if (srcRow) {
          srcRow.transfersOut += amount
          srcRow.totalOut += amount
          srcRow.netChange -= amount
          srcRow.transactions.push(tx)
        }
        if (dstRow) {
          dstRow.transfersIn += amount
          dstRow.totalIn += amount
          dstRow.netChange += amount
          dstRow.transactions.push(tx)
        }

        const srcInScope = srcRow ? matchesScope(srcRow.account) : false
        const dstInScope = dstRow ? matchesScope(dstRow.account) : false
        if (srcInScope && !dstInScope) scopeOutflow += amount
        else if (!srcInScope && dstInScope) scopeInflow += amount
      }
    }

    const filteredRows = Array.from(rowMap.values())
      .filter(r => matchesScope(r.account) && (r.totalIn > 0 || r.totalOut > 0))
      .sort((a, b) => Math.abs(b.netChange) - Math.abs(a.netChange) || (b.totalIn + b.totalOut) - (a.totalIn + a.totalOut))

    const totalNet = filteredRows.reduce((s, r) => s + r.netChange, 0)
    const maxAbs = filteredRows.reduce((m, r) => Math.max(m, Math.abs(r.netChange)), 0)

    return {
      rows: filteredRows,
      summary: {
        inflow: scopeInflow,
        outflow: scopeOutflow,
        net: totalNet,
      },
      maxAbsNet: maxAbs,
    }
  }, [accounts, transactions, periodStart, periodEnd, scopeFilter])

  return (
    <div className="card !p-3 sm:!p-6 bg-slate-900 border border-slate-800 space-y-4">
      {/* ── Controles: Escopo (Todas / No Orçamento / Fora Orçamento) + Período ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
        <div className="flex items-center gap-1 bg-slate-950/70 p-0.5 rounded-xl border border-slate-800 self-start">
          {([
            { id: 'all', label: 'Todas as Contas' },
            { id: 'on_budget', label: 'No Orçamento' },
            { id: 'off_budget', label: 'Fora Orçamento' },
          ] as const).map(opt => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setScopeFilter(opt.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold transition-all whitespace-nowrap ${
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

        <div className="flex items-center gap-0.5 bg-slate-950/80 p-0.5 rounded-xl border border-slate-800 self-start sm:self-auto">
          {([
            { id: 'month', label: 'Mês' },
            { id: '3m', label: '3M' },
            { id: '6m', label: '6M' },
            { id: '1y', label: '1A' },
          ] as const).map(p => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriodMode(p.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase transition-all ${
                periodMode === p.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Resumo de Entradas, Saídas e Variação Líquida ─────────────────────── */}
      <div className="grid grid-cols-3 gap-2 bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/80">
        <div className="px-1">
          <p className="text-[10px] uppercase font-semibold text-slate-500">Entradas</p>
          <p className="text-xs sm:text-sm font-bold text-emerald-400 tabular-nums truncate">
            +{formatCurrency(summary.inflow)}
          </p>
        </div>
        <div className="px-1">
          <p className="text-[10px] uppercase font-semibold text-slate-500">Saídas</p>
          <p className="text-xs sm:text-sm font-bold text-rose-400 tabular-nums truncate">
            -{formatCurrency(summary.outflow)}
          </p>
        </div>
        <div className="px-1">
          <p className="text-[10px] uppercase font-semibold text-slate-500">Variação Líq.</p>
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

      {/* ── Gráfico de Barras Divergentes por Conta ───────────────────────────── */}
      {rows.length === 0 ? (
        <div className="py-12 flex flex-col items-center justify-center text-slate-500 text-xs">
          <Layers className="w-8 h-8 text-slate-700 mb-2" />
          <p>Nenhuma movimentação registrada em {periodLabel}</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {/* Legenda da barra divergente */}
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500 px-1">
            <span>← Redução de saldo</span>
            <span>Aumento de saldo →</span>
          </div>

          {rows.map(row => {
            const badge = getAccountTypeBadge(row.account.type)
            const barPct = maxAbsNet > 0 ? Math.min(100, (Math.abs(row.netChange) / maxAbsNet) * 100) : 0
            const isPositive = row.netChange >= 0
            const isClickable = Boolean(onSelectAccount)

            return (
              <div
                key={row.account.id}
                role={isClickable ? 'button' : undefined}
                tabIndex={isClickable ? 0 : undefined}
                onClick={() => onSelectAccount?.(row, periodLabel)}
                onKeyDown={e => {
                  if (isClickable && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault()
                    onSelectAccount?.(row, periodLabel)
                  }
                }}
                className={`p-2.5 sm:p-3 bg-slate-950/50 rounded-xl border border-slate-800/80 space-y-2 transition-colors ${
                  isClickable ? 'cursor-pointer hover:border-slate-700 hover:bg-slate-950/80' : ''
                }`}
              >
                {/* Linha superior: Nome + Badge + Variação Líquida */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                      style={{ backgroundColor: row.account.color || '#6366f1' }}
                    />
                    <span className="text-xs sm:text-sm font-bold text-slate-100 truncate">
                      {row.account.name}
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
                          row.account.type === 'off_budget' ? 'bg-cyan-400' : 'bg-emerald-500'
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
