import { useState } from 'react'
import { ArrowDownLeft, ArrowDownRight, Loader2, Receipt } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import MonthNavigator from '@/components/atoms/MonthNavigator'
import SpendingGroupCard from '@/components/molecules/SpendingGroupCard'
import CategoryTransactionsModal from '@/components/organisms/CategoryTransactionsModal'
import { useBudgetRows, useIncomeBudgetRows, useBudgetSummary } from '@/hooks/useBudget'
import { useBudgetMonthParam } from '@/hooks/useBudgetMonthParam'
import { formatCurrency } from '@/utils/format'
import type { Category } from '@/types'

export default function SpendingPage() {
  const { t } = useTranslation()
  const { month, setMonth, maxMonth } = useBudgetMonthParam({ maxMonthsAhead: 0 })
  const expenses = useBudgetRows(month, 'accrual')
  const income = useIncomeBudgetRows(month, 'accrual')
  const summary = useBudgetSummary(month, 'accrual')
  const [selection, setSelection] = useState<{ month: string; category: Category; isIncome: boolean } | null>(null)
  const selectCategory = (category: Category, isIncome: boolean) => setSelection({ month, category, isIncome })

  return (
    <div className="flex h-full flex-col">
      <header className="relative z-20 shrink-0 border-b border-slate-800/80 bg-slate-900">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 px-3 pt-3 pb-2 sm:gap-x-3 sm:px-6">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <Receipt aria-hidden="true" className="h-4 w-4 shrink-0 text-amber-300" />
            <h1 className="text-sm font-semibold leading-tight text-slate-100 sm:text-base">{t('budget.spending.title')}</h1>
          </div>
          <div className="justify-self-end">
            <MonthNavigator
              month={month}
              onChangeMonth={newMonth => {
                setSelection(null)
                setMonth(newMonth)
              }}
              maxMonth={maxMonth}
              size="lg"
              showStatusBadge
            />
          </div>
        </div>

        {summary && (
          <div className="px-3 pb-3 sm:px-6">
            <dl className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-amber-900/70 bg-[#1c160e] px-3.5 py-2.5">
              <div className="min-w-0">
                <dt className="mb-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200">{t('budget.spending.monthlyBalance')}</dt>
                <dd className="break-words text-xl font-extrabold leading-none tracking-tight text-amber-100 tabular-nums sm:text-2xl">
                  {formatCurrency(summary.actualNetResult ?? 0)}
                </dd>
              </div>
              <div className="ml-auto flex min-w-0 flex-col items-end gap-1 text-[10px] tabular-nums">
                <div className="flex flex-wrap justify-end gap-x-1">
                  <dt className="text-slate-400">{t('budget.table.incomeHeader')}</dt>
                  <dd className="min-w-0 break-words font-semibold text-emerald-300">{formatCurrency(summary.totalIncome)}</dd>
                </div>
                <div className="flex flex-wrap justify-end gap-x-1">
                  <dt className="text-slate-400">{t('budget.table.expensesHeader')}</dt>
                  <dd className="min-w-0 break-words font-semibold text-red-300">{formatCurrency(summary.totalSpent ?? 0)}</dd>
                </div>
              </div>
            </dl>
          </div>
        )}
      </header>

      <div className="flex-1 overflow-x-hidden overflow-y-auto bg-slate-950">
        {!summary || !expenses || !income ? (
          <div role="status" className="flex items-center justify-center gap-2 border-b border-slate-800/60 py-3 text-xs font-medium text-slate-400">
            <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin text-amber-300" />
            {t('budget.spending.loading')}
          </div>
        ) : expenses.length === 0 && income.length === 0 ? (
          <p className="mx-auto max-w-md px-4 py-12 text-center text-base font-bold text-slate-100">
            {t('budget.table.emptyTitle')}
          </p>
        ) : (
          <div className="pb-4">
            {expenses.length > 0 && (
              <section aria-labelledby="spending-expenses">
                <div className="sticky top-0 z-10 border-b-2 border-amber-500/40 bg-slate-900 px-2.5 sm:px-6">
                  <h2 id="spending-expenses" className="flex items-center py-2.5 pr-2 pl-3 sm:py-3 sm:pl-4">
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-amber-300 uppercase sm:text-xs">
                      <ArrowDownRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                      {t('budget.table.expensesHeader')}
                    </span>
                  </h2>
                </div>
                <div className="space-y-2.5 px-2.5 py-3 sm:px-6">
                  {expenses.map(({ group, totalActivity, categories }) => (
                    <SpendingGroupCard
                      key={group.id}
                      name={group.name}
                      total={totalActivity}
                      type="expense"
                      categories={categories.map(({ category, activity }) => ({ category, amount: activity }))}
                      onSelectCategory={category => selectCategory(category, false)}
                    />
                  ))}
                </div>
              </section>
            )}
            {income.length > 0 && (
              <section aria-labelledby="spending-income" className={expenses.length > 0 ? 'mt-2' : undefined}>
                <div className="sticky top-0 z-10 border-t-2 border-b border-emerald-500/50 bg-slate-900 px-2.5 sm:px-6">
                  <h2 id="spending-income" className="flex items-center py-2.5 pr-2 pl-3 sm:py-3 sm:pl-4">
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-emerald-300 uppercase sm:text-xs">
                      <ArrowDownLeft aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                      {t('budget.table.incomeHeader')}
                    </span>
                  </h2>
                </div>
                <div className="space-y-2.5 px-2.5 py-3 sm:px-6">
                  {income.map(({ group, totalReceived, categories }) => (
                    <SpendingGroupCard
                      key={group.id}
                      name={group.name}
                      total={totalReceived}
                      type="income"
                      categories={categories.map(({ category, received }) => ({ category, amount: received }))}
                      onSelectCategory={category => selectCategory(category, true)}
                    />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      {selection?.month === month && (
        <CategoryTransactionsModal
          category={selection.category}
          month={month}
          isIncome={selection.isIncome}
          regime="accrual"
          readOnly
          onClose={() => setSelection(null)}
        />
      )}
    </div>
  )
}
