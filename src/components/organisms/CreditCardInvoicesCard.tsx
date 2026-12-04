// src/components/organisms/CreditCardInvoicesCard.tsx — Fatura atual e modal de faturas futuras do cartão de crédito
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Receipt,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  List,
} from 'lucide-react'
import { format } from 'date-fns'
import {
  formatCurrency,
  formatMonthLabel,
  compareTransactionsByDate,
} from '@/utils/format'
import { getAppLanguage } from '@/utils/localePreferences'
import Modal from '@/components/atoms/Modal'
import type {
  Account,
  CardInvoiceOverview,
  Category,
  Transaction,
} from '@/types'

interface CreditCardInvoicesCardProps {
  account: Account
  overview: CardInvoiceOverview
  transactions: Transaction[]
  categoryMap: Map<string, Category>
  onEditTransaction: (tx: Transaction) => void
}

export default function CreditCardInvoicesCard({
  account,
  overview,
  transactions,
  categoryMap,
  onEditTransaction,
}: CreditCardInvoicesCardProps) {
  const { t } = useTranslation()
  const [showCurrentModal, setShowCurrentModal] = useState(false)
  const [showFutureModal, setShowFutureModal] = useState(false)
  const [expandedFutureMonth, setExpandedFutureMonth] = useState<string | null>(null)

  const { current, futureTotal, futureMonths, referenceMonth } = overview

  const currentMonthTxs = useMemo(() => {
    return transactions
      .filter(tx => format(new Date(tx.date), 'yyyy-MM') === referenceMonth)
      .sort(compareTransactionsByDate)
  }, [transactions, referenceMonth])

  const expandedFutureMonthTxs = useMemo(() => {
    if (!expandedFutureMonth) return []
    return transactions
      .filter(tx => format(new Date(tx.date), 'yyyy-MM') === expandedFutureMonth)
      .sort(compareTransactionsByDate)
  }, [transactions, expandedFutureMonth])

  const hasCurrentActivity =
    current.monthCharges > 0.005 ||
    current.monthPayments > 0.005 ||
    current.previousBalance > 0.005
  const isCurrentPaid = current.remainingDue <= 0.005 && hasCurrentActivity
  const isCurrentOpen = current.remainingDue > 0.005

  const toggleFutureMonth = (m: string) => {
    setExpandedFutureMonth(prev => (prev === m ? null : m))
  }

  const handleCloseFutureModal = () => {
    setShowFutureModal(false)
    setExpandedFutureMonth(null)
  }

  const renderMonthTransactions = (txs: Transaction[]) => {
    if (txs.length === 0) {
      return (
        <p className="text-xs text-slate-500 py-3 px-3 text-center">
          {t('accounts.invoicesCard.emptyInvoice')}
        </p>
      )
    }

    return (
      <div className="divide-y divide-slate-800/70">
        {txs.map(tx => {
          const isIncomingPayment =
            tx.type === 'transfer' && tx.transferAccountId === account.id
          const isCredit = isIncomingPayment || tx.type === 'income'
          const catName = tx.categoryId ? categoryMap.get(tx.categoryId)?.name : undefined

          return (
            <button
              key={tx.id ?? `${new Date(tx.date).getTime()}-${tx.payee}-${tx.amount}`}
              type="button"
              onClick={() => onEditTransaction(tx)}
              className="w-full px-3 sm:px-4 py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-800/60 transition-colors"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] text-slate-500 tabular-nums flex-shrink-0">
                    {format(new Date(tx.date), getAppLanguage() === 'en' ? 'MM/dd' : 'dd/MM')}
                  </span>
                  <span className="text-xs font-medium text-slate-200 truncate">
                    {tx.payee}
                  </span>
                </div>
                {catName && (
                  <span className="text-[10px] text-slate-500 block mt-0.5 truncate">
                    {catName}
                  </span>
                )}
              </div>

              <span
                className={`text-xs font-semibold tabular-nums flex-shrink-0 ${
                  isCredit ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {isCredit ? '+' : '-'}
                {formatCurrency(tx.amount)}
              </span>
            </button>
          )
        })}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {/* Card compacto da Fatura Atual */}
      <div className="rounded-xl border border-slate-800 report-card px-3.5 py-2.5 sm:px-4 sm:py-3 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-indigo-950 border border-indigo-500/30 flex items-center justify-center text-indigo-400 flex-shrink-0">
              <Receipt className="w-3.5 h-3.5" />
            </div>
            <p className="text-xs font-semibold text-slate-300 uppercase tracking-wider truncate">
              {t('accounts.invoicesCard.currentTitle')}
            </p>
            {isCurrentOpen ? (
              <span className="badge bg-rose-950 text-rose-300 border border-rose-500/30 text-[10px] flex-shrink-0">
                {t('accounts.invoicesCard.statusOpen')}
              </span>
            ) : isCurrentPaid ? (
              <span className="badge bg-emerald-950 text-emerald-300 border border-emerald-500/30 text-[10px] flex items-center gap-1 flex-shrink-0">
                <CheckCircle2 className="w-3 h-3" />
                {t('accounts.invoicesCard.statusPaid')}
              </span>
            ) : (
              <span className="badge bg-slate-800 text-slate-400 border border-slate-700 text-[10px] flex-shrink-0">
                {t('accounts.invoicesCard.statusZero')}
              </span>
            )}
          </div>

          <p
            className={`text-base sm:text-lg font-bold tabular-nums flex-shrink-0 ${
              isCurrentOpen
                ? 'text-rose-400'
                : isCurrentPaid
                ? 'text-emerald-400'
                : 'text-slate-200'
            }`}
          >
            {formatCurrency(current.remainingDue)}
          </p>
        </div>

        {(current.previousBalance > 0.005 || current.monthPayments > 0.005) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 tabular-nums">
            {current.previousBalance > 0.005 && (
              <span>
                {t('accounts.invoicesCard.priorLabel')}{' '}
                <strong className="font-semibold text-amber-400">
                  {formatCurrency(current.previousBalance)}
                </strong>
              </span>
            )}
            {current.monthPayments > 0.005 && (
              <span>
                {t('accounts.invoicesCard.paidLabel')}{' '}
                <strong className="font-semibold text-emerald-400">
                  {formatCurrency(current.monthPayments)}
                </strong>
              </span>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/80 w-full">
          <button
            type="button"
            onClick={() => setShowCurrentModal(true)}
            className="btn-secondary w-full py-1.5 px-2.5 text-xs inline-flex items-center justify-center gap-1.5"
          >
            <List className="w-3.5 h-3.5 text-indigo-400 flex-shrink-0" />
            <span>{t('accounts.invoicesCard.transactionsBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowFutureModal(true)}
            className="btn-secondary w-full py-1.5 px-2.5 text-xs inline-flex items-center justify-center gap-1.5"
          >
            <CalendarClock className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
            <span>{t('accounts.invoicesCard.futureInvoicesBtn')}</span>
          </button>
        </div>
      </div>

      {/* Modal de Transações da Fatura Atual */}
      <Modal
        isOpen={showCurrentModal}
        onClose={() => setShowCurrentModal(false)}
        size="lg"
        title={t('accounts.invoicesCard.currentModalTitle')}
        description={`${account.name} · ${formatMonthLabel(referenceMonth)}`}
        icon={
          <div className="w-9 h-9 rounded-xl bg-indigo-950 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
            <Receipt className="w-4 h-4" />
          </div>
        }
        headerRight={
          <span
            className={`text-sm font-bold tabular-nums ${
              isCurrentOpen
                ? 'text-rose-400'
                : isCurrentPaid
                ? 'text-emerald-400'
                : 'text-slate-200'
            }`}
          >
            {formatCurrency(current.remainingDue)}
          </span>
        }
      >
        {renderMonthTransactions(currentMonthTxs)}
      </Modal>

      {/* Modal de Cronograma de Faturas Futuras */}
      <Modal
        isOpen={showFutureModal}
        onClose={handleCloseFutureModal}
        size="lg"
        title={t('accounts.invoicesCard.futureModalTitle')}
        description={
          futureMonths.length > 0
            ? t('accounts.invoicesCard.futureModalDesc', { name: account.name, count: futureMonths.length })
            : t('accounts.invoicesCard.futureModalDescEmpty', { name: account.name })
        }
        icon={
          <div className="w-9 h-9 rounded-xl bg-amber-950 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <CalendarClock className="w-4 h-4" />
          </div>
        }
        headerRight={
          futureTotal > 0.005 ? (
            <span className="text-sm font-bold text-amber-400 tabular-nums">
              {formatCurrency(futureTotal)}
            </span>
          ) : undefined
        }
      >
        {futureMonths.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 px-4 text-center gap-2">
            <CalendarClock className="w-9 h-9 text-slate-700" />
            <p className="text-sm font-medium text-slate-300">
              {t('accounts.invoicesCard.emptyFutureTitle')}
            </p>
            <p className="text-xs text-slate-500 max-w-xs">
              {t('accounts.invoicesCard.emptyFutureDesc')}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {futureMonths.map(fm => {
              const isExpanded = expandedFutureMonth === fm.month
              return (
                <div key={fm.month}>
                  <button
                    type="button"
                    onClick={() => toggleFutureMonth(fm.month)}
                    className="w-full px-4 sm:px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-800/50 transition-colors text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-slate-400 flex-shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500 flex-shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-semibold text-slate-200 capitalize">
                          {formatMonthLabel(fm.month)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {t('accounts.invoicesCard.txCount', { count: fm.itemCount })}
                          {account.paymentDueDay ? t('accounts.invoicesCard.dueDaySuffix', { day: account.paymentDueDay }) : ''}
                          {fm.payments > 0.005 ? t('accounts.invoicesCard.paidSuffix', { amount: formatCurrency(fm.payments) }) : ''}
                        </p>
                      </div>
                    </div>

                    <span className="text-xs sm:text-sm font-bold text-slate-100 tabular-nums flex-shrink-0">
                      {formatCurrency(fm.netAmount)}
                    </span>
                  </button>

                  {isExpanded && (
                    <div className="bg-slate-950 border-t border-slate-800/80">
                      {renderMonthTransactions(expandedFutureMonthTxs)}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </Modal>
    </div>
  )
}
