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
  const { month, setMonth, maxMonth } = useBudgetMonthParam()
  const expenses = useBudgetRows(month, 'accrual')
  const income = useIncomeBudgetRows(month, 'accrual')
  const summary = useBudgetSummary(month, 'accrual')
  const [selection, setSelection] = useState<{ month: string; category: Category; isIncome: boolean } | null>(null)
  const selectCategory = (category: Category, isIncome: boolean) => setSelection({ month, category, isIncome })

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-3 py-5 sm:px-6 sm:py-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 basis-64 items-start gap-3 sm:items-center">
          <div className="mt-0.5 shrink-0 rounded-xl border border-amber-900/70 bg-amber-950 p-2.5 text-amber-300 sm:mt-0">
            <Receipt aria-hidden="true" className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight text-slate-100 sm:text-2xl">{t('budget.spending.title')}</h1>
            <p className="mt-1 text-sm leading-snug text-slate-400">{t('budget.spending.description')}</p>
          </div>
        </div>
        <MonthNavigator
          month={month}
          onChangeMonth={newMonth => {
            setSelection(null)
            setMonth(newMonth)
          }}
          maxMonth={maxMonth}
          nextDisabledTitle={t('common.dates.futureLimitReached')}
          size="lg"
          showStatusBadge
        />
      </header>

      {!summary || !expenses || !income ? (
        <div role="status" className="flex items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900 p-4 text-sm text-slate-300">
          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-amber-300" />
          {t('budget.spending.loading')}
        </div>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-[1.5fr_1fr_1fr] sm:gap-3">
            <div className="col-span-2 min-w-0 rounded-2xl border border-amber-900/70 bg-[#1c160e] px-4 py-4 sm:col-span-1 sm:px-5">
              <dt className="text-sm font-medium text-amber-200">{t('budget.spending.totalSpent')}</dt>
              <dd className="mt-1.5 break-words text-2xl font-semibold tracking-tight text-amber-100 tabular-nums sm:text-3xl">
                {formatCurrency(summary.totalSpent ?? 0)}
              </dd>
            </div>
            <div className="flex min-w-0 flex-col justify-center rounded-2xl border border-slate-800 bg-slate-900 px-3 py-3 sm:px-4">
              <dt className="text-xs font-medium text-slate-400 sm:text-sm">{t('budget.table.incomeHeader')}</dt>
              <dd className="mt-1.5 break-words text-base font-semibold text-emerald-300 tabular-nums sm:text-xl">
                {formatCurrency(summary.totalIncome)}
              </dd>
            </div>
            <div className="flex min-w-0 flex-col justify-center rounded-2xl border border-slate-800 bg-slate-900 px-3 py-3 sm:px-4">
              <dt className="text-xs font-medium text-slate-400 sm:text-sm">{t('budget.hero.titleActualResult')}</dt>
              <dd className="mt-1.5 break-words text-base font-semibold text-slate-100 tabular-nums sm:text-xl">
                {formatCurrency(summary.actualNetResult ?? 0)}
              </dd>
            </div>
          </dl>

          {expenses.length === 0 && income.length === 0 ? (
            <p className="rounded-2xl border border-slate-800 bg-slate-900 p-5 text-sm text-slate-300">
              {t('budget.table.emptyTitle')}
            </p>
          ) : (
            <div className={expenses.length && income.length ? 'grid gap-6 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]' : 'space-y-6'}>
              {expenses.length > 0 && (
                <section aria-labelledby="spending-expenses">
                  <h2 id="spending-expenses" className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-100">
                    <ArrowDownRight aria-hidden="true" className="h-4 w-4 text-amber-300" />
                    {t('budget.table.expensesHeader')}
                  </h2>
                  <div className="space-y-2.5">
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
                <section aria-labelledby="spending-income">
                  <h2 id="spending-income" className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-100">
                    <ArrowDownLeft aria-hidden="true" className="h-4 w-4 text-emerald-300" />
                    {t('budget.table.incomeHeader')}
                  </h2>
                  <div className="space-y-2.5">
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
        </>
      )}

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
