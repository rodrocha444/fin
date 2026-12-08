// src/components/organisms/HomeMonthSummaryCard.tsx — Resumo compacto do orçamento do mês atual na Home
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowDownLeft, ArrowUpRight, ChevronRight, CreditCard, Wallet } from 'lucide-react'
import { formatCurrency } from '@/utils/format'
import type { BudgetSummary } from '@/types'

interface HomeMonthSummaryCardProps {
  summary: BudgetSummary
  monthLabel: string
}

export default function HomeMonthSummaryCard({ summary, monthLabel }: HomeMonthSummaryCardProps) {
  const { t } = useTranslation()
  const toBeBudgeted = summary.toBeBudgeted ?? 0
  const invoicesDue = summary.currentInvoicesDue ?? 0

  const tbbColor =
    toBeBudgeted > 0.005
      ? 'text-emerald-400'
      : toBeBudgeted < -0.005
      ? 'text-rose-400'
      : 'text-slate-100'

  return (
    <section className="card home-card border border-slate-800 p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-200 first-letter:uppercase">
          {t('common.home.monthSummaryTitle', { month: monthLabel })}
        </h2>
        <Link
          to="/budget"
          className="inline-flex items-center gap-0.5 text-xs font-medium text-indigo-400 transition-colors hover:text-indigo-300"
        >
          {t('common.home.openBudget')}
          <ChevronRight size={14} />
        </Link>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Link
          to="/budget"
          className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 transition-colors active:scale-[0.99]"
        >
          <span className="flex items-start gap-1.5 text-xs text-slate-400">
            <Wallet size={14} className="shrink-0 text-slate-400" />
            {t('common.home.toBeBudgeted')}
          </span>
          <p className={`mt-1 break-words text-sm font-semibold tabular-nums ${tbbColor}`}>
            {formatCurrency(toBeBudgeted)}
          </p>
          <div className="mt-2 border-t border-slate-800 pt-2">
            <p className="text-xs text-slate-400">{t('common.home.withExpectedIncome')}</p>
            <p className="mt-1 break-words text-sm font-semibold tabular-nums text-slate-200">
              {formatCurrency(summary.projectedToBeBudgeted)}
            </p>
          </div>
        </Link>

        <Link
          to="/budget"
          className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 transition-colors active:scale-[0.99]"
        >
          <span className="flex items-center gap-1.5 text-xs text-slate-400">
            <CreditCard size={14} className="shrink-0 text-amber-400" />
            <span className="truncate">{t('common.home.invoicesDue')}</span>
          </span>
          <p
            className={`mt-1.5 truncate text-lg font-semibold tabular-nums ${
              invoicesDue > 0.005 ? 'text-amber-300' : 'text-slate-400'
            }`}
          >
            {formatCurrency(invoicesDue)}
          </p>
        </Link>

        <div className="rounded-xl border border-slate-800 bg-slate-950 p-3.5">
          <span className="flex items-start gap-1.5 text-xs text-slate-400">
            <ArrowUpRight size={14} className="shrink-0 text-rose-400" aria-hidden="true" />
            {t('common.home.realizedExpenses')}
          </span>
          <p className="mt-1.5 break-words text-lg font-semibold tabular-nums text-rose-300">
            {formatCurrency(summary.realized?.expenses ?? 0)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950 p-3.5">
          <span className="flex items-start gap-1.5 text-xs text-slate-400">
            <ArrowDownLeft size={14} className="shrink-0 text-emerald-400" aria-hidden="true" />
            {t('common.home.realizedIncome')}
          </span>
          <p className="mt-1.5 break-words text-lg font-semibold tabular-nums text-emerald-300">
            {formatCurrency(summary.realized?.income ?? 0)}
          </p>
        </div>
      </div>
    </section>
  )
}
