import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CirclePlus, CircleMinus, Settings } from 'lucide-react'
import { useAccounts, useAllBalances } from '@/hooks/useAccounts'
import { useBudgetSummary } from '@/hooks/useBudget'
import { useDefaultTransactionAccount } from '@/hooks/useDefaultTransactionAccount'
import { useCategoriesQuery, useInstallmentGroupsQuery, useTransactionsQuery } from '@/hooks/queries'
import { toMonthKey } from '@/services/api/budget'
import { formatCurrency } from '@/utils/format'
import { getIntlLocale } from '@/utils/localePreferences'
import QuickTransactionModal from '@/components/organisms/QuickTransactionModal'
import AccountForm from '@/components/organisms/AccountForm'
import TabPageHeader, { TAB_HEADER_ICON_BUTTON_CLASS } from '@/components/molecules/TabPageHeader'
import PendingIssuesCard from '@/components/organisms/PendingIssuesCard'
import HomeMonthSummaryCard from '@/components/organisms/HomeMonthSummaryCard'
import RecentTransactionsCard from '@/components/organisms/RecentTransactionsCard'

export default function HomePage() {
  const { t } = useTranslation()
  const accounts = useAccounts()
  const { accountId } = useDefaultTransactionAccount(accounts)
  const balances = useAllBalances()
  const { data: transactions = [], isPending } = useTransactionsQuery()
  const { data: installmentGroups = [] } = useInstallmentGroupsQuery()
  const { data: categories = [] } = useCategoriesQuery()
  const [form, setForm] = useState<'account' | 'income' | 'expense' | null>(null)
  const today = new Date()
  const currentMonth = toMonthKey(today)
  const monthLabel = today.toLocaleDateString(getIntlLocale(), { month: 'long' })
  const budgetSummary = useBudgetSummary(currentMonth, 'cash')
  const checkingBalance = accounts?.reduce((total, account) =>
    account.type === 'checking' ? total + (balances?.get(account.id!) ?? 0) : total, 0)

  return (
    <div className="fade-in min-h-full bg-slate-950">
      <TabPageHeader
        title={t('common.nav.home')}
        subtitle={
          <span className="block truncate first-letter:uppercase">
            {today.toLocaleDateString(getIntlLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}
          </span>
        }
        actions={
          <Link
            to="/settings"
            aria-label={t('settings.header.title')}
            title={t('settings.header.title')}
            className={TAB_HEADER_ICON_BUTTON_CLASS}
          >
            <Settings className="w-4 h-4" />
          </Link>
        }
      />

      <div className="space-y-6 px-4 py-5">
      {!accounts || !balances || isPending ? (
        <p role="status" className="text-sm text-slate-400">{t('accounts.page.loadingAccounts')}</p>
      ) : (
        <>
          <section className="card home-card border border-slate-800 p-5">
            {accounts.length ? (
              <>
                <h2 className="text-sm font-medium text-slate-300">{t('accounts.page.checkingHeading')} · {t('accounts.detail.totalBalance')}</h2>
                <p className="mt-2 break-words text-4xl font-semibold tracking-tight tabular-nums">{formatCurrency(checkingBalance ?? 0)}</p>
                <div className="mt-6 grid grid-cols-2 gap-2">
                  <button className="flex min-h-12 items-center justify-center gap-1.5 rounded-xl bg-emerald-950 px-2 text-sm font-semibold text-emerald-300" onClick={() => setForm('income')}>
                    <CirclePlus size={18} />{t('common.quickEntry.income')}
                  </button>
                  <button className="flex min-h-12 items-center justify-center gap-1.5 rounded-xl bg-rose-950 px-2 text-sm font-semibold text-rose-300" onClick={() => setForm('expense')}>
                    <CircleMinus size={18} />{t('common.quickEntry.expense')}
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 className="text-xl font-semibold">{t('accounts.page.emptyOnBudgetTitle')}</h2>
                <p className="mt-2 text-sm text-slate-400">{t('accounts.page.emptyOnBudgetDesc')}</p>
                <button className="btn-primary mt-5 min-h-11 w-full" onClick={() => setForm('account')}>{t('accounts.form.createButton')}</button>
              </>
            )}
          </section>

          {accounts.length > 0 && (
            <>
              <PendingIssuesCard month={currentMonth} regime="cash" className="" />

              {budgetSummary && (
                <HomeMonthSummaryCard summary={budgetSummary} monthLabel={monthLabel} />
              )}

              <RecentTransactionsCard
                transactions={transactions}
                installmentGroups={installmentGroups}
                accounts={accounts}
                categories={categories}
              />
            </>
          )}
        </>
      )}
      </div>
      {form === 'account' && <AccountForm onClose={() => setForm(null)} />}
      {(form === 'income' || form === 'expense') && <QuickTransactionModal type={form} accounts={accounts ?? []} defaultAccountId={accountId} onClose={() => setForm(null)} />}
    </div>
  )
}
