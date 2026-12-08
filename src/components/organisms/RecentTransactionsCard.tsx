// src/components/organisms/RecentTransactionsCard.tsx — Extrato unificado das últimas transações (regime de competência) na Home
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { format, isToday, isValid, isYesterday } from 'date-fns'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ChevronRight } from 'lucide-react'
import { compareTransactionsByDate, formatCurrency, getDateFnsLocale } from '@/utils/format'
import type { Account, Category, InstallmentGroup, Transaction } from '@/types'

interface RecentTransactionsCardProps {
  transactions: Transaction[]
  installmentGroups: InstallmentGroup[]
  accounts: Account[]
  categories: Category[]
  limit?: number
}

interface AccrualRecentItem {
  id: string
  transactionId?: string
  accountId: string
  transferAccountId?: string
  payee: string
  date: Date
  createdAt?: Date
  amount: number
  type: Transaction['type']
  categoryId?: string
  isSplit?: boolean
  installmentCount?: number
}

function formatShortTxDate(date: Date | string, todayLabel: string, yesterdayLabel: string): string {
  const d = typeof date === 'string' ? new Date(date) : date
  if (!isValid(d)) return '—'
  if (isToday(d)) return todayLabel
  if (isYesterday(d)) return yesterdayLabel
  return format(d, 'dd/MM', { locale: getDateFnsLocale() })
}

export default function RecentTransactionsCard({
  transactions,
  installmentGroups,
  accounts,
  categories,
  limit = 5,
}: RecentTransactionsCardProps) {
  const { t } = useTranslation()

  const accountMap = useMemo(() => new Map(accounts.map(a => [a.id!, a])), [accounts])
  const categoryMap = useMemo(() => new Map(categories.map(c => [c.id!, c])), [categories])

  const recentTransactions = useMemo(() => {
    const groupMap = new Map(installmentGroups.map(g => [g.id!, g]))
    const seenGroupIds = new Set<string>()
    const seenSplitGroupIds = new Set<string>()
    const items: AccrualRecentItem[] = []

    for (const tx of transactions) {
      if (tx.installmentGroupId) {
        if (seenGroupIds.has(tx.installmentGroupId)) continue
        seenGroupIds.add(tx.installmentGroupId)

        const group = groupMap.get(tx.installmentGroupId)
        const groupTxs = transactions.filter(t => t.installmentGroupId === tx.installmentGroupId)
        const sortedGroupTxs = [...groupTxs].sort(
          (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
        )
        const firstTx = sortedGroupTxs[0] ?? tx
        const rawDate = group?.startDate ?? firstTx.date
        const purchaseDate = rawDate instanceof Date ? rawDate : new Date(rawDate)
        const totalAmount = group?.totalAmount ?? groupTxs.reduce((sum, t) => sum + t.amount, 0)
        const count = group?.installmentCount ?? tx.installmentTotal ?? groupTxs.length
        const isGroupSplit =
          groupTxs.some(t => !!t.splitGroupId) || (!group?.categoryId && groupTxs.length > count)
        const cleanPayee = (group?.description || tx.payee).replace(/\s*\(\d+\/\d+\)$/, '').trim()

        items.push({
          id: `group-${tx.installmentGroupId}`,
          transactionId: firstTx.id,
          accountId: tx.accountId,
          payee: cleanPayee,
          date: purchaseDate,
          createdAt: group?.createdAt ?? firstTx.createdAt ?? tx.createdAt,
          amount: totalAmount,
          type: firstTx.type,
          categoryId: isGroupSplit ? undefined : (group?.categoryId ?? tx.categoryId),
          isSplit: isGroupSplit,
          installmentCount: count > 1 ? count : undefined,
        })
      } else if (tx.splitGroupId) {
        if (seenSplitGroupIds.has(tx.splitGroupId)) continue
        seenSplitGroupIds.add(tx.splitGroupId)

        const splitTxs = transactions.filter(t => t.splitGroupId === tx.splitGroupId)
        const totalAmount = splitTxs.reduce((sum, t) => sum + t.amount, 0)
        const txDate = tx.date instanceof Date ? tx.date : new Date(tx.date)

        items.push({
          id: `split-${tx.splitGroupId}`,
          transactionId: tx.id,
          accountId: tx.accountId,
          transferAccountId: tx.transferAccountId,
          payee: tx.payee,
          date: txDate,
          createdAt: tx.createdAt,
          amount: totalAmount,
          type: tx.type,
          categoryId: undefined,
          isSplit: true,
        })
      } else {
        const txDate = tx.date instanceof Date ? tx.date : new Date(tx.date)
        items.push({
          id: tx.id ?? `${tx.accountId}-${String(tx.date)}-${tx.amount}`,
          transactionId: tx.id,
          accountId: tx.accountId,
          transferAccountId: tx.transferAccountId,
          payee: tx.payee,
          date: txDate,
          createdAt: tx.createdAt,
          amount: tx.amount,
          type: tx.type,
          categoryId: tx.categoryId,
        })
      }
    }

    const now = new Date()
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999)

    return items
      .filter(item => isValid(item.date) && item.date <= endOfToday)
      .sort(compareTransactionsByDate)
      .slice(0, limit)
  }, [transactions, installmentGroups, limit])

  const todayLabel = t('common.dates.today')
  const yesterdayLabel = t('common.dates.yesterday')

  return (
    <section className="card home-card border border-slate-800 p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-200">
          {t('common.home.recentTransactionsTitle')}
        </h2>
        <Link
          to="/accounts"
          className="inline-flex items-center gap-0.5 text-xs font-medium text-indigo-400 transition-colors hover:text-indigo-300"
        >
          {t('common.home.viewAccounts')}
          <ChevronRight size={14} />
        </Link>
      </div>

      {recentTransactions.length === 0 ? (
        <p className="mt-4 text-sm text-slate-400">{t('common.home.noRecentTransactions')}</p>
      ) : (
        <div className="mt-3 divide-y divide-slate-800">
          {recentTransactions.map(item => {
            const account = item.accountId ? accountMap.get(item.accountId) : undefined
            const transferAccount = item.transferAccountId ? accountMap.get(item.transferAccountId) : undefined
            const category = item.categoryId ? categoryMap.get(item.categoryId) : undefined

            const isIncome = item.type === 'income'
            const isTransfer = item.type === 'transfer'
            const Icon = isIncome ? ArrowDownLeft : isTransfer ? ArrowLeftRight : ArrowUpRight
            const iconBg = isIncome
              ? 'bg-emerald-950 text-emerald-400'
              : isTransfer
              ? 'bg-sky-950 text-sky-400'
              : 'bg-rose-950 text-rose-400'

            const amountColor = isIncome
              ? 'text-emerald-400'
              : isTransfer
              ? 'text-slate-200'
              : 'text-rose-300'

            const amountPrefix = isIncome ? '+' : isTransfer ? '' : '−'

            const title =
              item.payee?.trim() ||
              (isTransfer ? t('common.home.transferLabel') : category?.name || t('common.home.uncategorized'))

            const metaParts: string[] = []
            if (isTransfer && account && transferAccount) {
              metaParts.push(`${account.name} → ${transferAccount.name}`)
            } else if (account) {
              metaParts.push(account.name)
            }
            if (item.installmentCount) {
              metaParts.push(`${item.installmentCount}x`)
            }
            if (item.isSplit) {
              metaParts.push(t('common.home.splitCategory'))
            } else if (category) {
              metaParts.push(category.name)
            }

            const dateLabel = formatShortTxDate(item.date, todayLabel, yesterdayLabel)
            const targetPath = item.accountId ? `/accounts/${item.accountId}` : '/accounts'

            return (
              <Link
                key={item.id}
                to={targetPath}
                state={item.transactionId ? { editTransactionId: item.transactionId } : undefined}
                className="flex items-center gap-3 py-3 first:pt-1 last:pb-0 transition-opacity active:opacity-80"
              >
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${iconBg}`}>
                  <Icon size={17} />
                </span>

                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-100">{title}</span>
                  <span className="block truncate text-xs text-slate-400">
                    {metaParts.length > 0 ? `${metaParts.join(' · ')} · ${dateLabel}` : dateLabel}
                  </span>
                </span>

                <span className={`shrink-0 text-sm font-semibold tabular-nums ${amountColor}`}>
                  {amountPrefix}
                  {formatCurrency(Math.abs(item.amount))}
                </span>
              </Link>
            )
          })}
        </div>
      )}
    </section>
  )
}
